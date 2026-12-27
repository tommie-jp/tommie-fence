import { readLedStates, readOnboardChoice, readRating, readPinUses } from 'fence-kit';
import type { LedWritten } from 'fence-kit';
import type { PartRatings } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { LIMITS, isReferenceable } from '../limits.ts';
import { isAddressSpelling, parseAddress } from '../model/address.ts';
import { OFF_BOARD_REACH } from '../model/board.ts';
import { footprintOf } from '../parts/footprint.ts';
import { MIRROR_REFUSAL, MIRROR_WORD, NO_TURN, isTurned, orientOf, refusesMirror, rotationOf } from '../parts/orient.ts';
import type { Turn } from '../parts/orient.ts';
import { SOCKET_LOOK, isNestedType, placeableNames, splitPartType } from '../parts/types.ts';
import { boardSpellingFor, lookupConnector, partValueProblem, schematicAddressOnBoard, readPlateColor } from 'fence-kit';
import type { FenceError, PartSpec, Spelling } from '../types.ts';

export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: FenceError };

const fail = (message: string, token?: string): Parsed<never> =>
  ({ ok: false, error: fenceError(message, null, token) });

/**
 * 1 行から読み取れるところまで。**行番号は持たない** — それを知っているのは
 * YAML の節点を見ている呼ぶ側なので、あちらが足す。
 */
export type WrittenPart = Omit<PartSpec, 'line'>;

/**
 * `led=0,4 blink=2,3` — 点いている・点滅するオンボードの LED の番号。`rgb=red` — RGB LED の色
 * (breadboard と同じ。fence-kit の `readLedStates`)。
 */
const LED_TAG = /^(led|blink|rgb)=(.*)$/;
const LED_TAGS = ['led', 'blink', 'rgb'] as const;

/** 番地らしさを見る基板の大きさ (穴の数)。 */
export type BoardExtent = Spelling & { readonly cols: number };

/** 基板が決まっていないとき。**どんな基板にも載りうる**かで見る (上限の基板)。 */
const ANY_BOARD: BoardExtent = { cols: LIMITS.cols, rows: LIMITS.rows, silk: 'fence' };

/**
 * **この基板に**載りうる番地か (基板の外は `OFF_BOARD_REACH` まで)。載らないものは
 * 型番や値とみなす。上限の 120 列で見ていたころは、25 列の基板の `C102` (容量の
 * コードのつもり) を c 行 102 列と読んで「余分な番地」と断っていた。
 */
function plausibleHole(token: string, board: BoardExtent): boolean {
  const address = parseAddress(token, board);
  // **下限も見る。** 下から数える振り方 (`alpha-rows` `alpha-cols`) では、大きな番号や英字
  // (`C102`) が行の負のほうへ落ちるので、上限だけだと型番や値が穴に化ける。
  return address !== null
    && address.col <= board.cols + OFF_BOARD_REACH && address.row <= board.rows + OFF_BOARD_REACH
    && address.col >= 1 - OFF_BOARD_REACH && address.row >= 1 - OFF_BOARD_REACH;
}

/**
 * 書かれた穴。**頭から続く番地だけ**を取る — 省いてよいピンのある形 (端面実装・USB) では
 * ピンのあとに値が来ることがあり、値の先にある番地まで穴として拾うと、
 * 間の値が黙って消える。
 */
function leadingHoles(tokens: readonly string[], wanted: number, most: number, board: BoardExtent): string[] {
  const holes: string[] = [];
  for (const token of tokens.slice(0, most)) {
    if (holes.length >= wanted && !plausibleHole(token, board)) break;
    holes.push(token);
  }
  return holes;
}

/** 知らない種類に添える案内。回路図の種類なら基板の図での書き方、そうでなければ書ける種類の全部。 */
export const unknownTypeHint = (written: string): string =>
  boardSpellingFor(written) ?? `使えるのは ${unknownList()}`;

/** 大きさ違いの `dip8` `sip3` は並べず、`dipN` `sipN` にまとめる。 */
const unknownList = (): string =>
  [...placeableNames().filter((name) => !/^(?:dip|sip)\d+$/.test(name)), 'dipN', 'sipN'].join(' / ');

/** 数を選べる形の穴の数 (`2〜6`)。決まった数なら 1 つ。 */
const holeCount = (footprint: { readonly holes: number; readonly minHoles?: number }): string =>
  (footprint.minHoles === undefined ? `${footprint.holes}` : `${footprint.minHoles}〜${footprint.holes}`);

/**
 * `resistor b3 b7 10k` のような 1 行を読む。行番号は呼ぶ側が持っているので、
 * ここでは付けない (`fenceError` の行は null で返す)。
 *
 * **書かれた綴りを落とさない** (`written`)。略記を畳んだ綴りは行のどこにも
 * 無いので、それで報告の位置を探すと印が消えるか、別の語を指す。
 */
export function parsePartLine(id: string, line: string, board: BoardExtent = ANY_BOARD): Parsed<WrittenPart> {
  if (!isReferenceable(id)) {
    return fail(`部品の名前に使えません: ${safeToken(id)} (英数字と _ - で ${LIMITS.idLength} 字まで)`, id);
  }

  const tokens = line.trim().split(/\s+/).filter((token) => token !== '');
  // `@` は、bread の古い置き方 (`dip8 @ e5`)。種類のすぐ後ろにあれば読み飛ばす。
  const [written, ...words] = tokens;
  const rest = words[0] === '@' ? words.slice(1) : words;
  if (written === undefined) return fail(`${safeToken(id)} に部品の種類が書かれていません`);

  const { type, variant, problem } = splitPartType(written);
  if (problem !== null) return fail(problem, written);

  // 姿でピンの数が変わる (端面実装の `sma` は 3 本)。
  const footprint = footprintOf(type, variant);
  if (footprint === null) {
    // **知らないふりをしない。** 名前は知っているが置けないものと、
    // 書き方が違うだけのものと、綴りを疑うべきものとでは、次にやることが違う。
    if (isNestedType(type)) {
      // 書き方が違うだけなので、**そのまま書き写せる形**を見せる。
      return fail(`${safeToken(written)} は入れ子で書きます (type: device / at: top / pins: + -)`, written);
    }
    return fail(
      `知らない部品の種類です: ${safeToken(written)} (${unknownTypeHint(written)})`,
      written,
    );
  }

  // **番地に見える語だけを穴として取る。** 省いてよいピンのある形 (端面実装・USB) では、
  // 最少の数より先は値のこともある。
  const wanted = footprint.minHoles ?? footprint.holes;
  const holes = leadingHoles(rest, wanted, footprint.holes, board);
  if (holes.length < wanted) {
    // **書く穴の数は形が決める。** DIP と SIP はアンカー 1 つだけ
    // (ピンの位置はパッケージが決めていて、書く人が選べない)。
    // 端面実装は中心導体と凹の先端 — 先端は片方だけでよい (もう片方は反対側に決まる)。
    if (footprint.kind === 'edge') {
      return fail(
        `${safeToken(written)} は中心導体と凹の先端の穴を書きます (例: ${written} e1 f0。先端は片方だけでよい)`,
        written,
      );
    }
    // USB は穴の順がピンの名前の順。**順を言わないと、どの穴が VBUS か決められない。**
    const connector = lookupConnector(type);
    if (connector !== null) {
      return fail(
        `${safeToken(written)} は穴を ${holeCount(footprint)} つ、${connector.pins.join(' ')} の順に書きます`
        + ` (例: ${written} ${['b3', 'b4', 'b5', 'b6', 'b7', 'b8'].slice(0, connector.minPins).join(' ')})`,
        written,
      );
    }
    const example = footprint.holes === 1 ? `${type} b3` : `${type} ${['b3', 'b5', 'b7'].slice(0, footprint.holes).join(' ')}`;
    return fail(
      `${safeToken(written)} は穴を ${footprint.holes} つ書きます (例: ${example})`,
      written,
    );
  }
  for (const hole of holes) {
    if (!isAddressSpelling(hole)) {
      const other = schematicAddressOnBoard(hole, 'b3');
      if (other !== null) return fail(other, hole);
      return fail(`穴の番地として読めません: ${safeToken(hole)} (行の名前 + 列の番号、例: b3)`, hole);
    }
  }

  // 残りは向きの語と値。**向きは決まった語なので見分けられる。**
  const after = rest.slice(holes.length);
  let turn: Turn = NO_TURN;
  const tail: string[] = [];
  // 定格・想定値 (`i=3mA` `vf=2.0V` `v=16V`)。図には出さず、部品表の値の欄に添える (breadboard と同じ。fence-kit の readRating)。
  let ratings: PartRatings = {};
  // マイコンボードの使う機能 (`use=GP27:ADC1`)。ピンの名前の欄に機能の名前を出す (breadboard と同じ。fence-kit の readPinUses)。
  let usesOf: { uses?: Readonly<Record<string, string>>; usesWritten?: string } = {};
  // 描くオンボードの部品 (`onboard=S1,TF`)。書かなければ表の物を全部 (breadboard と同じ。fence-kit の readOnboardChoice)。
  let onboardOf: { onboard?: readonly string[]; onboardWritten?: string } = {};
  // オンボードの LED の状態 (`led=0,4 blink=2,3`)。`onboard=` と順を問わないので、読むのは全部の語を見てから。
  let ledsWritten: LedWritten = {};
  for (const token of after) {
    const led = LED_TAG.exec(token);
    if (led) {
      const tag = LED_TAGS.find((name) => name === led[1]) ?? 'led';
      if (ledsWritten[tag] !== undefined) return fail(`${safeToken(written)}: ${tag}= が 2 回書かれています`, token);
      ledsWritten = { ...ledsWritten, [tag]: led[2] ?? '' };
      continue;
    }
    const onboard = /^onboard=(.*)$/.exec(token);
    if (onboard) {
      if (onboardOf.onboard !== undefined) return fail(`${safeToken(written)}: onboard= が 2 回書かれています`, token);
      const read = readOnboardChoice(type, onboard[1] ?? '');
      if (!read.ok) return fail(`${safeToken(written)}: ${read.message}`, read.token);
      onboardOf = { onboard: read.names, onboardWritten: onboard[1] ?? '' };
      continue;
    }
    const use = /^use=(.*)$/.exec(token);
    if (use) {
      if (usesOf.uses !== undefined) return fail(`${safeToken(written)}: use= が 2 回書かれています`, token);
      const read = readPinUses(type, use[1] ?? '');
      if (!read.ok) return fail(`${safeToken(written)}: ${read.message}`, read.token);
      usesOf = { uses: read.uses, usesWritten: use[1] ?? '' };
      continue;
    }
    const rating = readRating(token, type, ratings);
    if (rating !== null) {
      if (!rating.ok) return fail(`${safeToken(written)}: ${rating.message}`, token);
      ratings = { ...ratings, [rating.tag]: rating.value };
      continue;
    }
    const rotate = rotationOf(token);
    if (rotate !== null) {
      // **同じ種類を 2 回書いたら断る。** 後勝ちで黙ると、どちらのつもりか
      // 決められないまま図が出る。
      if (turn.rotate !== 0) return fail(`${safeToken(written)} に回転が 2 つ書かれています`, token);
      turn = { ...turn, rotate };
      continue;
    }
    if (token === MIRROR_WORD) {
      if (turn.mirror) return fail(`${safeToken(written)} に ${MIRROR_WORD} が 2 回書かれています`, token);
      turn = { ...turn, mirror: true };
      continue;
    }
    tail.push(token);
  }

  let ledsOf: Pick<PartSpec, 'leds' | 'ledsWritten'> = {};
  const firstLedTag = LED_TAGS.find((name) => ledsWritten[name] !== undefined);
  if (firstLedTag !== undefined) {
    const read = readLedStates(type, ledsWritten, onboardOf.onboard ?? null);
    if (!read.ok) return fail(`${safeToken(written)}: ${read.message}`, read.token || `${firstLedTag}=`);
    ledsOf = { leds: read.leds, ledsWritten };
  }

  // **書けない形に向きを書いたら断る。** ピンを並べて書く部品の向きは穴の順
  // そのものなので、語と食い違うと、どちらが本当か決められなくなる。
  if (isTurned(turn) && orientOf(type) === 'none') {
    return fail(
      `${safeToken(written)} に向きは書けません (ピンを並べて書く部品の向きは穴の順そのものです)`,
      written,
    );
  }
  // **ボードは r180 だけ。** 寝かせた胴 (r90 / r270) ではピンの名前が隣のピンに重なって読めない。
  if (footprintOf(type, null)?.kind === 'board' && (turn.rotate === 90 || turn.rotate === 270)) {
    return fail(`${safeToken(written)} に r90・r270 は書けません (ボードの向きは r180 だけ。寝かせるとピンの名前が重なって読めません)`, written);
  }
  if (turn.mirror && refusesMirror(type)) {
    return fail(`${safeToken(written)} に ${MIRROR_WORD} は書けません (${MIRROR_REFUSAL})`, MIRROR_WORD);
  }
  // **番地に見えるものを黙って値にしない。** ピンを 1 本多く書いたつもりの人が、
  // 「値 b9」の図を見て気づけないまま終わる。
  //
  // ただし**この基板に載らない番地はピンの書き間違いではない**。型番や値は番地と
  // そっくりの綴りをしていて (`NE555` は ne 行 555 列、`C1815` は c 行 1815 列、
  // `C102` は c 行 102 列)、番地として弾くと正しい図が毎回叱られる。
  const stray = tail.find((token) => plausibleHole(token, board));
  if (stray !== undefined) {
    const count = footprint.minHoles === undefined ? `${footprint.holes} つです` : `${footprint.holes} つまでです`;
    return fail(`${safeToken(written)} が書く穴は ${count}。余分な番地: ${safeToken(stray)}`, stray);
  }
  // **末尾の色は部品の基板の色** (`J1: sip8 f16 r90 105404 blue`)。基板のある部品にだけ書ける。
  // 読み方 (断る場合と値に残す場合) は breadboard と同じ (`fence-kit` の readPlateColor)。
  const { rest: values, color, refusal } = readPlateColor(safeToken(id), type, variant, tail);
  if (refusal !== null) return fail(refusal, color ?? undefined);
  const value = values.join(' ');
  // **読めない値を既定で埋めない** (直下の CLAUDE.md の文法の方針 1)。
  const refused = partValueProblem(type, value);
  if (refused !== null) return fail(refused, values[0]);
  // IC ソケットは中身の IC と同じ部品として読む (姿は外し、`socket` に移す)。
  const socket = variant === SOCKET_LOOK;
  return {
    ok: true,
    value: {
      id, type, variant: socket ? null : variant, written, holes, value: value === '' ? null : value, turn, color,
      ...(socket ? { socket: true } : {}),
      ...(Object.keys(ratings).length === 0 ? {} : { ratings }),
      ...usesOf,
      ...onboardOf,
      ...ledsOf,
    },
  };
}

