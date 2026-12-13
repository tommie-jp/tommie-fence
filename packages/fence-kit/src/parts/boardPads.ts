import { element } from '../markup.ts';
import { num, svgText } from '../svg.ts';
import { textWidth } from '../textFit.ts';
import type { BoardPart } from './boards.ts';
import { CHIP_EDGE, chipAlongX, PIN_FONT, PIN_NAME_GAP } from './chips.ts';
import type { ChipBox, ChipInk, ChipPoint } from './chips.ts';

/*
 * ボードの面のパッド (Pico の SWD、Tang Nano 20K のスピーカー) の位置と絵。`chips.ts` の `boardChip` から割った。
 */

/** デバッグ用のパッド 1 つ (名前と、画布の上の中心)。 */
export type BoardPad = { readonly name: string; readonly point: ChipPoint };

/**
 * ボードの面のパッド (Pico の SWD、Tang Nano 20K のスピーカー) の位置。**点から決める** — 回しても (r180)、
 * 縦に置いても付いてくる。n/2 番のピン (Pico の 20 番) と向かいの n/2+1 番の真ん中から、1 番の側へ `along`
 * ピッチ戻り、n/2+1 番の列の側へ `across` ピッチ寄せた所が並びの真ん中。並びの向きと順は `BoardDebug`。
 * パッドの無いボードは空。
 */
export function boardPads(
  points: readonly ChipPoint[],
  pinOne: number,
  definition: BoardPart | null,
  pitch: number,
): readonly BoardPad[] {
  const debug = definition?.debug;
  const frame = boardFrame(points, pinOne);
  if (!debug || frame === null) return [];
  const { inward, side } = frame;
  const middle = (debug.pads.length - 1) / 2;
  const base = frame.at(debug.along, debug.across ?? 0, pitch);
  // 列に沿う並びは 1 番の端の側から (1 つめが 1 番にいちばん近い)。
  const step = debug.run === 'along' ? { x: -inward.x, y: -inward.y } : side;
  return debug.pads.map((name, index) => ({
    name,
    point: {
      x: round2(base.x + step.x * (index - middle) * pitch),
      y: round2(base.y + step.y * (index - middle) * pitch),
    },
  }));
}

/**
 * ボードの面の物 (パッド・オンボードの部品) を置く物差し。**点から決める** — 回しても (r180)、縦に置いても付いてくる。
 * 原点は n/2 番のピン (Pico の 20 番) と向かいの n/2+1 番の真ん中。`inward` は 1 番の側へ、`side` は n/2+1 番の
 * 列の側への単位ベクトル。`at(along, across, pitch)` がその物差しで測った点 (ピッチ数から px へ)。
 * ピンが 4 本より少ないボードは null。
 */
export type BoardFrame = {
  readonly inward: ChipPoint;
  readonly side: ChipPoint;
  readonly at: (along: number, across: number, pitch: number) => ChipPoint;
};

export function boardFrame(points: readonly ChipPoint[], pinOne: number): BoardFrame | null {
  const count = points.length;
  if (count < 4) return null;
  const pick = (offset: number): ChipPoint | undefined => points[(pinOne + offset + count) % count];
  const [first, last, across] = [pick(0), pick(count / 2 - 1), pick(count / 2)];
  if (!first || !last || !across) return null;
  const unit = (from: ChipPoint, to: ChipPoint): ChipPoint => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  };
  const inward = unit(last, first);
  const side = unit(last, across);
  const origin = { x: (last.x + across.x) / 2, y: (last.y + across.y) / 2 };
  return {
    inward,
    side,
    at: (along, shift, pitch) => ({
      x: origin.x + (inward.x * along + side.x * shift) * pitch,
      y: origin.y + (inward.y * along + side.y * shift) * pitch,
    }),
  };
}

/** 座標の端数を 0.01 px に丸める (浮動小数の 0.30000000000000004 を図と試験に出さない)。 */
export const round2 = (value: number): number => Math.round(value * 100) / 100 + 0;

/** パッドの輪の半径と、名前までの隙間 (px)。 */
const PAD_RADIUS = 3.5;
export const PAD_NAME_GAP = 6;

/** パッドの輪。名前は `boardPadNames` (呼ぶ側が層を選べるように分けてある)。 */
export function drawPads(pads: readonly BoardPad[], ink: ChipInk): string {
  return pads.map(({ point }) => element('circle', {
    cx: num(point.x), cy: num(point.y), r: PAD_RADIUS, fill: ink.pin, stroke: CHIP_EDGE, 'stroke-width': 0.8,
  })).join('');
}

/**
 * パッドの名前。**ボードの内側 (1 番の側) へ**横に書く。外に書くとパッドへ入る線の通り道と
 * ブレッドボードの穴に重なる。名前はピンと同じで、印字 (GND) ではなく配線に書く名前 (`SWGND`)。
 * 図の字と配線の字を突き合わせられるように。字はピンの名前より少し小さく (`PAD_NAME_SCALE`)。
 *
 * 内側にはピンの名前の縦書きがある。`legends` (点の順のピンの名前の字) を渡すと、名前の横の
 * 広がりにかかる列の縦書きを避けて、名前を**ボードの真ん中の側へ上下にずらす**。字はボードの地で
 * 縁取り、触れても下を消して読ませる。**横に置いたボードだけ** (縦に置いた perfboard は輪だけ描く)。
 *
 * `gap` はパッドの真ん中から名前の書き出しまで (px)。
 */
export function boardPadNames(
  pads: readonly BoardPad[],
  points: readonly ChipPoint[],
  pinOne: number,
  box: ChipBox,
  fontSize: number,
  ink: ChipInk,
  gap = PAD_NAME_GAP,
  legends: readonly string[] = [],
): string {
  const first = points[pinOne] ?? points[0];
  const sample = pads[0]?.point;
  if (!first || !sample || !chipAlongX(points)) return '';
  // 列に沿う並び (Tang Nano 20K のスピーカー): 横に書くと隣のパッドを横切るので、ボードの真ん中へ縦に書く。
  if (pads.some(({ point }) => Math.abs(point.x - sample.x) > 0.5)) return alongPadNames(pads, box, fontSize, ink, gap);
  // 1 番の側が内側。
  const inward = Math.sign(first.x - sample.x) || -1;
  const size = fontSize * PAD_NAME_SCALE;
  const centreY = box.y + box.height / 2;

  return pads.map(({ name, point }) => {
    const x = point.x + inward * gap;
    const width = textWidth(name) * size;
    const left = inward > 0 ? x : x - width;
    const right = inward > 0 ? x + width : x;
    // 名前の横の広がりにかかる列の縦書きが、上と下からどこまで届くか。
    let top = -Infinity;
    let bottom = Infinity;
    points.forEach((pin, index) => {
      const legend = legends[index] ?? '';
      if (legend === '' || pin.x + fontSize / 2 < left || pin.x - fontSize / 2 > right) return;
      const reach = PIN_NAME_GAP + textWidth(legend) * fontSize * LEGEND_WIDTH_MARGIN;
      if (pin.y < centreY) top = Math.max(top, pin.y + reach);
      else bottom = Math.min(bottom, pin.y - reach);
    });
    // 字の上端と下端 (基準線から上へ 0.75、下へ 0.25 字ぶん) が、届く範囲の外に出るまでずらす。
    const lowest = top + size * 0.75 + PAD_NAME_CLEAR;
    const highest = bottom - size * 0.25 - PAD_NAME_CLEAR;
    const wanted = point.y + size * 0.35;
    const y = lowest > highest ? wanted : Math.min(Math.max(wanted, lowest), highest);
    return svgText(x, y, name, {
      'font-size': num(size),
      fill: ink.chipText,
      halo: ink.body,
      haloWidth: ink.haloWidth,
      anchor: inward > 0 ? 'start' : 'end',
    });
  }).join('');
}

/**
 * 列に沿って並ぶパッドの名前。パッドから**ボードの真ん中の側へ縦に**書く (ピンの名前の縦書きと同じ向き)。
 * 隣のパッドとは 1 ピッチ離れているので、縦書きどうしは重ならない。
 */
function alongPadNames(pads: readonly BoardPad[], box: ChipBox, fontSize: number, ink: ChipInk, gap: number): string {
  const size = fontSize * PAD_NAME_SCALE;
  const centreY = box.y + box.height / 2;
  return pads.map(({ name, point }) => {
    const below = point.y > centreY;
    const y = below ? point.y - gap : point.y + gap;
    const label = svgText(0, 0, name, {
      'font-size': num(size), fill: ink.chipText, halo: ink.body, haloWidth: ink.haloWidth, anchor: below ? 'start' : 'end',
    });
    return element('g', { transform: `translate(${num(point.x + size * 0.35)} ${num(y)}) rotate(-90)` }, label);
  }).join('');
}

/** パッドの名前の字の大きさ (ピンの名前に対する比)。 */
const PAD_NAME_SCALE = 0.85;
/** パッドの名前とピンの名前の縦書きの間 (px)。 */
const PAD_NAME_CLEAR = 3;
/** 縦書きの字の長さの見積もりに掛ける余裕。`textWidth` は数字と大文字を少なめに見積もる (実測で 1〜2 割長い)。 */
const LEGEND_WIDTH_MARGIN = 1.25;

/**
 * ピンの名前の縦書きの字 (`boardChip` と同じ形: `GP0 01`)。`boardPadNames` が縦書きを避けるのに使う。
 * 字の長さだけが要るので、番号の前後は問わない。
 */
export const boardLegends = (names: readonly string[], count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => (names[index] === undefined ? '' : `${names[index]} 00`));

/** パッドの名前の字の大きさ (ピンの名前と同じ)。 */
export const boardPadFont = (scale: number): number => scale * PIN_FONT;
