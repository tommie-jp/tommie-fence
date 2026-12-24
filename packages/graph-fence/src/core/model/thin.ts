import type { Point } from './lines.ts';

/**
 * 点の多い列を `limit` 点までに減らす。**山と谷を残す** — 等間隔に抜くと、1 点だけの山 (細いパルス・共振の頂点) が落ちる。
 *
 * 両端は必ず残し、間を番号で等分して、区間ごとに一番大きい点と一番小さい点を元の順で取る。
 * 平らな区間は始めと終わりの点になる (点の間隔が広がらない)。
 */
export function thinPoints(points: readonly Point[], limit: number): readonly Point[] {
  if (points.length <= limit) return points;
  const last = points.length - 1;
  const bins = Math.floor((limit - 2) / 2);
  const kept = [0];
  for (let bin = 0; bin < bins; bin += 1) {
    const from = 1 + Math.floor((bin * (last - 1)) / bins);
    const to = 1 + Math.floor(((bin + 1) * (last - 1)) / bins);
    if (from >= to) continue;
    let low = from;
    let high = from;
    for (let index = from + 1; index < to; index += 1) {
      const y = points[index]?.y ?? 0;
      if (y <= (points[low]?.y ?? 0)) low = index;
      if (y > (points[high]?.y ?? 0)) high = index;
    }
    kept.push(...(low === high ? [low] : [Math.min(low, high), Math.max(low, high)]));
  }
  return [...kept, last].map((index) => points[index] as Point);
}
