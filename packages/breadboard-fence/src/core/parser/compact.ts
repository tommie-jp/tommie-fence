import type { PartRatings } from 'fence-kit';
import { bentWireOnBoard, partValueProblem, schematicAddressOnBoard, readLedStates, readOnboardChoice, readPlateColor, readRating, readPinUses } from 'fence-kit';
import { fail, ok, safeToken } from '../errors.ts';
import { LIMITS, clampText } from '../limits.ts';
import { parseAddress } from '../model/address.ts';
import { NO_TURN, TURN_WORD, isOrientationWord, isTurned, refusalFor } from '../parts/orient.ts';
import type { Turn } from '../parts/orient.ts';
import { splitPartType } from '../parts/variants.ts';
import { lookupFootprint } from '../placement/footprints.ts';
import type {
  BodyShift, CaptionSide, CaptionSpec, HoleRef, PartSpec, Result, WireHint, WireSpec,
} from '../types.ts';

// `b12(A)` `f11(+)` — ピン名には極性の記号も使う。
// 継いだ基板の枚の頭 (`2:b27(A)`) も含めて読む (52 の docs/159)。
const TAGGED_HOLE = /^((?:[1-9]:)?[+\-\w]+)\(([+\-\w]+)\)$/;

/**
 * `l=OLED` — 図に出るラベルだけを差し替える (マップ形式の `label:` と同じ意味)。
 * **空白は含められない**ので、語をまたぐラベルはマップ形式で書く。
 * 1 行の記法は空白で語を割っており、ここだけ別の割り方をすると読み方が 2 つになる。
 */
const LABEL_TAG = /^l=(.+)$/;

/**
 * `cap=left` `cap=below:0.5,0` — 名札の置き場所。側 (above / below / left / right) と、
 * そこからずらす量 (穴の数。右・下が正)。側を省くと下 (`cap=0.5,0`)。
 * `shift=down` — 2 ピンの胴を半穴ずらす向き。
 */
const CAPTION_TAG = /^cap=(.*)$/;
/** 1 列の部品の種類 (`sip3`)。@ で置く部品のうち、名札を書けるのはこれだけ。 */
const SINGLE_ROW = /^sip\d+$/;
const CAPTION_NUMBER = '(-?\\d+(?:\\.\\d+)?)';
// 側だけ (`above`)、側とずらす量 (`above:1,0`、コロンは要る)、ずらす量だけ (`1,0` = 下)。
const CAPTION_VALUE = new RegExp(`^(?:(above|below|left|right)(?::${CAPTION_NUMBER},${CAPTION_NUMBER})?|${CAPTION_NUMBER},${CAPTION_NUMBER})$`);
const SHIFT_TAG = /^shift=(.*)$/;
/** `use=GP27:ADC1,GP0:UART0_TX` — マイコンボードの使う機能。ピンの名前の欄に機能の名前を出す (fence-kit の `readPinUses`)。 */
const USE_TAG = /^use=(.*)$/;
/** `onboard=S1,TF` — 描くオンボードの部品 (fence-kit の `readOnboardChoice`)。書かなければ表の物を全部。 */
const ONBOARD_TAG = /^onboard=(.*)$/;
/** `led=0,4 blink=2,3` — 点いている・点滅するオンボードの LED の番号 (fence-kit の `readLedStates`)。 */
const LED_TAG = /^led=(.*)$/;
const BLINK_TAG = /^blink=(.*)$/;
/** `rgb=red` — オンボードの RGB LED の色 (色の名前・`#rrggbb`・`off`。同じく `readLedStates`)。 */
const RGB_TAG = /^rgb=(.*)$/;
const SHIFT_WORDS: readonly BodyShift[] = ['up', 'down', 'left', 'right'];
/** ずらせる量の上限 (穴の数)。これより遠いと、どの部品の名札か分からなくなる。 */
const CAPTION_REACH = 10;

/** `cap=` の中身を読む。読めなければ理由を返す。 */
export function parseCaption(written: string): Result<CaptionSpec> {
  const match = CAPTION_VALUE.exec(written);
  if (written === '' || !match) {
    return fail(`cap= は above / below / left / right と、ずらす穴の数 (例: cap=below:0.5,0) で書きます (今は ${safeToken(written)})`, 0);
  }
  const dx = Number(match[2] ?? match[4] ?? 0);
  const dy = Number(match[3] ?? match[5] ?? 0);
  if (Math.abs(dx) > CAPTION_REACH || Math.abs(dy) > CAPTION_REACH) {
    return fail(`cap= でずらせるのは ${CAPTION_REACH} 穴までです (今は ${safeToken(written)})`, 0);
  }
  return ok({ side: (match[1] ?? 'below') as CaptionSide, dx, dy, written });
}

/**
 * その語を穴として読むか。番地の形か、`points:` で名前を付けた点なら穴。
 * それ以外は値の語として集める (この規則があるので、部品の値に `J5` のような
 * 番地の形をした語は使えない)。
 */
const isHoleToken = (token: string, isPoint: (token: string) => boolean): boolean =>
  parseAddress(token) !== null || isPoint(token);

/** `b12(A)` のような極性タグ付きの穴。タグが無ければ 1 から始まる番号をピン名にする。 */
export function parseHoleToken(token: string, index: number): HoleRef {
  const tagged = TAGGED_HOLE.exec(token);
  if (tagged) {
    const tag = tagged[2];
    // **書かれたかどうかを覚える。** 書いていない `(1)` `(2)` を書き戻しで
    // 足さないため (52 の docs/54 の段 1)。
    const addr = tagged[1] ?? token;
    return { addr, tag: tag ?? String(index + 1), tagged: tag !== undefined, written: addr };
  }
  return { addr: token, tag: String(index + 1), tagged: false, written: token };
}

/**
 * アンカーの穴 1 つで置く部品を、`@` を書かずに置いた形か (`U1: dip8 e5 NE555`)。**これが正の書き方**で、
 * `@` は古い綴りとして読む (回路図・ユニバーサル基板と同じ形にそろえた。52 の docs/223 の A6)。
 *
 * 穴を 2 つ以上並べたら当てない — 2 つめをラベルとして飲み込むと、書き間違いに気づけない。
 */
function isBareAnchor(type: string, rest: readonly string[], isPoint: (token: string) => boolean): boolean {
  const [first, second] = rest;
  if (first === undefined || !isHoleToken(first, isPoint)) return false;
  if (second !== undefined && isHoleToken(second, isPoint)) return false;
  const kind = lookupFootprint(type)?.kind;
  return kind === 'dip' || kind === 'sip' || kind === 'switch' || kind === 'named' || kind === 'board';
}

/** 穴の後ろの向きの語を、穴のすぐ後ろへ寄せる (`dip8 e5 NE555 r180` も `dip8 e5 r180 NE555` も同じ)。 */
const turnFirst = ([hole = '', ...rest]: readonly string[]): string[] =>
  [hole, ...rest.filter(isOrientationWord), ...rest.filter((token) => !isOrientationWord(token))];

/**
 * 1 行で書く部品の記法を読む。
 *   R1: resistor a5 a10 10k
 *   D1: led b12(A) b13(K) red
 *   U1: dip8 e5 NJM4556A
 *
 * ボード外の機器 (device) はピン名を並べる必要があるので、1 行では書けない。
 * parseFence 側でマップ形式として読む。
 */
export function parseCompactPart(
  id: string,
  spec: string,
  line: number,
  // `points:` で名前を付けた穴。番地の形をしていない語でも穴として読む。
  isPoint: (token: string) => boolean = () => false,
): Result<PartSpec> {
  const tokens = spec.trim().split(/\s+/).filter(Boolean);
  const [typeToken, ...words] = tokens;
  if (!typeToken) return fail(`部品 ${safeToken(id)} の内容が空です`, line);

  const { type, variant, problem } = splitPartType(typeToken);
  if (problem) return fail(`部品 ${safeToken(id)}: ${problem}`, line);
  const bare = isBareAnchor(type, words, isPoint);
  const rest = bare ? ['@', ...turnFirst(words)] : words;
  const base: PartSpec = {
    ...(bare ? { bareAnchor: true } : {}),
    id, type, written: typeToken, variant, holes: [], turn: NO_TURN,
    value: null, label: null, at: null, pins: null, anchored: false, labelTagged: false, block: false, line,
  };

  // **最初の穴の所に回路図の番地 (`5,1`)。** 値として集めると「抵抗値として読めません」になり、直す所が伝わらない。
  const first = rest[0] === '@' ? rest[1] : rest[0];
  const misread = first === undefined ? null : schematicAddressOnBoard(first, 'a5');
  if (misread !== null) return fail(`部品 ${safeToken(id)}: ${misread}`, line, first);

  if (rest[0] === '@') {
    const target = rest[1];
    if (!target) return fail(`部品 ${safeToken(id)}: @ の後ろに穴番地か top / bottom が要ります`, line);

    // **向きの語は穴のすぐ後ろ。** 残りはラベルなので、ここで剥がさないと
    // `r180` が図に出るラベルとして飲み込まれる。
    const turned = takeTurn(id, type, rest.slice(2), line);
    if (!turned.ok) return turned;
    // **使う機能 (`use=`) はラベルに飲み込まない。** マイコンボードにだけ書ける。
    const useTags = turned.value.rest.filter((token) => USE_TAG.test(token));
    if (useTags.length > 1) return fail(`部品 ${safeToken(id)}: use= が 2 回書かれています`, line, useTags[1]);
    let usesOf: { uses?: Readonly<Record<string, string>>; usesWritten?: string } = {};
    if (useTags[0] !== undefined) {
      const usesWritten = USE_TAG.exec(useTags[0])?.[1] ?? '';
      const read = readPinUses(type, usesWritten);
      if (!read.ok) return fail(`部品 ${safeToken(id)}: ${read.message}`, line, read.token);
      usesOf = { uses: read.uses, usesWritten };
    }
    const onboardTags = turned.value.rest.filter((token) => ONBOARD_TAG.test(token));
    if (onboardTags.length > 1) return fail(`部品 ${safeToken(id)}: onboard= が 2 回書かれています`, line, onboardTags[1]);
    let onboardOf: { onboard?: readonly string[]; onboardWritten?: string } = {};
    if (onboardTags[0] !== undefined) {
      const onboardWritten = ONBOARD_TAG.exec(onboardTags[0])?.[1] ?? '';
      const read = readOnboardChoice(type, onboardWritten);
      if (!read.ok) return fail(`部品 ${safeToken(id)}: ${read.message}`, line, read.token);
      onboardOf = { onboard: read.names, onboardWritten };
    }
    const ledTags = turned.value.rest.filter((token) => LED_TAG.test(token));
    if (ledTags.length > 1) return fail(`部品 ${safeToken(id)}: led= が 2 回書かれています`, line, ledTags[1]);
    const blinkTags = turned.value.rest.filter((token) => BLINK_TAG.test(token));
    if (blinkTags.length > 1) return fail(`部品 ${safeToken(id)}: blink= が 2 回書かれています`, line, blinkTags[1]);
    const rgbTags = turned.value.rest.filter((token) => RGB_TAG.test(token));
    if (rgbTags.length > 1) return fail(`部品 ${safeToken(id)}: rgb= が 2 回書かれています`, line, rgbTags[1]);
    let ledsOf: Pick<PartSpec, 'leds' | 'ledsWritten'> = {};
    if (ledTags[0] !== undefined || blinkTags[0] !== undefined || rgbTags[0] !== undefined) {
      const ledsWritten = {
        led: LED_TAG.exec(ledTags[0] ?? '')?.[1], blink: BLINK_TAG.exec(blinkTags[0] ?? '')?.[1], rgb: RGB_TAG.exec(rgbTags[0] ?? '')?.[1],
      };
      const read = readLedStates(type, ledsWritten, onboardOf.onboard ?? null);
      if (!read.ok) return fail(`部品 ${safeToken(id)}: ${read.message}`, line, read.token || (ledTags[0] ?? blinkTags[0] ?? rgbTags[0]));
      ledsOf = { leds: read.leds, ledsWritten };
    }
    const taken = (token: string): boolean => [USE_TAG, ONBOARD_TAG, LED_TAG, BLINK_TAG, RGB_TAG].some((tag) => tag.test(token));
    const turn = { ...turned, value: { ...turned.value, rest: turned.value.rest.filter((token) => !taken(token)) } };

    // 名札と胴の置き場所は、@ で置く部品 (DIP・ボードなど) には効かない。ラベルに飲み込まない。
    // **1 列の部品 (`sipN`) だけは名札を書ける** — 胴に字を刷らず、名札を胴の外に置くので。
    const takesCaption = SINGLE_ROW.test(type);
    const misplaced = turn.value.rest.find((token) => (!takesCaption && CAPTION_TAG.test(token)) || SHIFT_TAG.test(token));
    if (misplaced !== undefined) {
      return fail(`部品 ${safeToken(id)}: ${safeToken(misplaced.split('=')[0] ?? '')}= はアンカーの穴 1 つで置く部品には書けません`, line, misplaced);
    }
    const captionTags = turn.value.rest.filter((token) => CAPTION_TAG.test(token));
    if (captionTags.length > 1) return fail(`部品 ${safeToken(id)}: cap= が 2 回書かれています`, line, captionTags[1]);
    let caption: CaptionSpec | null = null;
    if (captionTags[0] !== undefined) {
      const read = parseCaption(CAPTION_TAG.exec(captionTags[0])?.[1] ?? '');
      if (!read.ok) return fail(read.error.message, line, captionTags[0]);
      caption = read.value;
    }
    const captionOf = caption === null ? {} : { caption };
    // **末尾の色は部品の基板の色** (`J1: sip8 @ e5 105404 blue`)。読み方は perfboard と同じ (`readPlateColor`)。
    const plate = readPlateColor(safeToken(id), type, variant, turn.value.rest.filter((token) => !CAPTION_TAG.test(token)));
    if (plate.refusal !== null) return fail(`部品 ${safeToken(id)}: ${plate.refusal}`, line, plate.color ?? undefined);
    const colorOf = plate.color === null ? {} : { color: plate.color };
    const joined = plate.rest.join(' ');
    // `@` の後ろの残りはそのままラベルだが、`l=` と書いても同じ意味に読む
    // (1 行の記法の中で、ラベルの書き方が 2 通りに見えないようにする)。
    const tag = LABEL_TAG.exec(joined);
    const written = tag?.[1] ?? joined;
    const label = written ? clampText(written, LIMITS.labelLength) : null;
    const labelTagged = tag !== null;
    if (target === 'top' || target === 'bottom' || target === 'left' || target === 'right') return ok({ ...base, at: target, label, anchored: true, labelTagged, ...captionOf, ...colorOf, ...usesOf, ...onboardOf, ...ledsOf });
    return ok({
      ...base, holes: [{ addr: target, tag: '1', tagged: false, written: target }],
      turn: turn.value.turn, label, anchored: true, labelTagged, ...captionOf, ...colorOf, ...usesOf, ...onboardOf, ...ledsOf,
    });
  }

  const holes: HoleRef[] = [];
  const values: string[] = [];
  let label: string | null = null;
  let turn: Turn = NO_TURN;
  // 穴として読んだ語を、番地の形だったか点の名前だったかと一緒に覚えておく。
  const sources: { token: string; byName: boolean }[] = [];

  let labelTagged = false;
  let caption: CaptionSpec | null = null;
  let shift: BodyShift | null = null;
  // 定格・想定値 (`i=3mA` `vf=2.0V` `v=16V`)。図には出さず、部品表の値の欄に添える (fence-kit の readRating)。
  let ratings: PartRatings = {};

  for (const token of rest) {
    const captionTag = CAPTION_TAG.exec(token);
    if (captionTag) {
      if (caption !== null) return fail(`部品 ${safeToken(id)}: cap= が 2 回書かれています`, line, token);
      const read = parseCaption(captionTag[1] ?? '');
      if (!read.ok) return fail(`部品 ${safeToken(id)}: ${read.error.message}`, line, token);
      caption = read.value;
      continue;
    }
    const shiftTag = SHIFT_TAG.exec(token);
    if (shiftTag) {
      if (shift !== null) return fail(`部品 ${safeToken(id)}: shift= が 2 回書かれています`, line, token);
      const word = shiftTag[1] ?? '';
      if (!SHIFT_WORDS.includes(word as BodyShift)) {
        return fail(`部品 ${safeToken(id)}: shift= は up / down / left / right です (今は ${safeToken(word)})`, line, token);
      }
      shift = word as BodyShift;
      continue;
    }
    const rating = readRating(token, type, ratings);
    if (rating !== null) {
      if (!rating.ok) return fail(`部品 ${safeToken(id)}: ${rating.message}`, line, token);
      ratings = { ...ratings, [rating.tag]: rating.value };
      continue;
    }
    const tagged = LABEL_TAG.exec(token);
    if (tagged) {
      if (label !== null) return fail(`部品 ${safeToken(id)}: l= が 2 回書かれています`, line);
      label = clampText(tagged[1] ?? '', LIMITS.labelLength);
      // 裸で書いても同じ意味に読むので、どちらで書いたかを覚える (書き戻しのため)。
      labelTagged = true;
      continue;
    }
    // **向きの語は値として拾わない。** `@` を書かずに `U1: dip8 e5 r180` とも
    // 書けるので、ここでも読む。書けない部品に書かれていたら断る —
    // 値の語として飲み込むと、書いた人には効かなかったことが伝わらない。
    if (isOrientationWord(token)) {
      const refusal = refusalFor(token, type);
      if (refusal !== null) return fail(`部品 ${safeToken(id)}: ${refusal}`, line);
      if (isTurned(turn)) return fail(`部品 ${safeToken(id)}: ${TURN_WORD} が 2 回書かれています`, line);
      turn = { rotate: 180, mirror: false };
      continue;
    }
    const named = TAGGED_HOLE.exec(token);
    const addr = named?.[1] ?? token;
    if (isHoleToken(addr, isPoint)) {
      sources.push({ token, byName: parseAddress(addr) === null });
      holes.push(parseHoleToken(token, holes.length));
    } else {
      values.push(token);
    }
  }

  // **末尾の色は部品の基板の色** (`U1: usb-c a1 a2 a3 a4 red`)。
  const plate = readPlateColor(safeToken(id), type, variant, values);
  if (plate.refusal !== null) return fail(`部品 ${safeToken(id)}: ${plate.refusal}`, line, plate.color ?? undefined);
  const value = plate.rest.join(' ');
  // **読めない値を既定で埋めない** (直下の CLAUDE.md の文法の方針 1)。
  const refused = partValueProblem(type, value);
  if (refused !== null) return fail(`部品 ${safeToken(id)}: ${refused}`, line, plate.rest[0]);

  return ok({
    ...base,
    holes,
    turn,
    label,
    labelTagged,
    ...(caption === null ? {} : { caption }),
    ...(shift === null ? {} : { shift }),
    ...(Object.keys(ratings).length === 0 ? {} : { ratings }),
    value: value ? clampText(value, LIMITS.labelLength) : null,
    ...(plate.color === null ? {} : { color: plate.color }),
    notes: unusedNotes(value, label, sources),
  });
}

/**
 * 穴の後ろに並んだ向きの語を剥がす。**書けない語は黙って読み飛ばさない** —
 * ラベルに落とすと、書いた人には「効かなかった」ことすら伝わらない。
 *
 * 同じ語を 2 回書いたら断る (後勝ちにすると、消したつもりの語が効き続ける)。
 */
function takeTurn(
  id: string,
  type: string,
  rest: readonly string[],
  line: number,
): Result<{ readonly turn: Turn; readonly rest: readonly string[] }> {
  let turn: Turn = NO_TURN;
  let taken = 0;
  for (const token of rest) {
    if (!isOrientationWord(token)) break;
    const refusal = refusalFor(token, type);
    if (refusal !== null) return fail(`部品 ${safeToken(id)}: ${refusal}`, line);
    if (isTurned(turn)) return fail(`部品 ${safeToken(id)}: ${TURN_WORD} が 2 回書かれています`, line);
    turn = { rotate: 180, mirror: false };
    taken += 1;
  }
  return ok({ turn, rest: rest.slice(taken) });
}

/**
 * 読めはしたが、書いたとおりには図に出ない指定。図は書いたとおりに描いたうえで、
 * 理由だけをお知らせに回す。
 */
function unusedNotes(
  value: string,
  label: string | null,
  sources: readonly { token: string; byName: boolean }[],
): string[] {
  const notes: string[] = [];

  // 図に出るキャプションは値を先に見るので、両方書くとラベルが消える
  // (部品リストの値も図と同じ字である約束なので、ラベルを勝たせるわけにいかない)。
  if (value !== '' && label !== null) {
    notes.push(`値とラベルの両方が書かれています。図に出るのは値 (${safeToken(value)}) です`);
  }

  // 値のつもりで書いた語が点の名前と同じだと、**黙って別の回路の図が出る**。
  // `points: {2N3904: c1}` があると `Q1: transistor a5 a6 2N3904` の 3 本目が
  // c1 に生えて、それ自体は正しく見える別の回路になる。
  //
  // 言うのは**値の位置 (行の最後) にある語が名前で、ほかに番地も書かれている**
  // ときだけ。穴を全部名前で書くのは `points:` の本来の使い方で、
  // そこで鳴らすと正しい入力にお知らせが出続ける。
  const last = sources[sources.length - 1];
  if (value === '' && last?.byName === true && sources.some((source) => !source.byName)) {
    notes.push(`値がありません (${safeToken(last.token)} は points: の名前なので穴として読みました)`);
  }

  return notes;
}

const HINT_GROUP = /\[([^\]]*)\]\s*$/;
const HINT = /^([vh])([+-]?\d+)$/;
// 迂回の距離は盤の外まで伸ばしても意味がない。桁あふれで NaN を作らせないための上限でもある。
const MAX_HINT_DELTA = 2000;

/**
 * `a10 -- b12 red [v-20, h30]` の 1 行を読む。角括弧の中は迂回ヒント。
 *
 * 端点は 3 つ以上つなげて書ける (`+t5 -- a5 -- a10 red`)。1 行が 1 本の信号の道として
 * 読めるようにするためで、**隣り合う端点ごとの区間にパーサの中で開く**。
 * 中間のモデルから先は今までどおり 2 点の配線しか見ないので、
 * ネットリストも経路探索も触らずに済む。行番号は書かれた 1 行のまま。
 */
export function parseWireSpec(text: string, line: number): Result<readonly WireSpec[]> {
  const group = HINT_GROUP.exec(text.trim());
  const hints: WireHint[] = [];
  for (const token of (group?.[1] ?? '').split(/[,\s]+/).filter(Boolean)) {
    const hint = HINT.exec(token);
    if (!hint) return fail(`迂回ヒントは v20 や h-30 の形で書きます: ${safeToken(token)}`, line);
    const delta = Number(hint[2]);
    if (!Number.isFinite(delta) || Math.abs(delta) > MAX_HINT_DELTA) {
      return fail(`迂回の距離は ±${MAX_HINT_DELTA} までです (20 が穴 1 つぶん)`, line);
    }
    hints.push({ axis: hint[1] as 'v' | 'h', delta });
  }

  const head = group ? text.trim().slice(0, group.index) : text;
  const tokens = head.trim().split(/\s+/).filter(Boolean);

  // `端点 -- 端点 [-- 端点 …]` は端点 n 個と `--` が n-1 個で、必ず奇数長になる。
  const chain: string[] = [];
  let index = 0;
  for (; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    if (index % 2 === 0) {
      if (token === '--') break;
      chain.push(token);
    } else if (token !== '--') break;
  }
  const rest = tokens.slice(index);

  if (chain.length < 2 || index % 2 === 0) {
    const bent = bentWireOnBoard(head);
    if (bent !== null) return fail(bent, line);
    return fail('配線は「端点 -- 端点 [-- 端点 …] [色]」の形で書きます', line);
  }
  if (rest.length > 1) return fail('配線の行に余分な語があります (色は 1 語だけ書けます)', line);

  const color = rest[0] ?? null;
  // 迂回ヒントは 1 区間ぶんの道順なので、どの区間のことか決まらない書き方は受け取らない。
  if (hints.length > 0 && chain.length > 2) {
    return fail('迂回ヒントを書く配線は、端点を 2 つだけにします (どの区間の道順か決まらないため)', line);
  }

  const wires = chain.slice(0, -1).map((from, at) => ({
    from,
    to: chain[at + 1] ?? '',
    color,
    hints,
    line,
    // 書かれた綴りをそのまま控える (書き戻すときに名前が番地へ化けないように)。
    spelling: [from, chain[at + 1] ?? ''] as readonly [string, string],
    hintsWritten: group === null ? null : (group[1] ?? ''),
  } satisfies WireSpec));

  return ok(wires);
}
