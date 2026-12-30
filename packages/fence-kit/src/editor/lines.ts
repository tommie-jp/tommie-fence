import { normalizeNewlines } from '../newlines.ts';
import type { Edit, LineEdit } from './edits.ts';

/**
 * YAML の**行そのものを出し入れ**するときの共通の手口。
 * 3 つのフェンスとも「1 部品 = 1 行、1 配線 = 1 行」なので、消すのも足すのも
 * 行の単位になり、鍵 (`parts:` / `wires:`) の扱いも同じ形になる。
 *
 * ここが持つのは**行の数え方だけ**。何を消すか (その部品を指す配線や注釈まで
 * 連れていくか) はフェンスが決める。
 */

/** その鍵の行 (1 始まり)。無ければ 0。 */
export const keyLineOf = (lines: readonly string[], key: string): number =>
  lines.findIndex((text) => new RegExp(`^\\s*${key}\\s*:`).test(text)) + 1;

/** その行が鍵の行そのものか (`parts: {R1: …}` のような 1 行書き)。 */
export const isKeyLine = (lineText: string | undefined, key: string): boolean =>
  lineText !== undefined && new RegExp(`^\\s*${key}\\s*:`).test(lineText);

/**
 * フロー形式を断る文面。**その書き方では行が 1 つのものに対応しない**ので、
 * 行ごと消すと鍵まで消える。綴りの差し替え (動かす) は今までどおり効くので、
 * 消したい人は手で消す。
 */
export const FLOW_REFUSAL = 'フロー形式 (1 行に書いた形) は行ごと消せません。手で消します';

/**
 * 同じ書き方に**足せない**ときの文面。消す側と別に持つのは、
 * 綴りを差し替えて作ると尻尾が食い違うため (「行ごと足せません。手で消します」に
 * なっていた)。行が 1 つのものに対応しないのは消すときと同じ理由。
 */
export const FLOW_ADD_REFUSAL = 'フロー形式 (1 行に書いた形) には行を足せません。手で書きます';

/**
 * 行の中を書き換えると**読み方が変わる**ときの文面。範囲が決まらない (項目が
 * 次の行へ続く) か、書いたあと読み直すと狙った中身にならなかったとき。
 * 壊した字を書くより断る。3 つのフェンスで同じ文面にする。
 */
/**
 * 1 行に並べた項目のどれを掴んだか**見分けられない**ときの文面。注釈と配線の名札は
 * 行番号なので、2 つ目を掴んでも 1 つ目を書き換えてしまう。
 */
export const SHARED_LINE_REFUSAL = '1 行に並べた注釈は、どれを掴んだか見分けられないので書き換えません。手で書きます';

/** 改名で、古い名前を指しているものを**書き換えきれない**ときの文面。 */
export const RENAME_REFUSAL = '名前を指している所をすべては書き換えられないので、改名しません。手で書きます';

export const REWRITE_REFUSAL = 'この書き方の行は、書き換えると読み方が変わるので書き換えません。手で書きます';

/**
 * 元の本文の `line` 行目が、いまの本文では何行目に居るか。消えていれば null。
 *
 * **まとめて消すときに要る。** 行番号で指すもの (配線、注釈) の名札は元の
 * 本文で数えたものだが、1 つ消すたびに後ろの行が繰り上がる。しかも部品を
 * 消すと、そのピンを指す配線や指している注釈まで一緒に落ちるので、**選んだ
 * 覚えのない行が消えている**ことがある。数え直さないと、ずれた番号に来た
 * 別のものを消してしまう (52 の docs/31)。
 *
 * **消すのは行ごと**なので、いまの本文は元の行の並びから何本か抜いたもの
 * (部分列) になっている。頭から突き合わせれば、どこへ動いたかが分かる。
 * 同じ字の行が複数あるときはどれと対応させても結果は同じ (字が同じなら、
 * どちらを消しても本文は同じになる)。
 */
export function lineNow(before: readonly string[], after: readonly string[], line: number): number | null {
  let at = 0;
  for (let index = 0; index < before.length; index += 1) {
    const kept = at < after.length && before[index] === after[at];
    if (index === line - 1) return kept ? at + 1 : null;
    if (kept) at += 1;
  }
  return null;
}

const isComment = (text: string): boolean => text.trimStart().startsWith('#');
const isBlank = (text: string): boolean => text.trim() === '';
const depthOf = (text: string): number => (/^\s*/.exec(text)?.[0] ?? '').length;
/** 一番上の鍵 (`parts:` など)。列 0 に書いた並び (`- a1 -- a2`) は鍵ではない。 */
const isTopKey = (text: string): boolean => /^[^\s#-]/.test(text);

/**
 * その鍵の下に**字として書かれている名前** (`parts:` の下の `R1:`)。
 *
 * **読めなかった行の名前も数える。** 名前を付けるとき (`nextPartId`) に
 * 読めた部品だけを見ると、種類の綴りを間違えた行の名前が空いていることになり、
 * 同じ名前の行を足してしまう (52 の docs/53)。フェンスによって読み手が
 * その行を落とすかどうかが違うので、**字のほうから数える**。
 *
 * 採るのは鍵のすぐ下の深さに並ぶ名前だけ。入れ子の中身 (機器の `type:` など) は
 * その部品の持ち物で、名前ではない。並び (`- a1 -- b1`) には鍵が無いので何も返さない。
 */
export function keysUnder(lines: readonly string[], key: string): readonly string[] {
  const at = keyLineOf(lines, key);
  if (at === 0) return [];
  const depth = depthOf(lines[at - 1] ?? '');
  const found: string[] = [];
  let child: number | null = null;
  for (let index = at; index < lines.length; index += 1) {
    const text = lines[index] ?? '';
    if (isBlank(text) || isComment(text)) continue;
    const deep = depthOf(text);
    if (deep <= depth) break;
    if (child === null) child = deep;
    if (deep !== child) continue;
    // 並びの行 (`- text: 仮組み`) は鍵ではない。`text:` はその注釈の欄。
    if (text.trimStart().startsWith('-')) continue;
    const name = /^\s*(?:"([^"]*)"|'([^']*)'|([^\s:#][^:]*?))\s*:/.exec(text);
    if (name !== null) found.push((name[1] ?? name[2] ?? name[3] ?? '').trim());
  }
  return found;
}

/**
 * その鍵の下に字として書かれた項目が、**`drop` の行で全部消えるか**。消えるなら
 * 鍵の行も一緒に消してよい。
 *
 * **読めた項目だけで決めない。** 読めない行 (perfboard の数珠つなぎなど) が鍵の下に
 * 残っていると、鍵を消したとき上の鍵の中身として読まれてフェンスごと読めなくなる
 * (段 0 の「読めない行は 1 字も触らない」に反する)。見るのは鍵のすぐ下の深さに並ぶ
 * 項目の頭の行で、入れ子の中身はその頭に付いていく。鍵の値を同じ行に書いた形
 * (`wires: [...]`) は項目の行が無いので false。
 */
export function emptiedUnder(lines: readonly string[], key: string, drop: ReadonlySet<number>): boolean {
  const at = keyLineOf(lines, key);
  if (at === 0) return false;
  const depth = depthOf(lines[at - 1] ?? '');
  let child: number | null = null;
  let heads = 0;
  for (let index = at; index < lines.length; index += 1) {
    const text = lines[index] ?? '';
    if (isBlank(text) || isComment(text)) continue;
    const deep = depthOf(text);
    // 字下げしない並び (`wires:\n- a1 -- a3`) の項目は鍵と同じ深さに並ぶ。
    const indentless = deep === depth && text.trimStart().startsWith('-');
    if (deep <= depth && !indentless) break;
    if (child === null) child = deep;
    if (deep !== child) continue;
    heads += 1;
    if (!drop.has(index + 1)) return false;
  }
  return heads > 0;
}

/**
 * `line` 行目 (1 始まり) から始まるブロックの最後の行 (1 始まり)。
 * **深い行が続くあいだはブロック** (入れ子の中身、深いコメント、値の続き)。
 * 同じ深さか浅い行で終わる — 同じ深さのコメントは次の組の見出しなので含めない。
 * 空行は越えるが、ブロックの後ろの空行はブロックに入れない。
 *
 * 1 行で書いたものなら `line` そのもの。
 */
export function blockEndOf(lines: readonly string[], line: number): number {
  const depth = depthOf(lines[line - 1] ?? '');
  let end = line;
  for (let at = line; at < lines.length; at += 1) {
    const text = lines[at] ?? '';
    if (isBlank(text)) continue;
    if (depthOf(text) <= depth) break;
    end = at + 1;
  }
  return end;
}

/**
 * `first` 行目 (0 始まり) から始まる組のうち、中身の行 (0 始まり)。
 *
 * **組は同じ深さの行が続くあいだ。** 次の見出し (同じ深さか浅いコメント) か、
 * 浅い行で終わる。深い行は中身の続き (機器のブロック)。空行は数えずに越える。
 * **一番上の鍵はそれぞれが 1 つの物**なので、深さ 0 の組は次の鍵で終わる。
 */
function groupFrom(lines: readonly string[], first: number): readonly number[] {
  const depth = depthOf(lines[first] ?? '');
  const group = [first];
  for (let at = first + 1; at < lines.length; at += 1) {
    const text = lines[at] ?? '';
    if (isBlank(text)) continue;
    const deep = depthOf(text);
    if (isComment(text)) {
      if (deep <= depth) break;
      continue;
    }
    if (deep < depth || (depth === 0 && isTopKey(text))) break;
    group.push(at);
  }
  return group;
}

/**
 * 行を消すと宙に残る見出しのコメント (1 始まり)。**見出していた行が全部
 * `drop` に入っているものだけ。** 1 行でも残るなら残す — 書き手の見出しを、
 * まだ使っているうちは消さない (52 の docs/47)。
 *
 * **見出しは、すぐ下に中身が来るコメント。** 続けて書いたコメントは 1 つの
 * 見出し。空行の前のコメントと、浅い行の前のコメント (塊の終わりの添え書き)
 * は何も見出していないので、いつまでも残る。
 */
export function orphanedHeadings(lines: readonly string[], drop: ReadonlySet<number>): readonly number[] {
  const found: number[] = [];
  lines.forEach((text, index) => {
    if (!isComment(text) || drop.has(index + 1)) return;
    let first = index + 1;
    while (first < lines.length && isComment(lines[first] ?? '')) first += 1;
    const head = lines[first];
    if (head === undefined || isBlank(head) || depthOf(head) < depthOf(text)) return;
    if (groupFrom(lines, first).every((at) => drop.has(at + 1))) found.push(index + 1);
  });
  return found;
}

/**
 * 消す行を書き換えに直す。**行番号の順に並べて渡す** (当てる側が後ろから
 * 当てられるように)。0 は「鍵が無い」の印なので落とす。
 */
export const dropLines = (lines: Iterable<number>): readonly LineEdit[] =>
  [...new Set(lines)]
    .filter((line) => line > 0)
    .sort((a, b) => a - b)
    .map((line) => ({ kind: 'delete' as const, line }));

/**
 * 足す行を書き換えに直す。`line` の**前**に入れる (末尾へ足すときは行数 + 1)。
 */
export const insertLines = (
  entries: Iterable<{ readonly line: number; readonly text: string }>,
): readonly LineEdit[] =>
  [...entries].map(({ line, text }) => ({ kind: 'insert' as const, line, text }));

/** その鍵がフロー形式で書かれているか (鍵の行に中身まで載っている)。 */
export const isFlowKey = (lines: readonly string[], key: string): boolean => {
  const line = keyLineOf(lines, key);
  return line > 0 && (lines[line - 1] ?? '').replace(new RegExp(`^\\s*${key}\\s*:`), '').trim() !== '';
};

/**
 * その行 (1 始まり) の字下げ。足す行は**既にある行に合わせる**。
 *
 * **0 桁は「字下げが無い」ではない。** YAML の並びは列 0 にも書けるので、
 * そこへ 2 つ空けて足すと、足した行が前の値に畳み込まれてフェンスが読めなくなる
 * (図がまるごと消える。circuit で実際に踏んだ)。行そのものが無いときだけ 2 つにする。
 */
export const indentOf = (lines: readonly string[], line: number): string => {
  const text = lines[line - 1];
  if (text === undefined) return '  ';
  return /^\s*/.exec(text)?.[0] ?? '';
};

/** 末尾の空行より前。鍵ごと足すときの行き先 (末尾の空行の後ろに書かない)。 */
export const afterLastLine = (lines: readonly string[]): number => {
  const last = lines.map((text) => text.trim() !== '').lastIndexOf(true);
  return last < 0 ? 1 : last + 2;
};

/**
 * 鍵 (`wires:` など) の下に 1 行足す書き換え。**鍵が無ければ鍵ごと足す。**
 *
 * `lastLine` はその鍵の下にある最後のもの (無ければ 0)。字下げをそこから写すので、
 * 手で整えた並びに合う。
 *
 * **足すのは `lastLine` から始まるブロックの後ろ。** 最後のものが入れ子で書かれて
 * いると (breadboard の機器 `BAT:` + `type: device` …)、頭の次に足した行が中身を
 * 自分の続きとして抱え込み、フェンスがまるごと読めなくなる (52 の docs/51)。
 */
export function appendUnderKey(
  lines: readonly string[],
  key: string,
  lastLine: number,
  text: string,
): readonly LineEdit[] {
  const at = keyLineOf(lines, key);
  if (at === 0) {
    const end = afterLastLine(lines);
    return [
      { kind: 'insert', line: end, text: `${key}:` },
      { kind: 'insert', line: end, text: `  ${text}` },
    ];
  }
  return lastLine > 0
    ? [{ kind: 'insert', line: blockEndOf(lines, lastLine) + 1, text: `${indentOf(lines, lastLine)}${text}` }]
    : [{ kind: 'insert', line: at + 1, text: `  ${text}` }];
}

/**
 * 行の出し入れを当てる。
 *
 * **同じ行に 2 行足すときは書いた順に並ぶ。** 後ろから当てる素朴な当て方だと
 * 順が逆になる (鍵と中身を一緒に足すときに `wires:` が下へ行く)。
 * 行の前に足すものを溜めてから 1 度だけ流し込む。
 */
export function applyLineEdits(source: string, edits: readonly LineEdit[]): string {
  if (edits.length === 0) return source;

  const lines = source.split('\n');
  const dropped = new Set(edits.filter((one) => one.kind === 'delete').map((one) => one.line));
  const added = new Map<number, string[]>();
  for (const one of edits) {
    if (one.kind !== 'insert') continue;
    added.set(one.line, [...(added.get(one.line) ?? []), one.text]);
  }

  const out: string[] = [];
  lines.forEach((text, index) => {
    out.push(...(added.get(index + 1) ?? []));
    if (!dropped.has(index + 1)) out.push(text);
  });
  // 末尾へ足す分 (行数 + 1 を指す `insert`)。
  out.push(...(added.get(lines.length + 1) ?? []));
  return out.join('\n');
}

/**
 * 行の中の差し替えを当てる。**同じ行は右から** (左から当てると、綴りの長さが
 * 変わったとき後ろの桁がずれる — `a9 b9` → `a10 b10`)。
 *
 * 桁はフェンスの本文 (字下げを剥がした `source`) のもの。文書へ当てるときは
 * `docEdits.ts` が字下げを足し戻すが、ここは**本文の中だけで完結する**ので
 * そのまま当てられる (ゴーストや置く前の試し当てに使う)。
 *
 * **3 つのフェンスの `core/edit/shared.ts` はここから再輸出する。** 同じ当て方を
 * 4 か所に持っていて、片方だけ直すともう片方が黙って古くなる。
 */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  if (edits.length === 0) return source;

  const lines = normalizeNewlines(source).split('\n');
  const ordered = [...edits].sort((a, b) => b.line - a.line || b.column - a.column);

  for (const edit of ordered) {
    const text = lines[edit.line - 1];
    // 本文の外を指す書き換えは当てない (行数を増やしてまで当てる意味がない)。
    if (text === undefined) continue;
    lines[edit.line - 1] = text.slice(0, edit.column) + edit.text + text.slice(edit.column + edit.length);
  }
  return lines.join('\n');
}

/**
 * 書き換えを丸ごと当てる (桁の差し替えのあと、行の出し入れ)。行番号はどちらも
 * **元の本文**のもの。
 *
 * **本文の中で試し当てをするための 1 本** — 置く前のゴーストは、これで
 * 当てたあとの本文から穴を読む。文書を触らないので、押す前に何度でも呼べる。
 * 片方だけの書き換えも渡せる (置くのは行だけ、動かすのは桁だけ)。
 */
export const applyRewrite = (
  source: string,
  rewrite: { readonly edits?: readonly Edit[]; readonly lines?: readonly LineEdit[] },
): string => applyLineEdits(
  applyEdits(normalizeNewlines(source), rewrite.edits ?? []),
  rewrite.lines ?? [],
);

/**
 * 配線の行の中で、片方の端が書かれている所。
 *
 * **3 つのフェンスで同じ形の行**を書く (`- a1 -- b2 red`)。端は演算子の
 * 前後の 1 語で、色や種類はそのあとに続く。**行の中の位置はモデルが持って
 * いない**ので、字として見つけるしかない (`setWireField` と同じ手)。
 *
 * 掴んだ端だけを付け替えるのに要る (実機で「配線の先端を選択して、その先端
 * だけ移動できるようにする」)。読めなければ null。
 */
export function wireEndToken(
  lineText: string,
  operators: readonly string[],
  end: 'from' | 'to',
): { readonly column: number; readonly length: number; readonly text: string } | null {
  // **長い綴りから探す** (`-|` を `-` と読み違えない)。
  const found = [...operators]
    .sort((a, b) => b.length - a.length)
    .map((operator) => ({ operator, at: lineText.indexOf(operator) }))
    .find((one) => one.at >= 0);
  if (found === undefined) return null;

  if (end === 'from') {
    const before = lineText.slice(0, found.at);
    const token = /(\S+)(\s*)$/.exec(before);
    if (token === null) return null;
    return { column: before.length - (token[1] ?? '').length - (token[2] ?? '').length, length: (token[1] ?? '').length, text: token[1] ?? '' };
  }

  const after = lineText.slice(found.at + found.operator.length);
  const token = /^(\s*)(\S+)/.exec(after);
  if (token === null) return null;
  return {
    column: found.at + found.operator.length + (token[1] ?? '').length,
    length: (token[2] ?? '').length,
    text: token[2] ?? '',
  };
}
