import type { NetId } from './solve.ts';

/**
 * ユニバーサル基板の線の道を探す。穴の格子の上を縦横だけに進み、**ほかのネットの穴・曲がり角・部品の胴は通らない**。
 * ほかの線とは、まっすぐ直角に渡るときだけ交わってよい (高く付ける)。ネットごとに、つないだ所から近いピンへ枝を伸ばす。
 */
export type Cell = { readonly row: number; readonly col: number };
export type Terminal = Cell & { readonly net: NetId };
/** 部品の胴の占める穴 (両端を含む)。 */
export type Body = { readonly top: number; readonly left: number; readonly bottom: number; readonly right: number };
export type Grid = { readonly rows: number; readonly cols: number };
export type Run = { readonly net: NetId; readonly from: Cell; readonly to: Cell };
export type Routed = { readonly cost: number; readonly paths: ReadonlyMap<NetId, readonly (readonly number[])[]>; readonly crossings: number };

const STEP = 2;
const TURN = 3;
/** 部品のすぐ脇。名札が出るので、空いていれば離れて通る。 */
const NEAR = 2;
const CROSS = 60;
const STUCK = 400;

/** 小さい整数の点数だけを扱う、番号の束で引く待ち行列。 */
const BUCKETS = 256;

export function route(grid: Grid, terminals: readonly Terminal[], bodies: readonly Body[], order: readonly NetId[]): Routed {
  const width = grid.cols + 2;
  const size = width * (grid.rows + 2);
  const at = (row: number, col: number): number => row * width + col;
  /** 0 = 空き、-1 = 胴、n + 1 = ネット n のピン。 */
  const pinned = new Int16Array(size);
  const inside = new Int16Array(size);
  const near = new Uint8Array(size);
  /** 横に通る線・縦に通る線・曲がり角や端の、ネット + 1。 */
  const lanes = [new Int16Array(size), new Int16Array(size)] as const;
  const nodes = new Int16Array(size);
  for (let row = 0; row < grid.rows + 2; row += 1) {
    for (let col = 0; col < width; col += 1) if (row === 0 || col === 0 || row > grid.rows || col > grid.cols) pinned[at(row, col)] = -1;
  }
  bodies.forEach(({ top, left, bottom, right }, index) => {
    for (let row = Math.max(0, top - 1); row <= Math.min(grid.rows + 1, bottom + 1); row += 1) {
      for (let col = Math.max(0, left - 1); col <= Math.min(grid.cols + 1, right + 1); col += 1) {
        const isBody = row >= top && row <= bottom && col >= left && col <= right;
        if (!isBody) near[at(row, col)] = NEAR;
        else [pinned[at(row, col)], inside[at(row, col)]] = [-1, index + 1];
      }
    }
  });
  for (const { row, col, net } of terminals) pinned[at(row, col)] = net + 1;

  const paths = new Map<NetId, number[][]>();
  const steps = [1, -1, width, -width] as const;
  const distance = new Int32Array(size * 2);
  const before = new Int32Array(size * 2);
  const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  let cost = 0;
  let crossings = 0;

  for (const net of order) {
    const own = net + 1;
    const goals = new Set(terminals.filter((terminal) => terminal.net === net).map(({ row, col }) => at(row, col)));
    const first = goals.values().next().value;
    if (first === undefined) continue;
    goals.delete(first);
    const tree = new Set([first]);
    const found: number[][] = [];
    while (goals.size > 0) {
      distance.fill(-1);
      for (const bucket of buckets) bucket.length = 0;
      const push = (state: number, total: number, from: number): void => {
        if (distance[state] !== -1 && distance[state]! <= total) return;
        distance[state] = total;
        before[state] = from;
        buckets[total % BUCKETS]!.push(state);
      };
      let waiting = 0;
      // ほかのネットと交わっている穴からは枝を出さない (そこでつながって見える)。
      for (const cell of tree) {
        if ([lanes[0], lanes[1]].some((lane) => lane[cell] !== 0 && lane[cell] !== own)) continue;
        push(cell * 2, 0, -1);
        push(cell * 2 + 1, 0, -1);
      }
      let end = -1;
      for (let total = 0; waiting < BUCKETS && end < 0; total += 1) {
        const bucket = buckets[total % BUCKETS]!;
        waiting = bucket.length === 0 ? waiting + 1 : 0;
        while (bucket.length > 0) {
          const state = bucket.pop()!;
          if (distance[state] !== total) continue;
          const cell = state >> 1;
          if (goals.has(cell)) {
            end = state;
            break;
          }
          const isStart = total === 0;
          const other = lanes[0][cell] !== 0 && lanes[0][cell] !== own ? 1 : lanes[1][cell] !== 0 && lanes[1][cell] !== own ? 1 : 0;
          for (const [index, step] of steps.entries()) {
            const axis = index < 2 ? 0 : 1;
            const turns = !isStart && axis !== (state & 1);
            // 交わっている穴では曲がらない。
            if (turns && other === 1) continue;
            const next = cell + step;
            if (pinned[next] !== 0 && pinned[next] !== own) continue;
            // 胴の中 (IC の下・部品の下) は、ピンどうしでも通らない。
            if (inside[cell] !== 0 && inside[cell] === inside[next]) continue;
            if (nodes[next] !== 0 && nodes[next] !== own) continue;
            const along = lanes[axis]![next]!;
            if (along !== 0 && along !== own) continue;
            const across = lanes[1 - axis]![next]!;
            const crosses = across !== 0 && across !== own;
            push(next * 2 + axis, total + STEP + near[next]! + (turns ? TURN : 0) + (crosses ? CROSS : 0), state);
          }
        }
      }
      if (end < 0) {
        cost += STUCK * goals.size;
        break;
      }
      cost += distance[end]!;
      const path: number[] = [];
      for (let state = end; state !== -1; state = before[state]!) if (path.at(-1) !== state >> 1) path.push(state >> 1);
      path.forEach((cell, index) => {
        tree.add(cell);
        const [last, next] = [path[index - 1], path[index + 1]];
        for (const neighbour of [last, next]) if (neighbour !== undefined) {
          const axis = Math.abs(neighbour - cell) === 1 ? 0 : 1;
          const across = lanes[1 - axis]![cell]!;
          if (across !== 0 && across !== own && neighbour === next) crossings += 1;
          lanes[axis]![cell] = own;
        }
        const isBend = last === undefined || next === undefined || last - cell !== cell - next;
        if (isBend) nodes[cell] = own;
      });
      found.push(path);
      goals.delete(end >> 1);
      for (const cell of path) goals.delete(cell);
    }
    paths.set(net, found);
  }
  return { cost, paths, crossings };
}

/** 道を、曲がり角・枝分かれ・ピンで切った、まっすぐな線にする。 */
export function runsOf(grid: Grid, terminals: readonly Terminal[], { paths }: Routed): Run[] {
  const width = grid.cols + 2;
  const cellOf = (cell: number): Cell => ({ row: Math.floor(cell / width), col: cell % width });
  return [...paths].flatMap(([net, found]) => {
    const links = new Map<number, Set<number>>();
    const link = (from: number, to: number): void => {
      links.set(from, (links.get(from) ?? new Set()).add(to));
    };
    for (const path of found) path.slice(1).forEach((cell, index) => {
      link(cell, path[index]!);
      link(path[index]!, cell);
    });
    const pins = new Set(terminals.filter((terminal) => terminal.net === net).map(({ row, col }) => row * width + col));
    const isBreak = (cell: number): boolean => {
      const ends = [...links.get(cell)!];
      return pins.has(cell) || ends.length !== 2 || ends[0]! + ends[1]! !== cell * 2;
    };
    const runs: Run[] = [];
    for (const cell of [...links.keys()].filter(isBreak)) for (const next of links.get(cell)!) {
      const step = next - cell;
      let end = next;
      while (!isBreak(end)) end += step;
      // 両端から 1 回ずつ見つかるので、片方だけを残す。
      if (cell < end) runs.push({ net, from: cellOf(cell), to: cellOf(end) });
    }
    return runs;
  });
}
