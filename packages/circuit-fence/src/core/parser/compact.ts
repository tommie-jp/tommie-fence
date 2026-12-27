import { fail, fenceError, ok, safeToken } from '../errors.ts';
import { LIMITS, isReferenceable } from '../limits.ts';
import { formatAddress, isSameAddress, parseAddress } from '../model/address.ts';
import type { WireOperator } from '../model/address.ts';
import {
  DEFAULT_NOTE_ALIGN, DEFAULT_NOTE_SIZE, NOTE_ALIGNS, NOTE_BOX_SOLID, NOTE_COLOR_NAMES,
  NOTE_KINDS, NOTE_LEADINGS, NOTE_SIZE_NAMES, isNoteAlign, isNoteLeading, isNoteSize, noteColor,
} from '../notes.ts';
import { NOTE_CHARSET, describeChars, isNoteDrawable, unusableChars } from '../tex/escape.ts';
import { readPinReference } from './pinReference.ts';
import { NO_POINTS, addressProblem, looksLikeAddress, readAddress } from './readAddress.ts';
import type { Points } from './readAddress.ts';
import type { Endpoint, FenceError, NoteSpec, NoteTextStyle, Result, WireSpec } from '../types.ts';
import { NOTE_MIRROR_WORD, isNoteRotation, noteRotationOf, type NoteAlign, type NoteLeading, type NoteSize } from '../notes.ts';

export { parseCompactPart } from './partLine.ts';
export { ADDRESS_FORM, NO_POINTS, addressProblem, looksLikeAddress, readAddress } from './readAddress.ts';
export type { Points } from './readAddress.ts';
export { MIRROR_WORD, ORIENTATIONS, isRotationWord, readTurnWords, rotationWord } from './turnWords.ts';

/**
 * 配線の演算子。TikZ と同じ 3 つだけ (学習コストを増やさない)。
 * **前後の空白は正規表現に入れない** (`\s*` を両側に付けると、演算子の続かない長い空白の並びで、長さの 2 乗の時間がかかる)。
 * 分けた後で、語の側を `trim` する。
 */
const WIRE_OPERATOR = /(--|-\||\|-)/;

/** 配線 1 行の書き方。端点はいくつ並べてもよい。 */
const WIRE_FORM = '「端点 -- 端点 [-- 端点 …]」';

/**
 * `a3 -- a4` や `b1 -- b3 |- U1.+` の 1 行を読む。演算子は TikZ と同じ 3 つ。
 *
 * - `--` まっすぐ。端点が揃っていなくてもそのまま斜めに引く (勝手に折らない)
 * - `-|` 先に横、それから縦
 * - `|-` 先に縦、それから横
 *
 * 端点は 3 つ以上並べられる。1 行が 1 本の信号経路として読めるようにするための
 * 書き方で、**ここで隣どうしの 1 区間ずつに開いて返す**。中間モデルから先は
 * 区間の並びしか見ないので、黒丸も T 字もネットリストもそのまま使える。
 * どの区間も行番号は書かれた 1 行のまま (折り返した先を指しても直しに行けない)。
 */
export function parseWireLine(
  text: string,
  line: number,
  points: Points = NO_POINTS,
): Result<readonly WireSpec[]> {
  // 端点 n 個と演算子 n-1 個が交互に並ぶので、割った結果は必ず奇数長になる。
  const tokens = text.trim().split(WIRE_OPERATOR).map((token) => token.trim());
  if (tokens.length < 3 || tokens.length % 2 === 0) {
    return fail(`配線は ${WIRE_FORM} で書きます`, line);
  }

  const endpoints: Endpoint[] = [];
  // 書かれた綴りも順に控える (書き戻すときに名前が番地へ化けないように)。
  const written: string[] = [];
  for (let index = 0; index < tokens.length; index += 2) {
    const token = tokens[index] ?? '';
    // 端点を書き忘れた (`a1 -- a3 --`)。空の字を「番地の形ではありません」と
    // 返しても、どこが空なのか読めない。書き方のほうを返す。
    if (token.length === 0) return fail(`配線は ${WIRE_FORM} で書きます`, line);

    const endpoint = readEndpoint(token, line, points);
    if (!endpoint.ok) return endpoint;
    endpoints.push(endpoint.value);
    written.push(token.trim());
  }

  const wires: WireSpec[] = [];
  for (const [index, from] of endpoints.slice(0, -1).entries()) {
    const to = endpoints[index + 1];
    const operator = tokens[index * 2 + 1];
    if (to === undefined || operator === undefined) continue;

    if (from.kind === 'cell' && to.kind === 'cell' && isSameAddress(from.address, to.address)) {
      return fail(`配線の両端が同じ番地です (${formatAddress(from.address)})`, line);
    }
    wires.push({
      from, to, operator: operator as WireOperator, line,
      spelling: [written[index] ?? '', written[index + 1] ?? ''],
    });
  }

  return ok(wires);
}

/**
 * 配線の端。`3,1` のような番地か、`U1.out` のようなピン。
 *
 * **番地は数字で始まり `,` を含み、ピンは英字で始まる** (`U1.5` は DIP の 5 番ピン)。
 * 番地の形で読めなかった語 (`2.555,1`) はピンとして読まずに番地の案内を返す。
 */
function readEndpoint(token: string, line: number, points: Points): Result<Endpoint> {
  const named = points.get(token);
  if (named !== undefined) return ok({ kind: 'cell', address: named });

  const address = parseAddress(token);
  if (address !== null) return ok({ kind: 'cell', address });
  if (looksLikeAddress(token)) return fail(addressProblem(token, points), line, token);

  const pin = readPinReference(token);
  if (pin !== null) return ok({ kind: 'pin', ...pin });

  // ここまで来た綴りは番地でもピンでもない。案内だけを返す
  // (番地としての読み直しは済んでいる)。
  return fail(addressProblem(token, points), line, token);
}

/** 印の既定の色。目立たせるために書くものなので、書かなければ赤。 */
const DEFAULT_MARK_COLOR = 'red';

/** 太字にする語。大きさや寄せと違って 1 語しかないので、表を持たない。 */
const BOLD_WORD = 'bold';

/** 注釈の字に使える字。escape.ts の関門と対にして書く (片方だけ増やさない)。 */

/**
 * 字は YAML の値として書く。**フェンスの側で引用符を決めない**のは、
 * YAML のプレーンスカラーに `: ` を書けないため (`- text b1 "R1: resistor"` は
 * 黙ってマップになり、エラーにもならない)。値にすれば引用は YAML の仕事になる。
 */
const TEXT_FORM = '「- text 番地 [色や大きさ]: 文字」';
const CIRCLE_FORM = '「- circle 部品IDか番地 [色]」';
const BOX_FORM = '「- box 番地 番地 [色]」';
const ARROW_FORM = '「- arrow 起点 終点 [色]」';
const LINE_FORM = '「- line 起点 終点 [色]」';
const SOURCE_FORM = '「- source 番地 [色や大きさ]」';

/** 字を持たない注釈の書き方。`:` を書いてしまった人に、正しい形を返すのに使う。 */
const LINE_FORMS: Readonly<Record<string, string>> = {
  circle: CIRCLE_FORM,
  box: BOX_FORM,
  arrow: ARROW_FORM,
  source: SOURCE_FORM,
};

/**
 * その種類の書き方。**自分の持ちものだけ**を見る。素の `[名前]` で引くと
 * `toString` のような Object.prototype の名前が当たり、書き方でない値を
 * そのまま図の下の帯に出してしまう。
 */
const lineFormOf = (kind: string): string | null =>
  Object.hasOwn(LINE_FORMS, kind) ? (LINE_FORMS[kind] ?? null) : null;

const noteKindList = (): string => NOTE_KINDS.join(' / ');

/**
 * 字に添えられる語ぜんぶ。知らない語を返すときの案内に使う。
 * 行送りは書き出しにしか効かないので、**そこに書けるときだけ**添える
 * (どこでも並べると、字の注釈で書いて効かない語を勧めることになる)。
 */
const wordHint = (forSource: boolean): string =>
  `色: ${NOTE_COLOR_NAMES.join(' / ')}、` +
  `大きさ: ${NOTE_SIZE_NAMES.join(' / ')}、` +
  `寄せ: ${NOTE_ALIGNS.join(' / ')}、太字: ${BOLD_WORD}` +
  (forSource ? `、行送り: ${NOTE_LEADINGS.join(' / ')}` : '');

/** 行送りの語を書ける場所。効かないところに書かれたら、これを添えて返す。 */
const LEADING_BELONGS = `書き出し (source) にだけ書けます`;

const readNoteColor = (token: string, line: number): Result<string> =>
  noteColor(token) === null
    ? fail(`注釈の色 ${safeToken(token)} は知りません (${NOTE_COLOR_NAMES.join(' / ')} が使えます)`, line, token)
    : ok(token);

const writtenTwice = (what: string, first: string, second: string, line: number): FenceError =>
  fenceError(
    `注釈の${what}が二重に書かれています (${safeToken(first)} と ${safeToken(second)})`,
    line,
    null,
    // 指すのは**後に書いたほう**。同じ語を 2 度書いたときだけ先のほうに立つが、
    // どちらを消しても直るので迷わせない。
    second,
  );

/** 注釈に添えられた語ぜんぶ。行送りは書き出しにしか無いので、字の見た目と分けて返す。 */
type NoteWords = {
  readonly style: NoteTextStyle;
  readonly leading: NoteLeading | null;
};

/**
 * 字に添えられた語を読む。**語ごとに読む場所を決めない**ので、
 * 色・大きさ・寄せ・太字・行送りをどの順に書いてもよい
 * (書き手が順を覚えなくて済む)。
 *
 * 二重に書かれたら理由を返す。後に書いたほうを黙って勝たせると、
 * 直したつもりの指定が効かない図が出る (約束 5)。
 */
function readNoteWords(tokens: readonly string[], line: number, forSource: boolean): Result<NoteWords> {
  let color: string | null = null;
  let size: NoteSize | null = null;
  let align: NoteAlign | null = null;
  let bold = false;
  let leading: NoteLeading | null = null;
  let rotate: NoteTextStyle['rotate'] = 0;

  for (const token of tokens) {
    if (noteColor(token) !== null) {
      if (color !== null) return { ok: false, error: writtenTwice('色', color, token, line) };
      color = token;
    } else if (isNoteSize(token)) {
      if (size !== null) return { ok: false, error: writtenTwice('大きさ', size, token, line) };
      size = token;
    } else if (isNoteAlign(token)) {
      if (align !== null) return { ok: false, error: writtenTwice('寄せ', align, token, line) };
      align = token;
    } else if (token === BOLD_WORD) {
      if (bold) return { ok: false, error: writtenTwice('太字', BOLD_WORD, token, line) };
      bold = true;
    } else if (isNoteRotation(token)) {
      // **回るのは字だけ。** 書き出しは何行もあるので、回すと図の外の帯に収まらない。
      if (forSource) return fail(`${safeToken(token)} は字の注釈 (text) にだけ書けます`, line, token);
      if (rotate !== 0) return { ok: false, error: writtenTwice('向き', `r${rotate}`, token, line) };
      rotate = noteRotationOf(token) ?? 0;
    } else if (token === NOTE_MIRROR_WORD) {
      // **circuit の字は指し先そのものに置く**ので、反転する側が無い
      // (breadboard と perfboard は指し先の上に置くので、下へ逃がせる)。
      return fail(
        `${safeToken(token)} は書けません (字を指し先そのものに置くので、移す側がありません)`,
        line,
        token,
      );
    } else if (isNoteLeading(token)) {
      if (!forSource) return fail(`${safeToken(token)} は${LEADING_BELONGS}`, line, token);
      if (leading !== null) return { ok: false, error: writtenTwice('行送り', leading, token, line) };
      leading = token;
    } else {
      return fail(`注釈の言葉 ${safeToken(token)} は知りません (${wordHint(forSource)} が使えます)`, line, token);
    }
  }

  return {
    ok: true,
    value: {
      style: { color, size: size ?? DEFAULT_NOTE_SIZE, align: align ?? DEFAULT_NOTE_ALIGN, bold, rotate },
      leading,
    },
  };
}

/**
 * `circle R1 red` の 1 行を読む (`notes:` に文字列で並べた項目)。
 * 指し先が部品 ID か番地かはここでは決めない (部品の表を持っていないため)。
 */
export function parseNoteLine(
  text: string,
  line: number,
  points: Points = NO_POINTS,
): Result<NoteSpec> {
  const tokens = text.trim().split(/\s+/).filter((token) => token.length > 0);
  const [kind, ...rest] = tokens;

  if (kind === undefined) return fail(`注釈の種類がありません (${noteKindList()} が使えます)`, line);
  if (kind === 'text') return fail(`text は ${TEXT_FORM} で書きます (文字は YAML の値にします)`, line);

  switch (kind) {
    case 'circle':
      return readCircleNote(rest, line);
    case 'box':
      return readBoxNote(rest, line, points);
    case 'arrow':
      return readArrowNote(rest, line);
    case 'line':
      return readLineNote(rest, line);
    case 'source':
      return readSourceNote(rest, line, points);
    default:
      return fail(`注釈の種類 ${safeToken(kind)} は知りません (${noteKindList()} が使えます)`, line, kind);
  }
}

/** 印に書けるのは指し先と色だけ。字の言葉を書いても効かないので、形を示して返す。 */
function readMarkColor(token: string | undefined, form: string, line: number): Result<string> {
  if (token === undefined) return ok(DEFAULT_MARK_COLOR);
  if (isNoteLeading(token)) {
    return fail(`${form} で書きます (${safeToken(token)} は${LEADING_BELONGS})`, line, token);
  }
  if (isNoteSize(token) || isNoteAlign(token) || token === BOLD_WORD) {
    return fail(`${form} で書きます (${safeToken(token)} は字の注釈にだけ書けます)`, line, token);
  }
  if (token === NOTE_BOX_SOLID) {
    return fail(`${form} で書きます (${safeToken(token)} は枠 (box) にだけ書けます)`, line, token);
  }
  return readNoteColor(token, line);
}

function readCircleNote(rest: readonly string[], line: number): Result<NoteSpec> {
  const [target, colorToken, ...extra] = rest;
  if (target === undefined || extra.length > 0) return fail(`circle は ${CIRCLE_FORM} で書きます`, line);
  if (!isNoteTarget(target)) return fail(notReferenceable(target), line, target);

  const color = readMarkColor(colorToken, `circle は ${CIRCLE_FORM}`, line);
  return color.ok ? ok({ kind: 'circle', target, color: color.value, line, written: rest }) : color;
}

/**
 * `box a1 c3 blue` を読む。2 つの番地が枠の対角になる。
 * 同じ番地を 2 回書くのは書き間違いではない (1 マスだけを囲むということ)。
 */
function readBoxNote(rest: readonly string[], line: number, points: Points): Result<NoteSpec> {
  const [fromToken, toToken, ...words] = rest;
  if (fromToken === undefined || toToken === undefined || words.length > 2) {
    return fail(`box は ${BOX_FORM} で書きます`, line);
  }

  const from = readAddress(fromToken, line, points);
  if (!from.ok) return from;
  const to = readAddress(toToken, line, points);
  if (!to.ok) return to;

  // 色と線の引き方は**順不同**。見た目の語をどこでも順不同で読むのと同じ。
  const solid = words.includes(NOTE_BOX_SOLID);
  const colorToken = words.find((word) => word !== NOTE_BOX_SOLID);
  const color = readMarkColor(colorToken, `box は ${BOX_FORM}`, line);
  return color.ok
    ? ok({ kind: 'box', from: from.value, to: to.value, color: color.value, solid, line, written: rest })
    : color;
}

/**
 * `arrow a5 R1 blue` を読む。両端とも部品 ID か番地で、
 * どちらかはここでは決めない (印と同じ扱い)。
 */
function readArrowNote(rest: readonly string[], line: number): Result<NoteSpec> {
  const [fromToken, toToken, colorToken, ...extra] = rest;
  if (fromToken === undefined || toToken === undefined || extra.length > 0) {
    return fail(`arrow は ${ARROW_FORM} で書きます`, line);
  }
  if (!isNoteTarget(fromToken)) return fail(notReferenceable(fromToken), line, fromToken);
  if (!isNoteTarget(toToken)) return fail(notReferenceable(toToken), line, toToken);

  const color = readMarkColor(colorToken, `arrow は ${ARROW_FORM}`, line);
  return color.ok
    ? ok({ kind: 'arrow', from: fromToken, to: toToken, color: color.value, line, written: rest })
    : color;
}

/** `line a1 a5 ink` を読む。指し棒と同じ形で、矢が付かないだけ。 */
function readLineNote(rest: readonly string[], line: number): Result<NoteSpec> {
  const [fromToken, toToken, colorToken, ...extra] = rest;
  if (fromToken === undefined || toToken === undefined || extra.length > 0) {
    return fail(`line は ${LINE_FORM} で書きます`, line);
  }
  if (!isNoteTarget(fromToken)) return fail(notReferenceable(fromToken), line, fromToken);
  if (!isNoteTarget(toToken)) return fail(notReferenceable(toToken), line, toToken);

  const color = readMarkColor(colorToken, `line は ${LINE_FORM}`, line);
  return color.ok
    ? ok({ kind: 'line', from: fromToken, to: toToken, color: color.value, line, written: rest })
    : color;
}

/**
 * 印と指し棒の指し先になれる綴りか。**部品 ID か番地**のどちらか。
 * 交点の間の番地 (`a1a5`) は部品 ID と同じ字種なので、番地としても読んでみる。
 */
const isNoteTarget = (token: string): boolean => isReferenceable(token) || parseAddress(token) !== null;

const notReferenceable = (token: string): string =>
  `${safeToken(token)} は部品 ID にも番地にもなりません`
  + ` (部品 ID は英数字と _ - だけの ${LIMITS.idLength} 文字まで、番地は 1,1 / 2.5,1)`;

/**
 * `source a6 blue tiny` を読む。中身はフェンス自身から作るので、
 * ここでは場所と見た目だけ。見た目の言葉は字の注釈と同じものが使える。
 */
function readSourceNote(rest: readonly string[], line: number, points: Points): Result<NoteSpec> {
  const [atToken, ...words] = rest;
  if (atToken === undefined) return fail(`source は ${SOURCE_FORM} で書きます`, line);

  const at = readAddress(atToken, line, points);
  if (!at.ok) return at;

  const looks = readNoteWords(words, line, true);
  if (!looks.ok) return looks;

  const { style, leading } = looks.value;
  return ok({ kind: 'source', at: at.value, ...style, leading, line, written: rest });
}

/**
 * `text b1 blue: ここで分圧する` を読む。`head` が `:` の左、`body` が右。
 * 字は的を問わず日本語まで通す (フェンスでは TeX に渡さないため。escape.ts)。
 */
export function parseNoteText(
  head: string,
  body: string,
  line: number,
  points: Points = NO_POINTS,
  /** 書かれたままの本文 (引用符も含む)。渡されなければ読んだ字そのもの。 */
  bodyWritten: string = body,
): Result<NoteSpec> {
  const tokens = head.trim().split(/\s+/).filter((token) => token.length > 0);
  const [kind, atToken, ...words] = tokens;

  if (kind !== 'text') {
    // `- box a1: c3` は YAML がマップとして読む。知っている種類なのに
    // 「種類を知りません」と返すと、直すのは種類ではないのに種類を疑わせる。
    const form = kind === undefined ? null : lineFormOf(kind);
    return form === null
      ? fail(`注釈の種類 ${safeToken(kind ?? '')} は知りません (${noteKindList()} が使えます)`, line, kind)
      : fail(`${kind} は ${form} の 1 行で書きます (文字は付きません)`, line);
  }
  if (atToken === undefined) return fail(`text は ${TEXT_FORM} で書きます`, line);

  const at = readAddress(atToken, line, points);
  if (!at.ok) return at;

  if (body.trim().length === 0) return fail(`注釈の文字がありません (${TEXT_FORM} で書きます)`, line);
  if ([...body].length > LIMITS.noteLength) {
    return fail(`注釈の文字が長すぎます (${LIMITS.noteLength} 文字まで)`, line);
  }
  if (!isNoteDrawable(body)) {
    return fail(`注釈の文字に使えない文字があります: ${describeChars(unusableChars(body, 'note'))} (${NOTE_CHARSET} が使えます)`, line);
  }

  const looks = readNoteWords(words, line, false);
  return looks.ok
    ? ok({
      kind: 'text', at: at.value, text: body, bodyWritten,
      ...looks.value.style, line, written: [atToken, ...words],
    })
    : looks;
}
