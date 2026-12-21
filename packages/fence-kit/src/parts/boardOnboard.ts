import type { Lang } from '../lang.ts';
import { element } from '../markup.ts';
import { num, svgText } from '../svg.ts';
import { drawBlinkHalf, drawBlinkHalo, drawHalo, LIT, LIT_REACH } from './boardLit.ts';
import type { LedStates } from './boardLit.ts';
import { rgbInk } from './boardRgb.ts';
import type { RgbState } from './boardRgb.ts';
import { lookupBoardPart } from './boards.ts';
import type { BoardOnboard, BoardPart, OnboardKind } from './boards.ts';
import { boardFrame, round2 } from './boardPads.ts';
import { PIN_FONT } from './chips.ts';
import type { ChipInk, ChipPoint } from './chips.ts';

/*
 * ボードに載った部品 (スイッチ・LED・裏の TF の口) の位置と絵 (52 の docs/170)。**線の相手ではなく目印** —
 * 読者が実物のボードの上で「S1 はどれか」を探せるように、形と基板の印字の名前だけを描く。
 * 位置はパッドと同じ物差し (`boardFrame`) で測るので、回しても縦に置いても付いてくる。
 */

/** 置いた部品 1 つ。`cells` は形 1 つずつの真ん中 (LED × 6 なら 6 つ)。 */
export type PlacedOnboard = {
  readonly name: string;
  readonly kind: OnboardKind;
  readonly side: 'front' | 'back';
  readonly centre: ChipPoint;
  readonly cells: readonly ChipPoint[];
  /** 列に沿って HDMI の側 (1 番から離れる向き) への単位ベクトル。 */
  readonly toward: ChipPoint;
  /** 2 列の真ん中から n/2+1 番の列の側への単位ベクトル。 */
  readonly sideward: ChipPoint;
  /** カードの `across` (名前をどちらに書くかを決める)。 */
  readonly across: number;
  readonly run: 'along' | 'across';
  readonly size?: readonly [number, number];
  /** 並びの最初の番号。あれば形の中に刷る。 */
  readonly first?: number;
  /** LED の状態 (`led=0,4 blink=2,3`)。無ければ状態を示さない絵 (明るい樹脂の色)。RGB LED は中の `rgb` (`rgb=red`) だけを見る。 */
  readonly leds?: LedStates;
};

/**
 * 描く部品を選んで置く。`shown` が null (部品の行に `onboard=` が無い) なら表の物を全部、裏の物は描かない。
 * 並びがあれば、その名前の物だけ (表でも裏でも)。並びの順ではなくカードの順で返す。
 * `leds` は LED の状態 (`readLedStates` で読んだ物)。
 */
export function placeOnboard(
  points: readonly ChipPoint[], pinOne: number, definition: BoardPart | null, pitch: number, shown: readonly string[] | null,
  leds: LedStates | null = null,
): readonly PlacedOnboard[] {
  const frame = boardFrame(points, pinOne);
  const parts = definition?.onboard ?? [];
  if (frame === null || parts.length === 0) return [];
  const wanted = shown === null ? null : new Set(shown.map((name) => name.toUpperCase()));
  const toward = { x: -frame.inward.x, y: -frame.inward.y };
  return parts
    .filter((part) => (wanted === null ? part.side === 'front' : wanted.has(part.name.toUpperCase())))
    .map((part) => {
      const centre = frame.at(part.along, part.across, pitch);
      const step = part.run === 'along' ? toward : frame.side;
      const middle = (part.count - 1) / 2;
      const cells = Array.from({ length: part.count }, (_, index) => ({
        x: round2(centre.x + step.x * (index - middle) * part.step * pitch),
        y: round2(centre.y + step.y * (index - middle) * part.step * pitch),
      }));
      return {
        name: part.name, kind: part.kind, side: part.side, centre: { x: round2(centre.x), y: round2(centre.y) }, cells,
        toward, sideward: frame.side, across: part.across, run: part.run, ...(part.size === undefined ? {} : { size: part.size }),
        ...(part.first === undefined ? {} : { first: part.first }),
        ...(leds !== null && (part.kind === 'rgb-led' || (part.kind === 'led' && part.first !== undefined)) ? { leds } : {}),
      };
    });
}

/** LED 1 つの形。凡例の見本も同じ形で描く。 */
export const LED_SHAPE = [0.32, 0.55] as const;
/** RGB LED の形。凡例の見本も同じ形で描く。 */
export const RGB_SHAPE = [0.8, 0.8] as const;
/** 形の大きさ (ピッチ数。列に沿う向き × またぐ向き)。LED は並ぶ向きに細い。 */
const SHAPE: Readonly<Record<Exclude<OnboardKind, 'slot'>, readonly [number, number]>> = {
  button: [1.0, 1.0],
  led: LED_SHAPE,
  'rgb-led': RGB_SHAPE,
};
/** 部品の色。**ボードの地 (暗い) の上で読める明るい色**にする (実物も金物と白い樹脂)。 */
const LOOK = { metal: '#d5d9df', cap: '#f2f3f5', resin: '#efeee6', dot: '#d9d7cc', edge: '#7d858f', hidden: '#aab2bc', digit: '#22262c' } as const;
/** 名前の字の大きさ (ピンの名前に対する比。パッドの名前と同じ)。 */
const NAME_SCALE = 0.85;
/** 数字の高さの半分 (字の大きさに対する比)。形の真ん中に数字の真ん中を合わせる。 */
const DIGIT_HALF = 0.36;
/** 形と名前の間 (px)。 */
const NAME_GAP = 2;
/** 裏の物の破線。 */
const HIDDEN_DASH = '4 3';

/** 列に沿う向き・またぐ向きの大きさ (px) を、画布の幅・高さに直す。 */
function extent(part: PlacedOnboard, along: number, across: number): { readonly width: number; readonly height: number } {
  const alongX = Math.abs(part.toward.x) > 0.5;
  return alongX ? { width: along, height: across } : { width: across, height: along };
}

const rect = (centre: ChipPoint, width: number, height: number, attrs: Readonly<Record<string, string | number>>): string =>
  element('rect', { x: num(centre.x - width / 2), y: num(centre.y - height / 2), width: num(width), height: num(height), ...attrs });

/** `plain` は状態を書いていない図。 */
type LedState = 'lit' | 'blink' | 'off' | 'plain';

/** 並びの中の `index` 番目の LED の状態。 */
function ledState({ first, leds }: PlacedOnboard, index: number): LedState {
  if (first === undefined || leds === undefined || leds.unstated) return 'plain';
  if (leds.lit.includes(first + index)) return 'lit';
  return leds.blink.includes(first + index) ? 'blink' : 'off';
}

/** LED 1 つの形 (番号と後光は別に描く)。 */
export function drawLed(centre: ChipPoint, width: number, height: number, state: LedState): string {
  const shape = (attrs: Readonly<Record<string, string | number>>): string => rect(centre, width, height, { rx: 0.8, ...attrs });
  switch (state) {
    case 'lit': return shape({ fill: LIT.lamp, stroke: LIT.rim, 'stroke-width': 1 });
    // 縁は半分の塗りの上に描く (塗りの角を縁で隠す)。
    case 'blink': return shape({ fill: LOOK.resin }) + drawBlinkHalf({ centre, width, height }) + shape({ fill: 'none', stroke: LIT.rim, 'stroke-width': 1 });
    case 'off': return shape({ fill: LIT.off, stroke: LIT.offRim, 'stroke-width': 0.8 });
    case 'plain': return shape({ fill: LOOK.resin, stroke: LOOK.edge, 'stroke-width': 0.6 });
  }
}

/** RGB LED の丸 (レンズ) の半径と、スイッチの丸の半径 (ピッチ)。 */
const LENS = 0.22;
const CAP = 0.32;

/** RGB LED の状態 (`rgb=`)。書いていなければ undefined (状態を示さない絵)。 */
const rgbOf = (part: PlacedOnboard): RgbState | undefined => (part.kind === 'rgb-led' ? part.leds?.rgb : undefined);

/** 点いている RGB LED か。 */
const isRgbLit = (part: PlacedOnboard): boolean => typeof rgbOf(part)?.colour === 'string';

/**
 * RGB LED 1 つ (四角い胴と丸いレンズ)。凡例の見本も同じ形で描く。`state` が undefined なら状態を示さない絵。
 * 点灯は胴をその色で塗り、レンズを白に寄せる (真ん中がいちばん明るい)。消灯は `led=` の消灯と同じ暗い塗り。
 */
export function drawRgbLed(centre: ChipPoint, width: number, height: number, pitch: number, state: RgbState | undefined): string {
  const lens = (attrs: Readonly<Record<string, string | number>>): string =>
    element('circle', { cx: num(centre.x), cy: num(centre.y), r: num(LENS * pitch), ...attrs });
  if (state === undefined) {
    return rect(centre, width, height, { rx: 1.5, fill: LOOK.resin, stroke: LOOK.edge, 'stroke-width': 0.6 })
      + lens({ fill: LOOK.dot, stroke: LOOK.edge, 'stroke-width': 0.6 });
  }
  if (state.colour === null) {
    return rect(centre, width, height, { rx: 1.5, fill: LIT.off, stroke: LIT.offRim, 'stroke-width': 0.8 })
      + lens({ fill: 'none', stroke: LIT.offRim, 'stroke-width': 0.6 });
  }
  const ink = rgbInk(state.colour);
  return rect(centre, width, height, { rx: 1.5, fill: ink.lamp, stroke: ink.rim, 'stroke-width': 1 }) + lens({ fill: ink.rim });
}

/** 後光を出す向きを決める「並ぶ向き」。筋はこれと直角に出る。 */
function runOf(part: PlacedOnboard): ChipPoint {
  // RGB LED の筋は列に沿って出す — またぐ向きには隣のスイッチとピンの名前がある (20K の UPDATE と 25・26 番)。
  if (part.kind === 'rgb-led') return part.sideward;
  return part.run === 'along' ? part.toward : part.sideward;
}

function drawShape(part: PlacedOnboard, pitch: number): string {
  if (part.kind === 'slot') {
    const [along, across] = cellSize(part);
    const { width, height } = extent(part, along * pitch, across * pitch);
    return rect(part.centre, width, height, {
      rx: 2, fill: 'none', stroke: LOOK.hidden, 'stroke-width': 1, 'stroke-dasharray': HIDDEN_DASH,
    });
  }
  // LED は並ぶ向きに細く描く。
  const [along, across] = cellSize(part);
  const { width, height } = extent(part, along * pitch, across * pitch);
  // 後光は並びの全部の形より下 (隣の消えた LED に光をかぶせない)。
  const run = runOf(part);
  const rgb = rgbOf(part);
  const halos = part.cells.map((centre, index) => {
    if (typeof rgb?.colour === 'string') return drawHalo({ centre, width, height, run, pitch }, rgbInk(rgb.colour).ray);
    const state = ledState(part, index);
    if (state !== 'lit' && state !== 'blink') return '';
    return (state === 'lit' ? drawHalo : drawBlinkHalo)({ centre, width, height, run, pitch });
  }).join('');
  return halos + part.cells.map((cell, index) => {
    if (part.kind === 'led') return drawLed(cell, width, height, ledState(part, index));
    if (part.kind === 'rgb-led') return drawRgbLed(cell, width, height, pitch, rgb);
    const body = rect(cell, width, height, { rx: 1.5, fill: LOOK.metal, stroke: LOOK.edge, 'stroke-width': 0.6 });
    return body + element('circle', {
      cx: num(cell.x), cy: num(cell.y), r: num(CAP * pitch), fill: LOOK.cap, stroke: LOOK.edge, 'stroke-width': 0.6,
    });
  }).join('');
}

/** 形 1 つの大きさ (ピッチ数。列に沿う向き, またぐ向き)。2 列をまたいで並ぶ LED (9K) は向きを入れ替える。 */
function cellSize(part: PlacedOnboard): readonly [number, number] {
  if (part.kind === 'slot') return part.size ?? [1, 1];
  const [along, across] = SHAPE[part.kind];
  return part.kind === 'led' && part.run === 'across' ? [across, along] : [along, across];
}

/** 並び全体の大きさの半分 (px。列に沿う向き, またぐ向き)。点灯か点滅の LED があれば後光まで入れる (名前を外へ逃がす)。 */
function halfSpan(part: PlacedOnboard, pitch: number): readonly [number, number] {
  const [along, across] = cellSize(part);
  const [a, b] = part.cells;
  const spread = a === undefined || b === undefined ? 0 : ((part.cells.length - 1) / 2) * Math.hypot(b.x - a.x, b.y - a.y);
  const halo = part.cells.some((_, index) => ['lit', 'blink'].includes(ledState(part, index))) ? LIT_REACH : 0;
  // 点いた RGB LED の筋は列に沿って出るので、名前 (形の HDMI の側の隣) をその先へ逃がす。
  if (isRgbLit(part)) return [(along / 2 + LIT_REACH) * pitch, (across / 2) * pitch];
  return part.run === 'along'
    ? [(along / 2) * pitch + spread, (across / 2 + halo) * pitch]
    : [(along / 2 + halo) * pitch, (across / 2) * pitch + spread];
}

/**
 * LED の番号 (`first:` のある並びだけ)。**形の中に 1 字ずつ**刷るので場所を取らず、縦に置いたボードでも描く。
 * 形が明るいので字は濃くし、縁取りは付けない。暗い消灯の形だけ字を明るくする。
 */
function drawNumbers(part: PlacedOnboard, size: number): string {
  const { first } = part;
  if (first === undefined) return '';
  return part.cells
    .map((cell, index) => svgText(cell.x, cell.y + size * DIGIT_HALF, String(first + index), {
      'font-size': num(size), fill: ledState(part, index) === 'off' ? LIT.offDigit : LOOK.digit,
    }))
    .join('');
}

/** 裏の口の名前の終わりと、HDMI の側の破線との間 (ピッチ)。 */
const SLOT_INSET = 0.25;

/** 裏の物の名前に添える語。図の固定の字なので図の言語 (`lang:`) に従う。 */
const BACK_WORD: Readonly<Record<Lang, string>> = { ja: '裏', en: 'back' };

/**
 * 名前。**横に置いたボードだけ** (縦に置いた perfboard はパッドと同じく形だけ)。置き方は 3 つ:
 *
 * - 裏の口: 口の中の、HDMI の側の破線の内側に字の終わりを揃えて `TF (裏)` (英語の図は `TF (back)`)
 * - スイッチと RGB LED: 形の HDMI の側の隣に横書き。USB-C の両脇の S1・S2 の名前を真ん中に寄せると、
 *   2 つがくっついてどちらの名前か読めなかった
 * - 2 列の真ん中をまたぐ並び (9K の LED): 並びの HDMI の側に縦書き (ピンの名前と同じ向き)
 * - 列に沿う並び (20K の LED): 並びの、2 列の真ん中の側に横書き (ピンの名前の縦書きのある外側へ出さない)
 */
function drawName(part: PlacedOnboard, pitch: number, size: number, ink: ChipInk, lang: Lang): string {
  const style = { 'font-size': num(size), fill: part.side === 'back' ? LOOK.hidden : ink.chipText, halo: ink.body, haloWidth: ink.haloWidth };
  if (part.kind === 'slot') {
    const [along] = part.size ?? [1, 1];
    // 字の終わりを HDMI の側の破線の少し内側に揃える。真ん中で揃えると、長い英語 (`TF (back)`) が破線にかかった。
    const reach = (along / 2 - SLOT_INSET) * pitch;
    const at = { x: part.centre.x + part.toward.x * reach, y: part.centre.y + part.toward.y * reach };
    const anchor = part.toward.x < 0 ? 'start' : 'end';
    return svgText(at.x, at.y + size * 0.35, `${part.name} (${BACK_WORD[lang]})`, { ...style, anchor });
  }
  const [halfAlong, reach] = halfSpan(part, pitch);
  if (part.kind !== 'led') {
    const ahead = part.toward.x > 0;
    const x = part.centre.x + part.toward.x * (halfAlong + NAME_GAP);
    return svgText(x, part.centre.y + size * 0.35, part.name, { ...style, anchor: ahead ? 'start' : 'end' });
  }
  if (Math.abs(part.across) * pitch < reach) {
    const x = part.centre.x + part.toward.x * (halfAlong + NAME_GAP + size * 0.5);
    const label = svgText(0, size * 0.35, part.name, style);
    return element('g', { transform: `translate(${num(x)} ${num(part.centre.y)}) rotate(-90)` }, label);
  }
  // 真ん中の側。across が負なら n/2+1 番の列の側 (sideward) へ、正なら逆へ。
  const inwardSign = part.across < 0 ? 1 : -1;
  const dirY = part.sideward.y * inwardSign;
  const edge = part.centre.y + dirY * reach;
  const y = dirY < 0 ? edge - NAME_GAP - size * 0.2 : edge + NAME_GAP + size * 0.8;
  return svgText(part.centre.x, y, part.name, style);
}

/** 字の幅の見積もり (字の大きさに対する比。英数字)。切り抜きの範囲を決めるだけなので粗くてよい。 */
const NAME_WIDTH = 0.62;

/**
 * 置いた部品 1 つが図の中で占める矩形 (形・後光・名前まで)。図の一部を切り抜くとき (`view:`) に、囲む範囲を決める。
 * 名前の置き場は種類ごとに違うので、形の周りに名前の長さの分だけ広げる (LED は上下左右、ほかは HDMI の側)。
 */
export function onboardBounds(part: PlacedOnboard, pitch: number, scale: number): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const size = scale * PIN_FONT * NAME_SCALE;
  const [halfAlong, halfAcross] = halfSpan(part, pitch);
  const { width, height } = extent(part, 2 * halfAlong, 2 * halfAcross);
  const name = part.name.length * size * NAME_WIDTH + NAME_GAP;
  const line = size * 1.2 + NAME_GAP;
  const box = { left: part.centre.x - width / 2, right: part.centre.x + width / 2, top: part.centre.y - height / 2, bottom: part.centre.y + height / 2 };
  const grown = part.kind === 'led'
    ? { left: box.left - line, right: box.right + line, top: box.top - line, bottom: box.bottom + line }
    : {
      left: box.left - Math.max(0, -part.toward.x) * name, right: box.right + Math.max(0, part.toward.x) * name,
      top: box.top - Math.max(0, -part.toward.y) * name, bottom: box.bottom + Math.max(0, part.toward.y) * name,
    };
  return { x: grown.left, y: grown.top, width: grown.right - grown.left, height: grown.bottom - grown.top };
}

/**
 * 置いた部品の絵。裏の物 (`back`) はボードの地のすぐ上 (USB の口やチップより下) に、表の物 (`front`) は
 * チップより上・ピンの名前より下に、呼ぶ側が重ねる。`withNames` が false なら形と LED の番号だけ。`lang` は裏の物に添える語の言語。
 */
export function drawOnboard(
  placed: readonly PlacedOnboard[], pitch: number, scale: number, ink: ChipInk, withNames: boolean, lang: Lang = 'ja',
): { readonly back: string; readonly front: string } {
  const size = scale * PIN_FONT * NAME_SCALE;
  const draw = (part: PlacedOnboard): string => drawShape(part, pitch) + drawNumbers(part, size) + (withNames ? drawName(part, pitch, size, ink, lang) : '');
  return {
    back: placed.filter((part) => part.side === 'back').map(draw).join(''),
    front: placed.filter((part) => part.side === 'front').map(draw).join(''),
  };
}

export type OnboardChoice =
  | { readonly ok: true; readonly names: readonly string[] }
  | { readonly ok: false; readonly message: string; readonly token: string };

/**
 * 部品の行の `onboard=S1,TF` を読む。名前は大文字小文字を問わず、カードの綴りに直して返す。`none` は何も描かない。
 * 知らない名前は、書ける名前を並べて断る (`SD` と `microSD` を書き違えやすい)。
 */
export function readOnboardChoice(type: string, written: string): OnboardChoice {
  const parts: readonly BoardOnboard[] = lookupBoardPart(type)?.onboard ?? [];
  if (parts.length === 0) {
    return { ok: false, message: `${type} にはオンボードの部品がありません (onboard= を書けるのは、部品カードに onboard: のあるボードです)`, token: written };
  }
  const choices = `${parts.map((part) => part.name).join(' ')} none`;
  const items = written.split(',').map((item) => item.trim()).filter(Boolean);
  if (items.length === 0) return { ok: false, message: `onboard= の後に描く物の名前を , で並べます (${choices})`, token: written };
  if (items.some((item) => item.toUpperCase() === 'NONE')) {
    return items.length === 1
      ? { ok: true, names: [] }
      : { ok: false, message: 'onboard=none はほかの名前と並べられません (何も描かないときだけ none と書きます)', token: written };
  }
  const names: string[] = [];
  for (const item of items) {
    const part = parts.find((one) => one.name.toUpperCase() === item.toUpperCase());
    if (part === undefined) return { ok: false, message: `${type} に ${item} はありません (書けるのは ${choices})`, token: item };
    if (names.includes(part.name)) return { ok: false, message: `onboard= に ${part.name} が 2 回書かれています`, token: item };
    names.push(part.name);
  }
  return { ok: true, names };
}

/**
 * ヘッダのピンのうち、オンボードの部品にもつながっている物 (ピンの名前 → 部品の名前)。ブレッドボードでそのピンを
 * 使うと、ボードの部品も一緒に動く (LED が光る、TF の線とぶつかる)。`check` のお知らせに使う。**描く・描かないに依らない。**
 */
/**
 * ヘッダのピンごとに、オンボードの部品の注 (`note:`) を並べる。注の無いピンは入らない。
 */
export function onboardPinNotes(definition: BoardPart | null): ReadonlyMap<string, readonly string[]> {
  const header = new Set(definition?.pins ?? []);
  const notes = new Map<string, string[]>();
  for (const part of definition?.onboard ?? []) {
    if (part.note === undefined) continue;
    for (const pin of part.pins) {
      if (header.has(pin)) notes.set(pin, [...(notes.get(pin) ?? []), part.note]);
    }
  }
  return notes;
}

export function onboardPins(definition: BoardPart | null): ReadonlyMap<string, readonly string[]> {
  const header = new Set(definition?.pins ?? []);
  const shared = new Map<string, string[]>();
  for (const part of definition?.onboard ?? []) {
    for (const pin of part.pins) {
      if (!header.has(pin)) continue;
      shared.set(pin, [...(shared.get(pin) ?? []), part.name]);
    }
  }
  return shared;
}
