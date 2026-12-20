import { BIPOLE_LENGTH } from '../tex/generate.ts';
import { labelText } from '../tex/figureText.ts';
import { TEXT_PT as TEX_TEXT_PT } from '../tex/marks.ts';
import type { TwoTerminalPart } from '../types.ts';
import { INK } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { ARROW_TIP, drawArrowHead, labelAnchorOf } from './current.ts';
import { PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { putNode } from './place.ts';
import { SOURCE_SIGNS, VOLTAGE_ARCS, VOLTAGES } from './symbols.generated.ts';
import type { VoltageArc } from './symbols.generated.ts';
import { VOLTAGE_STYLE } from '../standard.ts';
import type { Standard } from '../standard.ts';

/**
 * 2 端子の部品の電圧 (`v=`) を、american の流儀 (± の字と値) で描く (52 の docs/185 の区切り 2b の残り)。
 *
 * circuitikz 1.0 の `pgfcircvoltage.tex` の `\pgf@circ@drawvoltagegeneric` と同じ置き方。TeX の道は `v^>` / `v^<` を書くので、
 * ± は進む向きの左 (`^`) で、線に沿っては「端から矢の長さ (記号の長さの 1/16) 進んだ点」と「記号の体の端」の
 * 0.7 (フェンスの `distance from node`) の所。線からの距離と値の持ち上げは種類ごとに TeX の図から測った (`VOLTAGES`)。
 * 先に書いた端が + (`<` なら −)。
 */

const ARROW_LENGTH = (BIPOLE_LENGTH * PT_PER_CM) / 16;
const DISTANCE_FROM_NODE = 0.7;
/** ± の字 (cmr10 の + と cmsy10 の −。どちらも同じ箱)。幅・高さ・深さ (pt)。 */
const SIGN = { width: 7.7778, height: 5.8333, depth: 0.8333 };
const SIGN_PT = 10;
/** 値のノードの余白 (`inner sep=2pt`)。 */
const VOLTAGE_SEP = 2;

/** その種類の電圧を自前で描けるか (TeX の図から置き場を測ってある種類)。 */
export const canDrawVoltage = (type: string): boolean => Object.hasOwn(VOLTAGES, type) || Object.hasOwn(SOURCE_SIGNS, type);

export function drawVoltage(
  canvas: Canvas, part: TwoTerminalPart, ends: { readonly from: Vec; readonly to: Vec; readonly bodyIn: Vec; readonly bodyOut: Vec },
  across: Vec, direction: number, wire: number,
): void {
  if (part.voltage === null) return;
  const placed = VOLTAGES[part.type];
  if (placed === undefined) {
    drawSourceSigns(canvas, part, ends, across, direction, wire);
    return;
  }
  // 端から記号の体へ、矢の長さ進んでから残りの 0.7。そこから線の左へ sign だけ離す。
  const flat = (end: Vec, body: Vec): Vec => {
    const length = Math.hypot(body.x - end.x, body.y - end.y) || 1;
    const [ux, uy] = [(body.x - end.x) / length, (body.y - end.y) / length];
    // 種類で `distance from node` の違う物 (フェライトビーズ) は、端からの距離を k + t × 体までの距離で控えてある。
    const reach = placed.k !== undefined && placed.t !== undefined
      ? placed.k + placed.t * length
      : ARROW_LENGTH + DISTANCE_FROM_NODE * (length - ARROW_LENGTH);
    return { x: end.x + ux * reach + across.x * placed.sign, y: end.y + uy * reach + across.y * placed.sign };
  };
  const start = flat(ends.from, ends.bodyIn);
  const end = flat(ends.to, ends.bodyOut);
  const anchor = labelAnchorOf(direction);
  const [first, second] = part.voltageReversed ? ['−', '+'] : ['+', '−'];
  putSign(canvas, first, start, anchor, wire);
  putSign(canvas, second, end, anchor, wire);
  const lift = placed.label - placed.sign;
  const middle = { x: (start.x + end.x) / 2 + across.x * lift, y: (start.y + end.y) / 2 + across.y * lift };
  putNode(canvas, labelText(part.voltage, part.id), TEX_TEXT_PT.normal, middle, anchor, wire, undefined, VOLTAGE_SEP);
}

/**
 * 電源の類の ± (`\\pgf@circ@drawvoltagegenerator`)。± は記号の真ん中から決まる所にノードの真ん中を合わせ、
 * 値は 2 つの真ん中に、線の向きで決まる縁で掛ける (`SOURCE_SIGNS`)。先に書いた端の側が + (`<` なら −)。
 */
function drawSourceSigns(
  canvas: Canvas, part: TwoTerminalPart, ends: { readonly from: Vec; readonly to: Vec }, across: Vec, direction: number, wire: number,
): void {
  const signs = SOURCE_SIGNS[part.type];
  if (part.voltage === null || signs === undefined) return;
  const centre = { x: (ends.from.x + ends.to.x) / 2, y: (ends.from.y + ends.to.y) / 2 };
  const length = Math.hypot(ends.to.x - ends.from.x, ends.to.y - ends.from.y) || 1;
  const along = { x: (ends.to.x - ends.from.x) / length, y: (ends.to.y - ends.from.y) / length };
  const at = ([a, b]: readonly [number, number]): Vec =>
    ({ x: centre.x + along.x * a + across.x * b, y: centre.y + along.y * a + across.y * b });
  const [start, end] = [at(signs.plus), at(signs.minus)];
  const [first, second] = part.voltageReversed ? ['−', '+'] : ['+', '−'];
  putSign(canvas, first, start, 'center', wire);
  putSign(canvas, second, end, 'center', wire);
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  putNode(canvas, labelText(part.voltage, part.id), TEX_TEXT_PT.normal, middle, labelAnchorOf(direction), wire, undefined, VOLTAGE_SEP);
}

/** ± の字。余白 0 のノードを `anchor` の縁で点に掛ける (外側の余白は線の太さの半分)。y は上向き。 */
function putSign(canvas: Canvas, text: string, point: Vec, anchor: string, wire: number): void {
  const outer = wire / 2;
  const halfWidth = SIGN.width / 2;
  const halfHeight = (SIGN.height + SIGN.depth) / 2;
  const dx = anchor.includes('east') ? -(halfWidth + outer) : anchor.includes('west') ? halfWidth + outer : 0;
  const dy = anchor.includes('north') ? -(halfHeight + outer) : anchor.includes('south') ? halfHeight + outer : 0;
  const middle = { x: point.x + dx, y: point.y + dy };
  // 箱の真ん中は基線から (高さ − 深さ) / 2 だけ上。
  const baseline = middle.y - (SIGN.height - SIGN.depth) / 2;
  canvas.text(text, middle.x - halfWidth, baseline, { size: SIGN_PT, color: INK });
  canvas.hold({ left: middle.x - halfWidth, right: middle.x + halfWidth, bottom: middle.y - halfHeight, top: middle.y + halfHeight });
}

/** その流儀と種類の電圧の矢を自前で描けるか (european と jis。TeX の図から取り出してある種類)。 */
export const canDrawVoltageArc = (standard: Standard, type: string): boolean =>
  standard !== 'american' && arcOf(standard, type) !== undefined;

/**
 * その流儀と種類の矢の置き場。european の素の線 (`short`) は、TeX が置く向きで弓なりにしたりまっすぐにしたりして
 * 1 つの形に決まらないので、jis のまっすぐな矢の置き場で描く (TeX の図とは違う。向きは european の決まりのまま)。
 */
function arcOf(standard: 'european' | 'jis', type: string): VoltageArc | undefined {
  if (Object.hasOwn(VOLTAGE_ARCS[standard], type)) return VOLTAGE_ARCS[standard][type];
  return type === 'short' ? VOLTAGE_ARCS.jis.short : undefined;
}

/**
 * european と jis の電圧の矢 (`v=`)。european は記号の上をまたぐ弓、jis はまっすぐな線で、先に矢じり
 * (circuitikz 1.0 の `pgfcircvoltage.tex`。置き場は `VOLTAGE_ARCS`。scripts/symbols.mjs が TeX の図から取り出す)。
 * 矢の向きは european が後の番地 (−)、jis が先の番地 (+) で、`<` を書けば返す (tex/generate.ts と同じ)。
 * 値は弓の制御点の真ん中 (線なら両端の真ん中) に、線の向きで決まる縁で掛ける。
 */
export function drawVoltageArc(
  canvas: Canvas, part: TwoTerminalPart, standard: Standard,
  ends: { readonly from: Vec; readonly to: Vec; readonly bodyIn: Vec; readonly bodyOut: Vec },
  frame: { readonly centre: Vec; readonly along: Vec; readonly across: Vec }, direction: number, wire: number,
): void {
  if (part.voltage === null || standard === 'american') return;
  const arc = arcOf(standard, part.type);
  if (arc === undefined) return;
  const { centre, along, across } = frame;
  const at = ([a, b]: readonly [number, number]): Vec =>
    ({ x: centre.x + along.x * a + across.x * b, y: centre.y + along.y * a + across.y * b });
  const reach = (end: Vec, body: Vec): number => Math.hypot(body.x - end.x, body.y - end.y);
  const [start, finish] = arc.kind === 'fixed'
    ? [at(arc.from), at(arc.to)]
    : [
      { x: ends.from.x + along.x * (arc.k + arc.t * reach(ends.from, ends.bodyIn)) + across.x * arc.shift,
        y: ends.from.y + along.y * (arc.k + arc.t * reach(ends.from, ends.bodyIn)) + across.y * arc.shift },
      { x: ends.to.x - along.x * (arc.k + arc.t * reach(ends.to, ends.bodyOut)) + across.x * arc.shift,
        y: ends.to.y - along.y * (arc.k + arc.t * reach(ends.to, ends.bodyOut)) + across.y * arc.shift },
    ];
  const controls = arc.c1 === undefined || arc.c2 === undefined ? null : [at(arc.c1), at(arc.c2)] as const;
  const backward = part.voltageReversed !== (VOLTAGE_STYLE[standard] === 'arrow-to-plus');
  const [first, last] = backward ? [finish, start] : [start, finish];
  const [k1, k2] = controls === null ? [null, null] : backward ? [controls[1], controls[0]] : [controls[0], controls[1]];
  const p = (point: Vec): string => `${num(point.x)} ${num(-point.y)}`;
  const d = k1 === null || k2 === null ? `M${p(first)}L${p(last)}` : `M${p(first)}C${p(k1)} ${p(k2)} ${p(last)}`;
  // TikZ は弓の外枠に制御点まで数える。
  const counted = [first, ...(k1 === null || k2 === null ? [] : [k1, k2]), last].map(({ x, y }) => [x, y] as const);
  canvas.shape(d, { width: wire, fill: 'none' }, counted);

  // 矢じりは先を線の終わりに、向きは終わりでの接線 (弓なら最後の制御点から)。
  const before = k2 ?? first;
  const length = Math.hypot(last.x - before.x, last.y - before.y) || 1;
  const [ux, uy] = [(last.x - before.x) / length, (last.y - before.y) / length];
  drawArrowHead(canvas, { x: last.x - ux * ARROW_TIP, y: last.y - uy * ARROW_TIP }, Math.atan2(uy, ux), wire);

  const middle = controls === null
    ? { x: (start.x + finish.x) / 2, y: (start.y + finish.y) / 2 }
    : { x: (controls[0].x + controls[1].x) / 2, y: (controls[0].y + controls[1].y) / 2 };
  putNode(canvas, labelText(part.voltage, part.id), TEX_TEXT_PT.normal, middle, labelAnchorOf(direction), wire, undefined, VOLTAGE_SEP);
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);
