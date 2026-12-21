import { element } from '../markup.ts';
import { num } from '../svg.ts';
import { lookupBoardPart } from './boards.ts';
import type { BoardOnboard } from './boards.ts';
import { readRgbColour } from './boardRgb.ts';
import type { RgbState } from './boardRgb.ts';
import type { ChipPoint } from './chips.ts';

/*
 * ボードに載った LED の点灯・点滅・消灯 (部品の行の `led=0,4 blink=2,3`)。**色だけに頼らない** — 色の見え方が
 * 違う人にも、白黒の印刷でも分かるように、点灯は実線の筋 (とにじみ)、点滅は点線の筋、消灯は筋なしで描き分ける。
 * 絵は動かさない (点滅の時間は logic・scope の画面の仕事)。
 */

/**
 * 点灯と点滅の色。Tang Nano 20K の実物の LED はアンバー、9K は回路図で Orange LED。
 * `off*` は消灯。状態を書いた図だけで使う — 明るい樹脂の色のままだと、暗い基板の上で白く点いて見える。
 */
export const LIT = { lamp: '#ffb000', rim: '#fff2c2', ray: '#ffd24a', off: '#3d444d', offRim: '#aab2bc', offDigit: '#e8eaed' } as const;

/**
 * LED の状態。どちらにも無い番号は消灯。
 * `unstated` は `rgb=` だけを書いた図 — 番号の付いた LED は状態を示さない絵のまま (暗く塗らない)。
 * `rgb` は RGB LED の状態 (`rgb=`)。無ければ RGB LED は状態を示さない絵。
 */
export type LedStates = {
  readonly lit: readonly number[];
  readonly blink: readonly number[];
  readonly unstated?: true;
  readonly rgb?: RgbState;
};

/** 光の筋の始まりと終わり (形の端から。ピッチ。**上下で対称**。これより長いとピンの名前に触れる)、根元と先の開き (形の真ん中から。ピッチ)。 */
const RAY = { from: 0.09, to: 0.26, root: 0.1, tip: 0.2, width: 0.055 } as const;
/** にじみを形より広げる量 (ピッチ) と濃さ。外ほど薄い。隣の LED の間 (0.28) の半分までなら隣に届かない。 */
const GLOW = [{ grow: 0.13, opacity: 0.3 }, { grow: 0.07, opacity: 0.55 }] as const;

/**
 * 点滅の筋 1 本の点 (形の端からの距離と、形の真ん中からの開き。ピッチ) と半径。
 * 開きは点灯より狭い — 同じ開きだと、隣り合う点滅の点がつながって横の点線に見えた。
 */
const DOTS = [{ far: 0.095, spread: 0.095 }, { far: 0.185, spread: 0.13 }, { far: 0.275, spread: 0.165 }] as const;
const DOT_RADIUS = 0.0275;

/** 後光が形の端から出る量 (ピッチ)。並びの名前はこの外に置く。 */
export const LIT_REACH = RAY.to + RAY.width;

export type LitCell = {
  readonly centre: ChipPoint;
  readonly width: number;
  readonly height: number;
  /** 並ぶ向きの単位ベクトル。筋は隣の LED を避けて、これと直角に出す。 */
  readonly run: ChipPoint;
  readonly pitch: number;
};

/** 筋を出す向きの物差し。`at(開き, 形の真ん中からの距離 px)` が画布の点を返す。 */
function rayFrame({ centre, width, height, run, pitch }: LitCell): { readonly half: number; readonly at: (spread: number, far: number) => ChipPoint } {
  const out = { x: -run.y, y: run.x };
  return {
    half: (Math.abs(out.x) > 0.5 ? width : height) / 2,
    at: (spread, far) => ({ x: centre.x + run.x * spread * pitch + out.x * far, y: centre.y + run.y * spread * pitch + out.y * far }),
  };
}

/** 形の両側 (±1) と、1 つの側の 3 本の筋 (-1, 0, 1)。 */
const SIDES = [-1, 1] as const;
const FANS = [-1, 0, 1] as const;

/** 点いた LED 1 つの後光。**形より先に描く** (形と番号はこの上に載る)。`ray` は筋の色 (RGB LED はその色)。 */
export function drawHalo(cell: LitCell, ray: string = LIT.ray): string {
  const { centre, width, height, pitch } = cell;
  const glow = GLOW.map(({ grow, opacity }) => element('rect', {
    x: num(centre.x - width / 2 - grow * pitch), y: num(centre.y - height / 2 - grow * pitch),
    width: num(width + 2 * grow * pitch), height: num(height + 2 * grow * pitch),
    rx: num(grow * pitch), fill: ray, 'fill-opacity': opacity,
  })).join('');
  const { half, at } = rayFrame(cell);
  const point = (spread: number, far: number): string => {
    const { x, y } = at(spread, far);
    return `${num(x)} ${num(y)}`;
  };
  const rays = SIDES.flatMap((side) => FANS.map((fan) =>
    `M${point(fan * RAY.root, side * (half + RAY.from * pitch))}L${point(fan * RAY.tip, side * (half + RAY.to * pitch))}`)).join('');
  return glow + element('path', { d: rays, fill: 'none', stroke: ray, 'stroke-width': num(RAY.width * pitch), 'stroke-linecap': 'round' });
}

/** 点滅する LED 1 つの後光。筋を丸い点で描き、にじみは付けない (点灯との差を残す)。 */
export function drawBlinkHalo(cell: LitCell): string {
  const { half, at } = rayFrame(cell);
  return SIDES.flatMap((side) => FANS.flatMap((fan) => DOTS.map(({ far, spread }) => {
    const { x, y } = at(fan * spread, side * (half + far * cell.pitch));
    return element('circle', { cx: num(x), cy: num(y), r: num(DOT_RADIUS * cell.pitch), fill: LIT.ray });
  }))).join('');
}

/** 点滅する LED の形に重ねる、左上の半分の塗り。 */
export function drawBlinkHalf({ centre, width, height }: Pick<LitCell, 'centre' | 'width' | 'height'>): string {
  const [left, top] = [centre.x - width / 2, centre.y - height / 2];
  return element('path', { d: `M${num(left)} ${num(top)}H${num(left + width)}L${num(left)} ${num(top + height)}Z`, fill: LIT.lamp });
}

/** 部品の行に書いた綴り (`led=` `blink=` `rgb=` の後ろ)。書いていなければ undefined。 */
export type LedWritten = { readonly led?: string | undefined; readonly blink?: string | undefined; readonly rgb?: string | undefined };

export type LedChoice =
  | { readonly ok: true; readonly leds: LedStates }
  | { readonly ok: false; readonly message: string; readonly token: string };

type LedTag = 'led' | 'blink';
const MEANING: Readonly<Record<LedTag, string>> = { led: '点いている', blink: '点滅する' };
const EXAMPLE: Readonly<Record<LedTag, string>> = { led: 'led=0,2,3', blink: 'blink=2,3' };
const isNone = (word: string): boolean => word.toUpperCase() === 'NONE';

/** 番号の並び 1 つを読む。 */
function readNumbers(tag: LedTag, written: string, known: readonly number[]):
  | { readonly ok: true; readonly numbers: readonly number[] }
  | { readonly ok: false; readonly message: string; readonly token: string } {
  const items = written.split(',');
  const none = items.find(isNone);
  if (none !== undefined) {
    return { ok: false, token: none, message: tag === 'led' ? 'led=none は番号と並べられません (全部消えた絵のときだけ none と書きます)' : 'blink= に none は書けません (点滅する LED が無ければ blink= を書きません)' };
  }
  const help = `${MEANING[tag]} LED の番号を , で並べます (書けるのは ${known.join(' ')}。例: ${EXAMPLE[tag]})`;
  for (const [index, item] of items.entries()) {
    if (!/^\d$/.test(item) || !known.includes(Number(item))) {
      return { ok: false, message: `${tag}= の ${item === '' ? '番号が空です' : `${item} は読めません`}。${help}`, token: item || written };
    }
    if (items.indexOf(item) !== index) return { ok: false, message: `${tag}= に ${item} が 2 回書かれています`, token: item };
  }
  return { ok: true, numbers: items.map(Number) };
}

/** 番号の付いた LED の並びと、そのうち図に描く物 (`onboard=` を書いていなければ表の物)。 */
function ledRows(type: string, shown: readonly string[] | null): { readonly rows: readonly BoardOnboard[]; readonly visible: readonly BoardOnboard[] } {
  const rows = (lookupBoardPart(type)?.onboard ?? []).filter((part) => part.kind === 'led' && part.first !== undefined);
  return { rows, visible: rows.filter((row) => (shown === null ? row.side === 'front' : shown.includes(row.name))) };
}

const numbersOf = (rows: readonly BoardOnboard[]): readonly number[] =>
  rows.flatMap((row) => Array.from({ length: row.count }, (_, index) => (row.first ?? 0) + index));

/** 図に描く LED の番号。 */
export const visibleLedNumbers = (type: string, shown: readonly string[] | null): readonly number[] => numbersOf(ledRows(type, shown).visible);

/** 図に描く RGB LED の名前 (`onboard=` を書いていなければ表の物) と、ボードが持つ RGB LED の名前。 */
function rgbRows(type: string, shown: readonly string[] | null): { readonly names: readonly string[]; readonly visible: boolean } {
  const rows = (lookupBoardPart(type)?.onboard ?? []).filter((part) => part.kind === 'rgb-led');
  return { names: rows.map((row) => row.name), visible: rows.some((row) => (shown === null ? row.side === 'front' : shown.includes(row.name))) };
}

/** 部品の行の `rgb=red` を読む。RGB LED の無いボードと、`onboard=` で外した図では断る。 */
function readRgbState(type: string, written: string, shown: readonly string[] | null):
  | { readonly ok: true; readonly rgb: RgbState }
  | { readonly ok: false; readonly message: string; readonly token: string } {
  const { names, visible } = rgbRows(type, shown);
  if (names.length === 0) {
    return { ok: false, token: written, message: `${type} には RGB LED がありません (rgb= を書けるのは、RGB LED の載ったボードです。例: tang-nano-20k)` };
  }
  if (!visible) return { ok: false, token: written, message: `rgb= に書く RGB LED が onboard= に入っていません (onboard= に ${names.join(' ')} を足します)` };
  return readRgbColour(written);
}

/**
 * 部品の行の `led=0,4` `blink=2,3` `rgb=red` を読む。`rgb=` は RGB LED の色 (`readRgbColour`) で、番号の付いた LED とは
 * 別々に効く — `rgb=` だけの図では番号の付いた LED は状態を示さない絵のまま、`led=` だけの図では RGB LED がそのまま。
 */
export function readLedStates(type: string, written: LedWritten, shown: readonly string[] | null): LedChoice {
  const { led, blink, rgb } = written;
  const numbered = led === undefined && blink === undefined ? null : readNumberedStates(type, { led, blink }, shown);
  if (numbered !== null && !numbered.ok) return numbered;
  const colour = rgb === undefined ? null : readRgbState(type, rgb, shown);
  if (colour !== null && !colour.ok) return colour;
  return {
    ok: true,
    leds: {
      ...(numbered === null ? { lit: [], blink: [], unstated: true } : numbered.leds),
      ...(colour === null ? {} : { rgb: colour.rgb }),
    },
  };
}

/**
 * 部品の行の `led=0,4` と `blink=2,3` を読む。書くのは**点いている・点滅する LED の番号** (図の形の中に刷る番号) で、
 * 書かなかった番号は消灯。全部消えた絵は `led=none`。
 * 信号の 0 / 1 の並びは受けない — 負論理のボードで点く・消えるが逆になり、並びの端もどちらが 0 番か決まらない。
 * `shown` は `onboard=` で選んだ名前 (書いていなければ null)。
 */
function readNumberedStates(type: string, written: Pick<LedWritten, LedTag>, shown: readonly string[] | null): LedChoice {
  const { led, blink } = written;
  const tag: LedTag = led === undefined ? 'blink' : 'led';
  const refuse = (message: string, token = led ?? blink ?? ''): LedChoice => ({ ok: false, message, token });
  const { rows, visible } = ledRows(type, shown);
  if (rows.length === 0) {
    return refuse(`${type} には番号の付いた LED がありません (${tag}= を書けるのは、図の LED に番号を刷るボードです。例: tang-nano-9k、tang-nano-20k)`);
  }
  if (visible.length === 0) {
    return refuse(`${tag}= に書く LED が onboard= に入っていません (onboard= に ${rows.map((row) => row.name).join(' ')} を足します)`);
  }
  const known = numbersOf(visible);
  const allOff = led !== undefined && isNone(led);
  if (allOff && blink !== undefined) return refuse('led=none は blink= と並べられません (点滅だけなら blink= だけを書きます)');
  const lit = led === undefined || allOff ? { ok: true, numbers: [] } as const : readNumbers('led', led, known);
  if (!lit.ok) return lit;
  const blinking = blink === undefined ? { ok: true, numbers: [] } as const : readNumbers('blink', blink, known);
  if (!blinking.ok) return blinking;
  const both = blinking.numbers.find((number) => lit.numbers.includes(number));
  if (both !== undefined) return refuse(`${both} が led= と blink= の両方に書かれています (点灯か点滅のどちらかにします)`, String(both));
  return { ok: true, leds: { lit: lit.numbers, blink: blinking.numbers } };
}
