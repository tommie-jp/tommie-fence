import { BIPOLE_LENGTH, CURRENT_ARROW_SCALE, CURRENT_LABEL_SEP } from '../tex/generate.ts';
import { labelText } from '../tex/figureText.ts';
import { TEXT_PT as TEX_TEXT_PT } from '../tex/marks.ts';
import type { TwoTerminalPart } from '../types.ts';
import type { Canvas } from './canvas.ts';
import { DEG, PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { putNode } from './place.ts';

/**
 * 2 端子の部品の電流の矢 (`i=`) を描く (52 の docs/185 の区切り 2b の残り)。
 *
 * circuitikz 1.0 の `pgfcirccurrent.tex` の `\pgf@circ@drawcurrent` と同じ置き方。TeX の道は `i>^` / `i<^` を書くので、
 * 矢は**入り側の線** (始点から記号の頭まで) の真ん中に、字は進む向きの左 (`^`) に付く。
 * 素の線 (`short`) には記号が無いので、線全体の真ん中に付く。
 */

/** 矢の大きさの元 (pt)。記号の長さを `current arrow scale` で割った物 (`currarrow` の形)。 */
const STEP = (BIPOLE_LENGTH * PT_PER_CM) / CURRENT_ARROW_SCALE;
/** 矢じりの形 (`currarrow` の背景のパス。STEP を 1 とした点、y は上向き)。 */
const ARROW: readonly (readonly [number, number])[] = [[-0.7, 0], [-0.7, -0.8], [1, 0], [-0.7, 0.8], [-0.7, 0]];

/**
 * 字のノードの寄せ。線の向き (度、反時計回り) を刻みで分ける (`\pgf@circ@drawcurrent` の表。小数は切り捨てる)。
 * 字は線の左 (`^`) に置くので、寄せる縁は線の右側を向く。
 */
export function labelAnchorOf(direction: number): string {
  const d = Math.trunc(direction);
  if (d > 4 && d < 86) return 'south east';
  if (d > 85 && d < 95) return 'east';
  if (d > 94 && d < 176) return 'north east';
  if (d > 175 && d < 185) return 'north';
  if (d > 184 && d < 266) return 'north west';
  if (d > 265 && d < 275) return 'west';
  if (d > 274 && d < 356) return 'south west';
  return 'south';
}

export function drawCurrent(
  canvas: Canvas, part: TwoTerminalPart, from: Vec, leadEnd: Vec, direction: number, wire: number,
): void {
  if (part.current === null) return;
  const centre = { x: (from.x + leadEnd.x) / 2, y: (from.y + leadEnd.y) / 2 };
  // 矢の向き。`<` で書けば逆を向く (字の寄せは線の向きのまま)。
  drawArrowHead(canvas, centre, (part.currentReversed ? direction - 180 : direction) * DEG, wire);

  putNode(
    canvas, labelText(part.current, part.id), TEX_TEXT_PT.normal, centre, labelAnchorOf(direction), wire,
    undefined, CURRENT_LABEL_SEP,
  );
}

/** `currarrow` の矢じり。`centre` は矢じりの真ん中 (先は向きへ STEP だけ進んだ所)、`angle` はラジアン (反時計回り)。y は上向き。 */
export function drawArrowHead(canvas: Canvas, centre: Vec, angle: number, wire: number): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const points = ARROW.map(([x, y]) => [centre.x + STEP * (x * cos - y * sin), centre.y + STEP * (x * sin + y * cos)] as const);
  const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${num(x)} ${num(-y)}`).join('');
  canvas.shape(d, { width: wire, fill: 'ink' }, points);
}

/** 矢じりの先から真ん中までの長さ (pt)。 */
export const ARROW_TIP = STEP;

const num = (value: number): string => String(Math.round(value * 1000) / 1000);
