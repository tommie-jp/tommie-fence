import { BIPOLE_LENGTH } from '../tex/generate.ts';
import { labelText } from '../tex/figureText.ts';
import { TEXT_PT as TEX_TEXT_PT } from '../tex/marks.ts';
import type { TwoTerminalPart } from '../types.ts';
import { INK } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { labelAnchorOf } from './current.ts';
import { PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { putNode } from './place.ts';
import { VOLTAGES } from './symbols.generated.ts';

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
export const canDrawVoltage = (type: string): boolean => Object.hasOwn(VOLTAGES, type);

export function drawVoltage(
  canvas: Canvas, part: TwoTerminalPart, ends: { readonly from: Vec; readonly to: Vec; readonly bodyIn: Vec; readonly bodyOut: Vec },
  across: Vec, direction: number, wire: number,
): void {
  const placed = VOLTAGES[part.type];
  if (part.voltage === null || placed === undefined) return;
  // 端から記号の体へ、矢の長さ進んでから残りの 0.7。そこから線の左へ sign だけ離す。
  const flat = (end: Vec, body: Vec): Vec => {
    const length = Math.hypot(body.x - end.x, body.y - end.y) || 1;
    const [ux, uy] = [(body.x - end.x) / length, (body.y - end.y) / length];
    const reach = ARROW_LENGTH + DISTANCE_FROM_NODE * (length - ARROW_LENGTH);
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
