import { DEFAULT_WIRE_WIDTH } from '../tex/generate.ts';
import type { SymbolPath } from './symbols.generated.ts';

/**
 * 取り出した記号の外枠を、図の線の太さに合わせる (52 の docs/185)。
 *
 * 記号の形 (点の座標) は線の太さで変わらず、線の幅は図の線の太さとの比で控えてある。外枠だけは線の太さ 0.8 pt の
 * 図から読んだ数なので、そのままでは細い線の図で広すぎ、太い線の図で狭すぎる。TikZ は線を通る点から太さの半分だけ
 * 外まで数えるので、**縁が線の端で決まっている所だけ**、太さが変わったぶん縁を動かす (縁を決めている線の太さは縁ごとに違う)。
 * 弧のふくらみやアンカーで決まる縁は動かさない。
 */

type Box = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };

/** 取り出した箱の縁が線の端で決まっていると見なす差 (pt)。 */
const EDGE_MATCH = 0.05;

/** 線の通る点の端 (線の太さの半分まで)。弧は終点だけを数える。 */
export function strokeExtent(paths: readonly SymbolPath[], wire: number): Box {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const path of paths) {
    if (path.width === 0) continue;
    const half = (path.width * wire) / 2;
    for (const [name, ...args] of path.d) {
      const points = name === 'A'
        ? [args.slice(5, 7)]
        : Array.from({ length: Math.floor(args.length / 2) }, (_, index) => args.slice(index * 2, index * 2 + 2));
      for (const [x = 0, y = 0] of points) {
        left = Math.min(left, x - half);
        right = Math.max(right, x + half);
        top = Math.min(top, y - half);
        bottom = Math.max(bottom, y + half);
      }
    }
  }
  return { left, right, top, bottom };
}

/** 線の太さ `wire` の図での外枠。`box` は線の太さ 0.8 pt の図から読んだ外枠。 */
export function boxAtWidth<T extends Partial<Box>>(box: T, paths: readonly SymbolPath[], wire: number): T {
  if (wire === DEFAULT_WIRE_WIDTH) return box;
  const taken = strokeExtent(paths, DEFAULT_WIRE_WIDTH);
  const now = strokeExtent(paths, wire);
  const moved = (edge: keyof Box, value: number | undefined): number | undefined =>
    value !== undefined && Number.isFinite(taken[edge]) && Math.abs(value - taken[edge]) < EDGE_MATCH ? now[edge] : value;
  return Object.fromEntries(Object.entries(box).map(([edge, value]) => [edge, moved(edge as keyof Box, value as number | undefined)])) as T;
}
