import type { Box } from './canvas.ts';
import type { Vec } from './metrics.ts';

/** 字と字の間に空ける幅 (pt)。 */
const GAP = 1;

const isHit = (box: Box, other: Box): boolean => box.left < other.right && other.left < box.right && box.bottom < other.top && other.bottom < box.top;

/** 1 方向にだけ動かして、どれにも掛からなくなる距離。進むたびに 1 つは越えるので、物の数より多くは回らない。 */
function slide(box: Box, taken: readonly Box[], past: (moved: Box, other: Box) => number, move: (by: number) => Vec): Vec {
  let by = 0;
  for (let turn = 0; turn <= taken.length; turn += 1) {
    const { x, y } = move(by);
    const moved: Box = { left: box.left + x, right: box.right + x, bottom: box.bottom + y, top: box.top + y };
    const hits = taken.filter((other) => isHit(moved, other));
    if (hits.length === 0) break;
    by += Math.max(...hits.map((other) => past(moved, other)));
  }
  return move(by);
}

/**
 * 字の箱を、置いてある物 (`taken`) に掛からない所まで動かす量。左か、外側 (`outward` が 1 なら上、-1 なら下) の近いほう。
 * 掛かっていなければ動かさない。
 */
export function clearShift(box: Box, taken: readonly Box[], outward: 1 | -1): Vec {
  const left = slide(box, taken, (moved, other) => moved.right - other.left + GAP, (by) => ({ x: -by, y: 0 }));
  const out = slide(box, taken, (moved, other) => (outward === 1 ? other.top - moved.bottom : moved.top - other.bottom) + GAP, (by) => ({ x: 0, y: by * outward }));
  return Math.abs(out.y) < Math.abs(left.x) ? out : left;
}
