import { LineCounter, isAlias, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { Document, Node, Pair, ParsedNode } from 'yaml';
import { fail, fenceError, fenceErrorAt, safeToken } from '../errors.ts';
import { LIMITS, isReferenceable } from '../limits.ts';
import { oldSpellingHint, parseAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import type { FenceError, NoteSpec, PartSpec, Result, StyleSpec, WireSpec } from '../types.ts';
import { NOTE_CHARSET, describeChars, isNoteDrawable, unusableChars } from '../tex/escape.ts';
import { rememberRecentPerCards } from 'fence-kit';
import { explainPartNames } from './partNames.ts';
import { explainPinPlaces, readPinPlaces, withSymbolNames } from './pinPlaces.ts';
import type { RawParts } from './pinPlaces.ts';
import { NO_POINTS, parseCompactPart, parseNoteLine, parseNoteText, parseWireLine } from './compact.ts';
import type { Points } from './compact.ts';
import { parseDevicePart } from './device.ts';
import { namesNet } from '../parts.ts';
import { readSpice } from './spice.ts';
import { readUnused } from './unused.ts';
import type { UnusedSpec } from './unused.ts';
import type { SpiceSpec } from '../spice/spec.ts';
import { EMPTY_STYLE, validateStyle } from './style.ts';

const MAX_YAML_MESSAGE = 120;

/**
 * yaml が返す理由に足す案内。
 *
 * `- text b1: R1: resistor a1 a3 10k` のように `: ` を含む値を引用符なしで
 * 書くと、yaml は英語で「Nested mappings are not allowed」とだけ言う。
 * 注釈には部品の書き方をそのまま書き写したくなるので、この形は必ず踏む。
 * どう直すかを添える (これ以外の理由には足さない)。
 */
const YAML_HINTS: Readonly<Record<string, string>> = {
  BLOCK_AS_IMPLICIT_KEY: '(`:` を含む文字は "…" で囲みます)',
};

/**
 * yaml が理由の末尾に付ける自分の行番号。**こちらの行番号と食い違って見える**
 * ので落とす (フェンスの中の数え方なので、帯に出る Markdown の行とは別物)。
 * 行はこちらが付けるほうだけを出す。
 */
const YAML_POSITION = /\s+at line \d+, column \d+:?\s*$/;

/** フェンスの一番外側に書けるキー。読めなかったときの案内はここから作る。 */
export const TOP_LEVEL_KEYS = ['title', 'points', 'parts', 'wires', 'unused', 'nets', 'notes', 'style', 'spice', 'expect'] as const;

export type FenceDocument = {
  /**
   * 図の上に載せる題。書かなければ null。
   * 番地には a より上が無いので、`notes:` の字では上に置けない。
   */
  readonly title: string | null;
  /**
   * 番地に付けた名前。番地が書ける場所ならどこでも使える。
   * 図には出ないが、名前の付いた節点はネットリストにその名前で出る。
   */
  readonly points: Points;
  /**
   * フェンスの中身そのもの。`- source` の注釈が図に書き出す。
   * 書き写すのではなくここから作るので、フェンスを直すと書き出しも動く。
   */
  readonly source: string;
  readonly parts: readonly PartSpec[];
  readonly wires: readonly WireSpec[];
  /** 意図して使わないピン (`unused:`)。図には出ず、検査だけが見る。 */
  readonly unused: readonly UnusedSpec[];
  /** 図に重ねる注釈。回路の一員ではないので parts とは別に持つ。 */
  readonly notes: readonly NoteSpec[];
  readonly style: StyleSpec;
  /** 計算のための値 (`spice:`)。図には出ない。書かなければ null。 */
  readonly spice: SpiceSpec | null;
};

/**
 * 読んだ結果。**`doc` は必ずある** — YAML が転んでも、読めた所は返す
 * (52 の docs/54「エディターを YAML の都合で止めない」)。読めなかった行は
 * `errors` に行番号つきで並ぶ。何も読めなければ中身の空な `doc` が返る。
 */
export type ParseResult = { readonly doc: FenceDocument; readonly errors: readonly FenceError[] };

type LineOf = (node: Node | Pair | null | undefined) => number | null;

/**
 * 番地の `,` がフロー形式で区切りとして読まれたときの返事 (52 の docs/126)。
 * `{ R1: resistor 1,1 3,1 }` は YAML が `R1: resistor 1` と `1 3` と `1` に割るので、
 * かけらを 1 つずつ断っても直し方が分からない。囲み方を 1 度だけ返す。
 */
export const FLOW_SPLIT =
  '`,` はフロー形式 ({ } や [ ]) では区切りになります。番地を書いた字は引用符で囲みます (例 `{ R1: "resistor 1,1 3,1" }`)';

const isNumber = (node: unknown): boolean => isScalar(node) && typeof node.value === 'number';

/**
 * フロー形式の並びが番地の `,` で割れた形か。割れたかけらは**数** (`[1,1 -- 3,1]` の `1`) か、
 * **数字で始まって値の無い鍵** (`{R1: resistor 1,1 3,1}` の `1 3`)。名前も部品 ID も
 * 配線の項目も数そのものにはならないので、ほかの書き方と取り違えない。
 */
function isCommaSplit(node: unknown): boolean {
  if (isSeq(node) && node.flow === true) return node.items.some(isNumber);
  if (!isMap(node) || node.flow !== true) return false;
  return node.items.some((pair) =>
    isNumber(pair.key) || (/^[0-9]/.test(scalarText(pair.key) ?? '') && pair.value === null));
}

/** 割れていれば帯に 1 件だけ積んで true (呼ぶ側はその並びを読まない)。 */
function reportCommaSplit(node: unknown, errors: FenceError[], lineOf: LineOf, fallback: number | null): boolean {
  if (!isCommaSplit(node)) return false;
  errors.push(fenceError(FLOW_SPLIT, lineOf(node as Node) ?? fallback));
  return true;
}

const scalarText = (node: unknown): string | null =>
  isScalar(node) && typeof node.value === 'string' ? node.value : null;

/**
 * フェンスの中身 (YAML) を、行番号を持った 1 行ずつの並びにする。
 * ここで見るのは器の形 (parts はマップ・wires はリスト) と ID だけで、
 * 1 行の中身の解釈は compact.ts に任せる。
 * エラーはすべて行番号つきで返し、読めた部分は捨てない。
 */
function readFence(source: string): ParseResult {
  const lineCounter = new LineCounter();
  // 重複キーは YAML のエラーにせず、こちらで部品 ID として報告する。
  const parsed = parseDocument(source, { lineCounter, uniqueKeys: false });

  const lineOf: LineOf = (node) => {
    const range = (node as { range?: readonly [number, number, number] } | null)?.range;
    return range ? lineCounter.linePos(range[0]).line : null;
  };

  /**
   * **YAML が転んでも、そこで止めない。** `yaml` は転んだ行より前後の読めた所を
   * `contents` に残すので、読めた部品と配線はそのまま返し、読めなかった行だけ
   * 行番号つきで言う (52 の docs/54)。前は 1 か所でも転ぶと `doc: null` を返し、
   * 置く・動かす・消すが全部断られて升目が空になっていた。
   */
  /**
   * **同じ行は 1 件だけ。** yaml は 1 つの壊れ方を別の角度から 2 度言うことがある
   * (「Nested mappings…」と「Implicit keys…」)。帯は人が読む場所で件数に頭打ちが
   * あるので、2 件目は直す場所のある本物のエラーを押し出すだけになる。
   */
  const seen = new Set<number | null>();
  const errors: FenceError[] = parsed.errors.flatMap((error) => {
    // 桁は yaml が数えたものをそのまま使う (こちらで綴りを探し直す必要がない)。
    const { line, col } = lineCounter.linePos(error.pos[0]);
    if (seen.has(line)) return [];
    seen.add(line);
    // yaml のメッセージはライブラリ側の文言。描画時にエスケープされる前提で載せる。
    const reason = (error.message.split('\n')[0] ?? '')
      .replace(YAML_POSITION, '')
      .slice(0, MAX_YAML_MESSAGE);
    const hint = YAML_HINTS[error.code];
    return [fenceErrorAt(`YAML の構文エラー: ${reason}${hint === undefined ? '' : ` ${hint}`}`, line, col)];
  });

  const parts: PartSpec[] = [];
  const wires: WireSpec[] = [];
  const notes: NoteSpec[] = [];
  let style: StyleSpec = EMPTY_STYLE;
  let title: string | null = null;
  let spice: SpiceSpec | null = null;
  let unused: readonly UnusedSpec[] | null = null;

  const contents = parsed.contents;
  if (contents === null) return { doc: { source, title, points: NO_POINTS, parts, wires, unused: [], notes, style, spice }, errors };
  if (!isMap(contents)) {
    // **読める所が 1 つも無くても、空の中身を返す。** ここで止めると、
    // 打ちかけのフェンスに最初の 1 つを置けない (52 の docs/54 の決め 7)。
    errors.push(fenceError(`フェンスの中身は ${TOP_LEVEL_KEYS.join(' / ')} のマップで書きます`, 1));
    return { doc: { source, title, points: NO_POINTS, parts, wires, unused: [], notes, style, spice }, errors };
  }

  // 名前は**先に全部集める**。YAML のマップに順は無いので、`points:` を
  // parts: より下に書いても同じように引けないと、書く順を覚えることになる。
  const points = collectPoints(contents, { errors, lineOf });
  // 部品の番地に書いたピン (`resistor Q1.C 5,1`) は、部品を読む前に場所を決めておく。
  const pinPlaces = readPinPlaces(rawPartsOf(contents), points, writtenStyle(contents, parsed as Document, points), (id, known) =>
    parsePartNamed(contents, id, lineOf, known));

  // `wires:` は `parts:` より上にも書けるので、部品を先に読む (記号を名前で指した端を、番地に直すため)。
  const ordered = [...contents.items].sort((a, b) => Number(scalarText(a.key) === 'wires') - Number(scalarText(b.key) === 'wires'));
  for (const pair of ordered) {
    const key = scalarText(pair.key) ?? '';
    const line = lineOf(pair.key);

    if (key === 'points') {
      // 上で読んである。ここで 2 度読むと理由も 2 度出る。
      continue;
    } else if (['parts', 'wires', 'notes', 'style'].includes(key) && reportCommaSplit(pair.value, errors, lineOf, line)) {
      // 番地の `,` で割れたフロー形式。かけらを 1 つずつ断らず、囲み方だけを返した。
      continue;
    } else if (key === 'parts') {
      collectParts(pair.value as ParsedNode | null, { parts, errors, lineOf, points: pinPlaces.points });
    } else if (key === 'wires') {
      collectWires(pair.value as ParsedNode | null, { wires, errors, lineOf, points: withSymbolNames(points, parts) });
    } else if (key === 'notes') {
      collectNotes(pair.value as ParsedNode | null, { notes, errors, lineOf, points, source });
    } else if (key === 'title') {
      title = readTitle(pair.value as ParsedNode | null, line, errors) ?? title;
    } else if (key === 'style') {
      // `style: *base` のように書けるので、別名は指し先まで開いてから読む。
      const written = pair.value as ParsedNode | null;
      const node = (isAlias(written) ? written.resolve(parsed as Document) : written) as ParsedNode | null;
      // style: が 2 回書かれたら、前に読めたものの上に重ねる (捨てない)。
      const validated = validateStyle(node?.toJSON() as unknown, style, points);
      style = validated.value;
      // 理由はそれを書いた項目の行に付ける (style: の行だけを指しても直す場所が分からない)。
      const keyLine = styleKeyLines(node, lineOf);
      errors.push(...duplicateStyleKeys(node, lineOf));
      errors.push(
        ...validated.messages.map((item) =>
          fenceError(
            item.message,
            (item.key === null ? null : keyLine.get(item.key)) ?? line,
            null,
            // 直すのは値のほう。綴りが行に見つからない (数で書かれた) ときは
            // 項目名で指す — キャレットが立たないよりは近くを指すほうがよい。
            item.token ?? item.key ?? undefined,
          ),
        ),
      );
    } else if (key === 'spice') {
      if (spice !== null) errors.push(fenceError('spice が 2 度書かれています', line, null, key));
      else spice = readSpice(pair.value, line, errors, lineOf);
    } else if (key === 'unused') {
      if (unused !== null) errors.push(fenceError('unused が 2 度書かれています (1 つにまとめます)', line, null, key));
      else unused = readUnused(pair.value, line, errors, lineOf);
    } else if (key === 'nets') {
      // 意図したつながり。突き合わせるのはネットリストを組んだ後 (fence-kit の netProblems。52 の docs/223)。
    } else if (key === 'expect') {
      // 想定どおりのお知らせ。読むのは描いた後 (fence-kit の applyExpectations。52 の docs/145)。
    } else {
      errors.push(
        fenceError(`知らないキーです: ${safeToken(key)} (${TOP_LEVEL_KEYS.join(' / ')} が使えます)`, line, null, key),
      );
    }
  }

  // 名前と部品 ID が同じだと、注釈の指し先がどちらを指すのか決められない。
  errors.push(...collidingPoints(contents, parts, lineOf));

  return { doc: { source, title, points, parts, wires, unused: unused ?? [], notes, style, spice }, errors: explainPartNames(explainPinPlaces(errors, pinPlaces.problems), parts) };
}

/**
 * `title:` を読む。図の上に 1 行で載せる字。
 *
 * 通す字は**注釈の字と同じ関門**を使う (`isNoteDrawable`)。題はフェンスでは
 * TeX に渡さず描き上がった SVG に差し込むので、日本語が出せて、値では
 * 通さない `:` も書ける (「回路図01 R1: resistor の書き方」のように書ける)。
 * TeX が記法として読む字も字として通す (TeX にはそのまま渡さない。約束 3)。
 */
function readTitle(node: ParsedNode | null, line: number | null, errors: FenceError[]): string | null {
  const written = scalarText(node);
  if (written === null) {
    errors.push(fenceError('title は図の上に載せる 1 行の文字で書きます', line));
    return null;
  }
  if (written.trim().length === 0) {
    // 空の題でも節点は置かれるので、図の上に見えない余白だけが増える。
    errors.push(fenceError('title に文字がありません (書かないときは title ごと省きます)', line));
    return null;
  }
  // 絵文字のような字は 1 文字で 2 単位を食う。単位で数えると上限の半分で
  // 「長すぎます」と返り、**本当の理由 (描けない字) が隠れる**。
  if ([...written].length > LIMITS.titleLength) {
    errors.push(fenceError(`title は ${LIMITS.titleLength} 文字までです`, line));
    return null;
  }
  if (!isNoteDrawable(written)) {
    errors.push(fenceError(`title に図へ描けない字があります: ${describeChars(unusableChars(written, 'note'))} (${NOTE_CHARSET} が使えます)`, line, null, written));
    return null;
  }
  return written;
}

/**
 * `points:` を読む。名前 → 番地の表にする。
 *
 * 名前に**番地の形は許さない** (`"1,1": 5,3`)。許すと `1,1` と書いたときに
 * どちらの意味なのかを解決の順で決めることになり、書いた人には見えない。
 * 番地は数字で始まり `,` を含むので、`A1` `P1` `C1` は名前に使える
 * (旧い綴りでは番地と読めたので断っていた。52 の docs/126)。
 */
function collectPoints(
  contents: ParsedNode | null,
  context: { errors: FenceError[]; lineOf: LineOf },
): Points {
  const { errors, lineOf } = context;
  const points = new Map<string, Address>();
  if (!isMap(contents)) return points;

  for (const pair of contents.items) {
    if (scalarText(pair.key) !== 'points') continue;

    const node = pair.value as ParsedNode | null;
    if (reportCommaSplit(node, errors, lineOf, lineOf(pair.key))) continue;
    if (!isMap(node)) {
      errors.push(fenceError('points は「名前: 番地」のマップで書きます', lineOf(node) ?? lineOf(pair.key)));
      continue;
    }

    for (const item of node.items) {
      const name = scalarText(item.key);
      const line = lineOf(item.key) ?? 1;

      if (points.size >= LIMITS.points) {
        errors.push(fenceError(`番地の名前は ${LIMITS.points} 個までです。ここから先は読んでいません`, line));
        return points;
      }
      if (name !== null && parseAddress(name) !== null) {
        errors.push(
          fenceError(`番地の名前 ${safeToken(name)} は番地そのものです (番地と読み分けられません)`, line, null, name),
        );
        continue;
      }
      if (name === null || !isReferenceable(name)) {
        errors.push(
          fenceError(
            `番地の名前 ${safeToken(name ?? '')} は使えません (英数字と _ - だけの ${LIMITS.idLength} 文字まで)`,
            line,
            null,
            name ?? undefined,
          ),
        );
        continue;
      }
      if (points.has(name)) {
        errors.push(fenceError(`番地の名前 ${safeToken(name)} が二重に書かれています`, line, null, name));
        continue;
      }

      const written = scalarText(item.value);
      const address = written === null ? null : parseAddress(written);
      if (address === null) {
        errors.push(
          fenceError(
            `番地の名前 ${safeToken(name)} の行き先は番地で書きます` +
              ` (${oldSpellingHint(written ?? '') ?? `${safeToken(written ?? '')} は番地の形ではありません`})`,
            line,
            null,
            written ?? undefined,
          ),
        );
        continue;
      }

      points.set(name, address);
    }
  }

  return points;
}

/**
 * 番地の名前と同じ ID の部品。**注釈の指し先**は部品 ID か番地のどちらでも
 * 書けるので、同じ名前が両方にあるとどちらを指したのか決められない。
 * 図は描けるので、名前を変えてもらうよう名前のほうの行で伝える。
 */
function collidingPoints(
  contents: ParsedNode | null,
  parts: readonly PartSpec[],
  lineOf: LineOf,
): FenceError[] {
  if (!isMap(contents)) return [];

  const ids = new Set(parts.map((part) => part.id));
  const errors: FenceError[] = [];
  for (const pair of contents.items) {
    if (scalarText(pair.key) !== 'points') continue;
    const node = pair.value as ParsedNode | null;
    if (!isMap(node)) continue;

    for (const item of node.items) {
      const name = scalarText(item.key);
      if (name === null || !ids.has(name)) continue;
      errors.push(
        fenceError(
          `番地の名前 ${safeToken(name)} は部品 ID と同じです (どちらを指すか決められません)`,
          lineOf(item.key),
          null,
          name,
        ),
      );
    }
  }
  return errors;
}

/**
 * style のマップに同じ項目が 2 回書かれていないか。
 * YAML の重複キーはこちらで見ると決めた (uniqueKeys: false) ので、
 * 見ないと後に書いたほうが黙って勝つ。
 */
function duplicateStyleKeys(node: ParsedNode | null, lineOf: LineOf): FenceError[] {
  if (!isMap(node)) return [];

  const seen = new Set<string>();
  const errors: FenceError[] = [];
  for (const pair of node.items) {
    const key = scalarText(pair.key);
    if (key === null) continue;
    if (seen.has(key)) {
      errors.push(fenceError(`style の ${safeToken(key)} が二重に書かれています`, lineOf(pair.key), null, key));
    }
    seen.add(key);
  }
  return errors;
}

/** style のマップの、項目名 → その項目が書かれた行。 */
function styleKeyLines(node: ParsedNode | null, lineOf: LineOf): Map<string, number> {
  const lines = new Map<string, number>();
  if (!isMap(node)) return lines;

  for (const pair of node.items) {
    const key = scalarText(pair.key);
    const line = lineOf(pair.key);
    if (key !== null && line !== null) lines.set(key, line);
  }
  return lines;
}

/** `parts:` の中の、名前と値の組。`parts:` が 2 度書かれていれば続けて並べる。 */
const partPairs = (contents: ParsedNode): readonly Pair[] =>
  (isMap(contents) ? contents.items : [])
    .filter((pair) => scalarText(pair.key) === 'parts')
    .flatMap((pair) => (isMap(pair.value) ? (pair.value.items as Pair[]) : []));

/** 名前 → 1 行の字。同じ名前が 2 度あれば先に書いたほう (`collectParts` も先を採る)。 */
function rawPartsOf(contents: ParsedNode): RawParts {
  const raw = new Map<string, string | null>();
  for (const pair of partPairs(contents)) {
    const id = scalarText(pair.key);
    if (id !== null && !raw.has(id)) raw.set(id, scalarText(pair.value));
  }
  return raw;
}

/** その名前の部品だけを読む。理由は `collectParts` が言うので、ここでは捨てる。 */
function parsePartNamed(contents: ParsedNode, id: string, lineOf: LineOf, points: Points): PartSpec | null {
  const pair = partPairs(contents).find((one) => scalarText(one.key) === id);
  const line = lineOf(pair?.key as Node) ?? 1;
  const text = scalarText(pair?.value);
  const node = pair?.value as ParsedNode | null | undefined;
  const part = text !== null ? parseCompactPart(id, text, line, points) : isMap(node) ? parseDevicePart(id, node, line, lineOf, points) : null;
  return part?.ok === true ? part.value : null;
}

/** ピンの位置を決める見た目 (`pitch` `standard` `wire-width`)。`style:` は `parts:` より下にも書けるので先に読む。 */
function writtenStyle(contents: ParsedNode, document: Document, points: Points): StyleSpec {
  return (isMap(contents) ? contents.items : []).reduce<StyleSpec>((style, pair) => {
    if (scalarText(pair.key) !== 'style') return style;
    const written = pair.value as ParsedNode | null;
    const node = isAlias(written) ? written.resolve(document) : written;
    return validateStyle(node?.toJSON() as unknown, style, points).value;
  }, EMPTY_STYLE);
}

function collectParts(
  node: ParsedNode | null,
  context: { parts: PartSpec[]; errors: FenceError[]; lineOf: LineOf; points: Points },
): void {
  const { parts, errors, lineOf, points } = context;
  if (!isMap(node)) {
    errors.push(fenceError('parts は「ID: 内容」のマップで書きます', lineOf(node)));
    return;
  }

  // parts: が 2 回書かれることがある (uniqueKeys: false) ので、
  // これまでに読めた部品も含めて重複を見る。
  const seen = new Set(parts.map((part) => part.id));
  for (const pair of node.items) {
    const id = scalarText(pair.key);
    const line = lineOf(pair.key) ?? 1;

    if (parts.length >= LIMITS.parts) {
      errors.push(fenceError(`部品は ${LIMITS.parts} 個までです。ここから先は描いていません`, line));
      return;
    }
    if (id === null) {
      errors.push(fenceError('部品の ID は文字列で書きます', line));
      continue;
    }
    if (!isReferenceable(id)) {
      errors.push(
        fenceError(`部品 ID ${safeToken(id)} は使えません (英数字と _ - だけの ${LIMITS.idLength} 文字まで)`, line, null, id),
      );
      continue;
    }
    if (reportCommaSplit(pair.value, errors, lineOf, line)) continue;
    const text = scalarText(pair.value);
    // **中身まで読んでから二重定義を見る。** 同じ名前を 2 度書けるかどうかは
    // 種類で決まるので、種類が読めるまでは決められない。
    // 値がマップなら機器のマップ形式 (`type: device`)。1 行に畳めない形はこれだけ。
    const part = text !== null
      ? parseCompactPart(id, text, line, points)
      : isMap(pair.value) ? parseDevicePart(id, pair.value, line, lineOf, points) : null;

    if (seen.has(id) && !repeatsName(parts, id, part)) {
      errors.push(fenceError(`部品 ${safeToken(id)} が二重に定義されています`, line, null, id));
      continue;
    }
    // ID は読めたので、中身が読めなくても二重定義は二重定義として報告する。
    seen.add(id);

    if (part === null) {
      errors.push(fenceError(`部品 ${safeToken(id)} の内容は「種類 番地 番地 値」の 1 行で書きます`, line));
      continue;
    }
    if (part.ok) parts.push(part.value);
    else errors.push(part.error);
  }
}

/**
 * 同じ名前をもう一度書いてよいか。**ID がそのまま図に出る記号
 * (`port` / `vcc` / `vee`) だけ**が、同じ名前を何度でも名乗れる。
 *
 * 電源やグラウンドを同じ名前で何か所にも描くのは回路図の書き方そのもので、
 * 名前が同じなら同じ節点として数える (`model/nets.ts`)。ほかの部品の ID は
 * 配線から指すための名前なので、重なると**どちらを指したのか決められない**。
 *
 * **先に書かれたほうも同じ仲間でなければ断る** (`VCC: resistor` のあとの
 * `VCC: vcc` は、書いた人が名前を取り違えている)。
 */
function repeatsName(
  parts: readonly PartSpec[],
  id: string,
  part: Result<PartSpec> | null,
): boolean {
  if (part === null || !part.ok || !namesNet(part.value.type)) return false;
  return parts.every((other) => other.id !== id || namesNet(other.type));
}

function collectWires(
  node: ParsedNode | null,
  context: { wires: WireSpec[]; errors: FenceError[]; lineOf: LineOf; points: Points },
): void {
  const { wires, errors, lineOf, points } = context;
  if (!isSeq(node)) {
    errors.push(fenceError('wires は「- 端点 -- 端点」を並べたリストで書きます', lineOf(node)));
    return;
  }

  for (const item of node.items) {
    const text = scalarText(item);
    const line = lineOf(item as Node) ?? 1;

    if (text === null) {
      errors.push(fenceError('配線は 1 行の文字列で書きます', line));
      continue;
    }

    const parsed = parseWireLine(text, line, points);
    if (!parsed.ok) {
      errors.push(parsed.error);
      continue;
    }

    // つなぎ書きは 1 行が何区間にもなるので、行の数ではなく引く本数で頭を打たせる。
    if (wires.length + parsed.value.length > LIMITS.wires) {
      errors.push(fenceError(`配線は ${LIMITS.wires} 本までです。ここから先は描いていません`, line));
      return;
    }
    wires.push(...parsed.value);
  }
}

/**
 * `notes:` を 1 項目ずつ読む。項目は 2 通りの形で書かれる。
 *
 * - 文字列 (`- circle R1 red`) — 図に重ねる印
 * - 項目 1 つのマップ (`- text b1 blue: ここで分圧する`) — 図に重ねる字
 *
 * 字だけマップなのは YAML の都合。プレーンスカラーには `: ` を書けず、
 * `- text b1 "R1: resistor a1 a3 10k"` は**エラーにならずマップになってしまう**
 * (実測)。字を値の側に置けば、引用の要不要は YAML が決める。
 */
function collectNotes(
  node: ParsedNode | null,
  context: { notes: NoteSpec[]; errors: FenceError[]; lineOf: LineOf; points: Points; source: string },
): void {
  const { notes, errors, lineOf, points, source } = context;
  if (!isSeq(node)) {
    errors.push(fenceError('notes は「- circle 部品ID」や「- text 番地: 文字」を並べたリストで書きます', lineOf(node)));
    return;
  }

  for (const item of node.items) {
    const line = lineOf(item as Node) ?? 1;

    if (notes.length >= LIMITS.notes) {
      errors.push(fenceError(`注釈は ${LIMITS.notes} 個までです。ここから先は描いていません`, line));
      return;
    }

    if (reportCommaSplit(item, errors, lineOf, line)) continue;
    const note = readNote(item as ParsedNode | null, line, lineOf, points, source);
    if (note.ok) notes.push(note.value);
    else errors.push(note.error);
  }
}

/** 書かれたままの字。**引用符も含めて**返す (書き戻しで書いた人の綴りを変えないため)。 */
const rawText = (node: unknown, source: string): string | null => {
  const range = (node as { range?: readonly [number, number, number] } | null)?.range;
  return range ? source.slice(range[0], range[1]) : null;
};

/** 注釈 1 項目。書かれた形 (文字列かマップか) で読み方を選ぶ。 */
function readNote(
  item: ParsedNode | null,
  line: number,
  lineOf: LineOf,
  points: Points,
  source: string,
): Result<NoteSpec> {
  const text = scalarText(item);
  if (text !== null) return parseNoteLine(text, line, points);

  if (isMap(item) && item.items.length === 1) {
    const pair = item.items[0];
    const head = scalarText(pair?.key);
    const body = scalarText(pair?.value);
    const keyLine = lineOf(pair?.key) ?? line;

    if (head === null) return fail('注釈の種類と場所は文字列で書きます', keyLine);
    // 数や真偽値をそのまま渡すと `1.0` が `1` になって図に出る。引用してもらう。
    if (body === null) return fail('注釈の文字は文字列で書きます (数だけのときは引用符で囲みます)', keyLine);
    // **本文は書かれたまま控える** (引用符も含めて)。規則で引用し直すと、
    // 要らない引用を外してしまう行がある (例と文法リファレンスで 8 行)。
    return parseNoteText(head, body, keyLine, points, rawText(pair?.value, source) ?? body);
  }

  return fail('注釈は「- circle 部品ID」か「- text 番地: 文字」で書きます', line);
}

/**
 * 読んだ結果は**直前の 2 本文ぶん覚える** (`rememberRecent`。部品カードの表ごとに分けて。52 の docs/158)。マップの試し当ては
 * 1 回のうちに同じ本文を何度も読むので、そのたびに YAML を通すと拡張ホストが
 * 埋まる (52 の docs/27 の実測)。**答えは読み取り専用**で、呼ぶ側に書き換える所は無い。
 */
export const parseFence = rememberRecentPerCards(readFence);
