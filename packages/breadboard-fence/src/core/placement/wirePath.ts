import type { Layout } from '../model/layout.ts';
import { withTier } from '../model/address.ts';
import { HOLE_ROWS } from '../types.ts';
import type { Address, Board, Point } from '../types.ts';
import type { WireEnd } from './relocate.ts';

/**
 * 暫定の経路 (部品を寄せる前に 1 本引いた折れ線) から読むもの。`index.ts` の `planWires` が使う。
 * 線の端の出口の向き (`endExit`) と、縦の区間が通り過ぎる穴 (`pathCorridor`)。
 */

type EndExit = Pick<WireEnd, 'exit' | 'away'>;

const UNKNOWN_EXIT: EndExit = { exit: 'unknown', away: null };

/**
 * 経路の端の 1 区間から、配線が端点のどちら側に付いているかを読む。
 * 縦に走らない端点 (`none`) では、反対側の端点から遠ざかる側を「見た目に良い側」とする。
 */
export function endExit(
  path: readonly Point[] | null,
  atStart: boolean,
  selfPoint: Point,
  otherPoint: Point | null,
): EndExit {
  if (!path || path.length < 2 || !otherPoint) return UNKNOWN_EXIT;

  const end = atStart ? path[0]! : path[path.length - 1]!;
  const neighbor = atStart ? path[1]! : path[path.length - 2]!;
  // 隣の点が横へずれていれば、この端では縦に走らない (斜めの短いホップや横のヒント)。
  if (Math.abs(neighbor.x - end.x) > SAME_POINT_TOLERANCE || neighbor.y === end.y) {
    if (otherPoint.y === selfPoint.y) return { exit: 'none', away: null };
    return { exit: 'none', away: otherPoint.y > selfPoint.y ? 'up' : 'down' };
  }
  const exit = neighbor.y > end.y ? 'down' : 'up';
  return { exit, away: exit === 'up' ? 'down' : 'up' };
}

/** 同じ列とみなす座標の揺れ。穴は 20px 間隔なので、これで取り違えは起きない。 */
const SAME_POINT_TOLERANCE = 0.5;

/**
 * 経路の縦の区間が**通り過ぎる**穴 (両端は含まない)。
 * 寄せた部品のピンがここに入ると、線がピンの上を走って挿さっているように見える。
 */
export function pathCorridor(path: readonly Point[], board: Board, layout: Layout): Address[] {
  const rows = layout.tiers.flatMap((_, index) =>
    HOLE_ROWS.map((row) => ({ row, tier: index + 1, y: layout.rowY(row, index + 1) })));
  const holes: Address[] = [];

  for (let index = 0; index + 1 < path.length; index += 1) {
    const [a, b] = [path[index]!, path[index + 1]!];
    if (Math.abs(a.x - b.x) > SAME_POINT_TOLERANCE) continue;

    const col = Math.round((a.x - layout.colX(1)) / layout.pitch) + 1;
    if (col < 1 || col > board.columns) continue;
    if (Math.abs(layout.colX(col) - a.x) > SAME_POINT_TOLERANCE) continue;

    const low = Math.min(a.y, b.y);
    const high = Math.max(a.y, b.y);
    for (const { row, tier, y } of rows) {
      if (y > low && y < high) holes.push(withTier({ kind: 'hole', row, col }, tier));
    }
  }

  return holes;
}
