import { schematicSpellingFor } from 'fence-kit';
import { fail, ok, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { ADDRESS_RANGE, formatAddress, isSameAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { DEVICE, closestPartType, lookupPartType, partTypeNames, resolvePartTypeName, type PartTypeName } from '../parts.ts';
import type { PartSpec, PortDirection, Result } from '../types.ts';
import { modelProblem } from './models.ts';
import { readRailVolts, signedVoltsMessage } from './railVolts.ts';
import { NO_POINTS, readAddress } from './readAddress.ts';
import type { Points } from './readAddress.ts';
import { NO_TURNED, isTurnWord, turnTwice, withTurn, type Turned } from './turnWords.ts';
import { wordsOf } from './words.ts';

const typeList = (): string => partTypeNames().join(' / ');

/**
 * 読み取り中の 1 行の頭。種類は正式名に畳んであり、`written` だけが
 * 書かれた綴り (略記のことがある) を覚えている。
 * エラー文には `written` を出す — 書いた行と照らせないと行番号が生きない。
 */
type PartHead = {
  readonly id: string;
  readonly type: PartTypeName;
  readonly written: string;
  readonly line: number;
  readonly points: Points;
};

/**
 * `resistor a1 a3 10k` の 1 行を読む。略記 (`r a1 a3 10k`) もここで受ける。
 * 両端が斜めでも通す (circuitikz は任意の角度に引ける)。同じ番地どうしだけは
 * 向きも長さも決まらないので通さない。
 */
export function parseCompactPart(
  id: string,
  text: string,
  line: number,
  points: Points = NO_POINTS,
): Result<PartSpec> {
  const words = wordsOf(text, `部品 ${safeToken(id)}`, line);
  if (!words.ok) return words;
  const [written, ...rest] = words.value;

  if (written === undefined) {
    return fail(`部品 ${safeToken(id)} の種類がありません (${typeList()} が使えます)`, line);
  }

  // 機器はピンの名前を並べるので 1 行に畳めない。種類を知らないとは言わず、書き方を返す。
  if (written === DEVICE) {
    return fail(`${DEVICE} は 1 行では書けません。type: ${DEVICE} と at・pins を並べたマップ形式で書きます`, line, written);
  }

  // 略記はここで正式名に畳む。以降と中間モデルには正式名だけが流れる。
  const typeName = resolvePartTypeName(written);
  const type = typeName === null ? null : lookupPartType(typeName);
  if (typeName === null || type === null) {
    // 基板の図の種類なら、一覧より先に回路図での書き方を言う (直前に書いたフェンスの綴りを持ち込みやすい)。
    const other = schematicSpellingFor(written, (name) => resolvePartTypeName(name) !== null);
    if (other !== null) return fail(other, line, written);
    // 種類が増えるほど羅列は読みにくいので、近いものがあればそれだけを添える。
    const closest = closestPartType(written);
    const hint = closest === null ? `${typeList()} が使えます` : `${closest} のことですか?`;
    return fail(`種類 ${safeToken(written)} は知りません (${hint})`, line, written);
  }

  // `@` は基板の図の置き方。番地の間違いとして言うと、何を消せばよいか分からない。
  if (rest[0] === '@') {
    return fail(`@ は要りません。回路図では、種類のすぐ後ろに番地を書きます (${[typeName, ...rest.slice(1, 2).map(safeToken)].join(' ')})`, line, '@');
  }

  const head: PartHead = { id, type: typeName, written, line, points };
  if (type.kind === 'two-terminal') return readTwoTerminal(head, rest);
  return type.kind === 'one-terminal' ? readOneTerminal(head, rest) : readMultiTerminal(head, rest);
}

/**
 * `Q1: npn d8 2SC1815` / `U1: opamp c5 +up` の形。
 * 番地のあとに来るのは向きか値。向きは決まった語なので見分けられる。
 */
function readMultiTerminal(head: PartHead, rest: string[]): Result<PartSpec> {
  const { id, type, written, line, points } = head;
  const isKicad = type === 'kicad';
  const shape = `${safeToken(written)} は「種類 番地 [向き] ${isKicad ? '記号 [値]' : '[型番]'}」で書きます`;

  const [atToken, ...extra] = rest;
  if (atToken === undefined) return fail(shape, line);

  const at = readAddress(atToken, line, points);
  if (!at.ok) return at;

  let turned: Turned = NO_TURNED;
  let value: string | null = null;
  let kicadValue: string | null = null;

  for (const token of extra) {
    const next = withTurn(turned, token);
    if (next === 'twice') return fail(turnTwice(written), line);
    if (next !== null) {
      turned = next;
      continue;
    }
    const isSecond = isKicad && value !== null;
    if (isSecond ? kicadValue !== null : value !== null) return fail(`${shape}${SPACED_VALUE}`, line);
    if (token.includes(',')) return fail(commaInValue(token), line, token);
    const longest = !isKicad ? LIMITS.valueLength : isSecond ? LIMITS.kicadValueLength : LIMITS.kicadRefLength;
    if ([...token].length > longest) return fail(`値が長すぎます (${longest} 文字まで)`, line);
    if (isSecond) kicadValue = token;
    else value = token;
  }

  // 働きで並べた IC は型番で並びを、KiCad の記号は参照で記号を引く。引けなければ描けないので断る (`models.ts`)。
  const refused = modelProblem(type, id, value);
  if (refused !== null) return fail(refused, line, value ?? written);

  return ok({
    kind: 'multi-terminal', id, type, at: at.value, value, ...(kicadValue === null ? {} : { kicadValue }),
    orientation: turned.orientation, turn: turned.turn, line,
    // **書かれた綴りをそのまま持つ。** `points:` の名前で書いた番地や種類の
    // 別名が、書き戻すときに化けないようにするため (52 の docs/54 の段 1)。
    spelling: [atToken], written,
  });
}

/**
 * 番地のあとに書ける `キー=字` の札。値と違って順番を決めない
 * (見た目の語を順不同で読むのと同じ。書き手が並びを覚えなくてよい)。
 */
const PART_TAGS = { i: '電流', v: '電圧', l: 'ラベル' } as const;
type PartTag = keyof typeof PART_TAGS;

/**
 * 矢を返す形 (`i<=` `v<=`)。**極性のある部品のための逃げ道**で、
 * 向きのない部品では番地を入れ替えるほうを使う (綴りを 1 つに保つ)。
 * 極性のある部品は番地の順が極性で決まるので、入れ替えでは返せない。
 */
const REVERSED = '<';

const tagList = (): string =>
  Object.entries(PART_TAGS)
    .map(([key, name]) => `${key}= ${name}`)
    .join(' と ');

const isPartTag = (key: string): key is PartTag => Object.hasOwn(PART_TAGS, key);

/** 2 つめの番地を、1 つめからの向きとマスの数で書いた形 (`down2` `right1.5`)。 */
const STEP = /^(up|down|left|right)(\d+(?:\.\d+)?)$/;

/** その綴りが `down2` の形か。書き戻しと、端の入れ替え (`edit/turn.ts`) が見分けに使う。 */
export const isStep = (token: string): boolean => STEP.test(token);

/**
 * 2 つめの番地。番地・名前・ピンのほかに `down2` も読む — 1 つめをピンで書いた部品は、相手の番地に端数が付くので、
 * 数えさせずに「そこから下へ 2 マス」と書けるようにする。**向きと長さは 1 語** (離すと、長さを忘れたとき値と取り違える)。
 */
function readSecondEnd(token: string, from: Address, line: number, points: Points): Result<Address> {
  const step = points.has(token) ? null : STEP.exec(token);
  if (step === null) return readAddress(token, line, points);

  const length = Number(step[2]);
  if (length === 0) return fail(`${safeToken(token)} は長さが 0 です (down2 のように書きます)`, line, token);
  const [row, col] = { up: [-length, 0], down: [length, 0], left: [0, -length], right: [0, length] }[step[1] as 'up'] as [number, number];
  const trim = (value: number): number => Number(value.toFixed(LIMITS.addressDecimals));
  const to = { row: trim(from.row + row), col: trim(from.col + col) };
  if (to.row < 0 || to.col < 0 || to.row > LIMITS.rows - 1 || to.col > LIMITS.columns - 1) {
    return fail(`${safeToken(token)} の先は番地の外です (${ADDRESS_RANGE})`, line, token);
  }
  return ok(to);
}

function readTwoTerminal(head: PartHead, rest: string[]): Result<PartSpec> {
  const { id, type, written, line, points } = head;
  const [fromToken, toToken, ...extra] = rest;

  if (fromToken === undefined || toToken === undefined) {
    return fail(`${safeToken(written)} は「種類 番地 番地 [値] [l=字] [i=字] [v=字]」で書きます`, line);
  }

  const from = readAddress(fromToken, line, points);
  if (!from.ok) return from;
  const to = readSecondEnd(toToken, from.value, line, points);
  if (!to.ok) return to;

  if (isSameAddress(from.value, to.value)) {
    return fail(`${safeToken(written)} の両端が同じ番地です (${formatAddress(from.value)})`, line);
  }

  const tags: { -readonly [K in PartTag]: string | null } = { i: null, v: null, l: null };
  const reversed: { -readonly [K in PartTag]: boolean } = { i: false, v: false, l: false };
  let value: string | null = null;

  for (const token of extra) {
    // `=` を含む札は先に拾う。値には `=` を書けない (circuitikz がオプションの
    // 区切りとして読むため) ので、値と札が紛れることはない。
    const at = token.indexOf('=');
    if (at < 0) {
      if (value !== null) {
        return fail(`${safeToken(written)} は「種類 番地 番地 [値] [l=字] [i=字] [v=字]」で書きます${SPACED_VALUE}`, line);
      }
      if (token.includes(',')) return fail(commaInValue(token), line, token);
      const checked = checkLabelLength(token, '値', line);
      if (checked !== null) return checked;
      value = token;
      continue;
    }

    const tag = token.slice(0, at);
    const label = token.slice(at + 1);
    // 末尾の `<` は「矢を返す」印。ラベル (`l=`) には向きが無いので付けられない。
    const back = tag.endsWith(REVERSED) && tag !== 'l<';
    const key = back ? tag.slice(0, -1) : tag;
    if (!isPartTag(key)) {
      // `=` は safeToken が落とす字なので、鍵だけ通して等号は外で足す。
      return fail(`${safeToken(tag)}= は知りません (${tagList()} が使えます)`, line, token);
    }
    if (tags[key] !== null) return fail(`${key}= を 2 回書いています`, line);
    if (label === '') return fail(`${key}= の字がありません`, line);
    const checked = checkLabelLength(label, `${key}= の字`, line);
    if (checked !== null) return checked;
    tags[key] = label;
    reversed[key] = back;
  }

  // 値・電流・電圧は circuitikz が図の同じ側に出す (実機で確認)。
  // 重ねて描くと字が潰れるので、書けた行のまま黙って壊さずに理由を返す。
  if (tags.v !== null && (value !== null || tags.i !== null)) {
    const other = value !== null ? '値' : 'i= の字';
    return fail(`v= の字と${other}は図の同じ側に出ます (どちらか片方にしてください)`, line);
  }

  return ok({
    kind: 'two-terminal',
    id,
    type,
    from: from.value,
    to: to.value,
    value,
    current: tags.i,
    currentReversed: reversed.i,
    voltage: tags.v,
    voltageReversed: reversed.v,
    label: tags.l,
    line,
    // **書かれた綴りをそのまま持つ。** `points:` の名前で書いた番地や種類の
    // 別名が、書き戻すときに化けないようにするため (52 の docs/54 の段 1)。
    spelling: [fromToken, toToken],
    written,
  });
}

/** 値の語が 2 つあるときに添える。 */
const SPACED_VALUE = '。空白のある値は "100k 1%" のように引用符で囲みます';

/**
 * 値の欄の `,`。**値に `,` は書かない** (`1,000` は `1k`)。`,` を含む語は番地の形なので、
 * 番地が 1 つ多い (書き忘れた部品の種類の番地がずれた) ときもここで止まる。
 */
const commaInValue = (token: string): string =>
  `値 ${safeToken(token)} に , は書けません (, は番地の字です。1,000 は 1k と書きます)`;

/** 図に出る字の長さは値と同じ上限で見る (組み方が同じなので、はみ出し方も同じ)。 */
function checkLabelLength(text: string, subject: string, line: number): Result<PartSpec> | null {
  return [...text].length > LIMITS.valueLength
    ? fail(`${subject}が長すぎます (${LIMITS.valueLength} 文字まで)`, line)
    : null;
}

function readOneTerminal(head: PartHead, rest: string[]): Result<PartSpec> {
  const { id, type, written, line, points } = head;
  const [atToken, ...words] = rest;
  // 電源レールだけ、番地のあとに電圧を 1 つ書ける (`VCC: vcc d3 5V`)。図に `+5V` と出す。
  const rail = type === 'vcc' || type === 'vee' ? type : null;
  // 向きの語は、電圧の前に書いてあってもよい。
  const afterAt = rail === null ? words : [...words].sort((a, b) => Number(isTurnWord(a)) - Number(isTurnWord(b)));
  // 電圧を書けることを言わないと、書き手は電圧を消して通してしまう (図から電圧が消える)。
  const shape = rail === null
    ? `${safeToken(written)} は「種類 番地」で書きます`
    : `${safeToken(written)} は「種類 番地 [電圧] [向き]」で書きます (例: \`${rail} ${safeToken(atToken ?? '1,1')} 5V\`)`;

  if (atToken === undefined) return fail(shape, line);

  const signed = rail === null ? null : signedVoltsMessage(rail, written, atToken, afterAt[0]);
  if (signed !== null) return fail(signed, line);
  const volts = rail === null ? null : readRailVolts(afterAt[0]);
  if (volts !== null && !volts.ok) return fail(volts.message(written), line);
  const afterVolts = volts === null ? afterAt : afterAt.slice(1);

  // 端子だけ、番地のあとに向きを 1 つ書ける (`CLK: port d3 in`)。図では線に矢を描く。
  const directions = afterVolts.filter(isPortDirection);
  if (directions.length > 0 && type !== 'port') {
    return fail(`${safeToken(written)} には向き (in / out / inout) を書けません。書けるのは port だけです`, line);
  }
  if (directions.length > 1) return fail(`port の向きは 1 つだけ書けます (${directions.join(' ')})`, line);
  if (type === 'port' && afterVolts.some((token) => !isPortDirection(token))) {
    return fail(`port は「種類 番地 [in / out / inout]」で書きます`, line);
  }
  const extra = afterVolts.filter((token) => !isPortDirection(token));

  // 番地のあとに書けるのは向きの語だけ (書けるのは `ground`。種類ごとの
  // 可否は表引きで見るので、ここでは形だけを見る)。± は多端子の鍵なので通さない。
  let turned: Turned = NO_TURNED;
  for (const token of extra) {
    const next = withTurn(turned, token);
    if (next === 'twice') return fail(turnTwice(written), line);
    if (next === null || next.orientation !== null) return fail(shape, line);
    turned = next;
  }

  const at = readAddress(atToken, line, points);
  if (!at.ok) return at;

  return ok({
    kind: 'one-terminal', id, type, at: at.value, turn: turned.turn, line,
    ...(volts === null ? {} : { supply: `${type === 'vee' ? '-' : '+'}${volts.value}V` }),
    ...(directions[0] === undefined ? {} : { direction: directions[0] }),
    // 書かれた綴りをそのまま持つ (番地の名前・種類の別名のため)。
    spelling: [atToken], written,
  });
}

/** 端子の向きの語。別名 (`input` `io` など) は通さない — 綴りが増えると読む側が迷う。 */
const PORT_DIRECTIONS: readonly PortDirection[] = ['in', 'out', 'inout'];
const isPortDirection = (token: string): token is PortDirection => (PORT_DIRECTIONS as readonly string[]).includes(token);
