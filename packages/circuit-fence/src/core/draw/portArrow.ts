import type { Circuit } from '../model/circuit.ts';
import { PORT_ARROW_AT, PORT_INOUT_AT, touches } from '../tex/generate.ts';
import type { PortDirection, WireSpec } from '../types.ts';
import type { Canvas } from './canvas.ts';
import { PT_PER_CM } from './metrics.ts';

/**
 * 端子の向き (`P1: port c3 in`) の矢じり (tex/generate.ts の `portMarks` と同じ置き方)。
 *
 * **端子に触れた最初の線**に付ける。置き場は端子の端から線に沿って測った距離 (折れた線は折れに沿って測る)。
 * 矢じりは TikZ の `latex` を 1.5 倍にした物 (TeX に描かせて測った)。先が印の点に来る。
 */

/** 1 つの矢。端子からの距離 (pt) と、端子から離れる向きか。 */
type PortMark = { readonly distance: number; readonly away: boolean };

/**
 * 矢じりの形 (pt、先を原点に、進む向きが +x、y は上向き)。半分の曲線 2 本で閉じる。線の太さ 0.8 pt の図の数。
 * PGF の `latex` は大きさの元を `0.28pt + 0.3 × 線の太さ` に取り、形をその倍数で描く (`\pgfarrowsdeclare{latex}`)。
 * ほかの太さの図では、元の比 (`tipScale`) を掛ける。
 */
const TIP_BACK = 7.8;
const TIP_HALF = 2.925;
const TIP_CURVE: readonly (readonly [number, number])[] = [[-2.08, 0.39], [-5.46, 1.56]];
const LATEX_BASE = 0.28;
const LATEX_PER_WIRE = 0.3;
const TIP_WIRE = 0.8;

/** 線の太さ `wire` の図の矢じりの、0.8 pt の図に対する大きさの比。 */
export const tipScale = (wire: number): number => (LATEX_BASE + LATEX_PER_WIRE * wire) / (LATEX_BASE + LATEX_PER_WIRE * TIP_WIRE);

function marksOf(direction: PortDirection): PortMark[] {
  if (direction === 'in') return [{ distance: PORT_ARROW_AT * PT_PER_CM, away: true }];
  if (direction === 'out') return [{ distance: PORT_ARROW_AT * PT_PER_CM, away: false }];
  return [{ distance: PORT_INOUT_AT[0] * PT_PER_CM, away: false }, { distance: PORT_INOUT_AT[1] * PT_PER_CM, away: true }];
}

/** 線ごとの矢と、端子が線のどちらの端にあるか。 */
export function portArrowsOf(circuit: Circuit): Map<WireSpec, readonly { readonly mark: PortMark; readonly atStart: boolean }[]> {
  const arrows = new Map<WireSpec, { readonly mark: PortMark; readonly atStart: boolean }[]>();
  for (const part of circuit.parts) {
    if (part.kind !== 'one-terminal' || part.direction === undefined) continue;
    const line = circuit.wires.find((candidate) => touches(candidate.from, part.at) || touches(candidate.to, part.at));
    if (line === undefined) continue;
    const atStart = touches(line.from, part.at);
    arrows.set(line, [...(arrows.get(line) ?? []), ...marksOf(part.direction).map((mark) => ({ mark, atStart }))]);
  }
  return arrows;
}

/** 折れ線の上で、始まりから `distance` 進んだ点と、そこでの向き (単位ベクトル)。線より長ければ null。 */
function pointAlong(points: readonly (readonly [number, number])[], distance: number):
  { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number } | null {
  let left = distance;
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1] ?? [0, 0];
    const [x1, y1] = points[index] ?? [0, 0];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length === 0) continue;
    if (left <= length) {
      const [dx, dy] = [(x1 - x0) / length, (y1 - y0) / length];
      return { x: x0 + dx * left, y: y0 + dy * left, dx, dy };
    }
    left -= length;
  }
  return null;
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);

export function drawPortArrows(
  canvas: Canvas, points: readonly (readonly [number, number])[], arrows: readonly { readonly mark: PortMark; readonly atStart: boolean }[],
  wire: number,
): void {
  const scale = tipScale(wire);
  for (const { mark, atStart } of arrows) {
    // 端子の端から測る。端子が終わりの端なら、線を逆にたどる。
    const along = pointAlong(atStart ? points : [...points].reverse(), mark.distance);
    if (along === null) continue;
    const sign = mark.away ? 1 : -1;
    const [ux, uy] = [along.dx * sign, along.dy * sign];
    const put = ([x, y]: readonly [number, number]): readonly [number, number] =>
      [along.x + (ux * x - uy * y) * scale, along.y + (uy * x + ux * y) * scale];
    const [c1 = [0, 0], c2 = [0, 0]] = TIP_CURVE;
    const shape = [
      [0, 0], [c1[0], -c1[1]], [c2[0], -c2[1]], [-TIP_BACK, -TIP_HALF], [-TIP_BACK, TIP_HALF], [c2[0], c2[1]], [c1[0], c1[1]], [0, 0],
    ].map((point) => put(point as [number, number]));
    const svg = (point: readonly [number, number] | undefined): string => `${num(point?.[0] ?? 0)} ${num(-(point?.[1] ?? 0))}`;
    const [tip, a1, a2, back1, back2, b1, b2, end] = shape;
    const d = `M${svg(tip)}C${svg(a1)} ${svg(a2)} ${svg(back1)}L${svg(back2)}C${svg(b1)} ${svg(b2)} ${svg(end)}Z`;
    // **外枠には数えない** — TeX の図も線の飾り (markings) の矢じりを外枠に数えない (実測。数えると 1.16 pt 広がった)。
    canvas.shape(d, { width: 0, fill: 'ink' }, []);
  }
}
