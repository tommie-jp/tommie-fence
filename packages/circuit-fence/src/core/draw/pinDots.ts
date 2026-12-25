import type { Address } from '../model/address.ts';
import type { Circuit } from '../model/circuit.ts';
import type { Endpoint, WireSpec } from '../types.ts';
import { JUNCTION_ENDS } from './layout.ts';

/**
 * 部品のピンの所の分岐。番地の分岐は `layout.ts` の `cellsOf` が数えるが、ピン (`U1.out`) の場所は
 * 部品を置いてみないと決まらないので、**描いた座標**で数える。
 *
 * 1 つの点から出る向きの数で見る: ピンの足 1 本 + 線の出る向き。3 つ以上で黒丸。同じ向きに重なる線は 1 本に見えるので 1 つ。
 */
export type Spot = { readonly x: number; readonly y: number };
export type PlacedWire = { readonly wire: WireSpec; readonly points: readonly (readonly [number, number])[] };

const keyOf = (x: number, y: number): string => `${Math.round(x * 20)},${Math.round(y * 20)}`;

/** `from` から `to` への向き (度)。同じ場所なら null。 */
function headingOf([fromX, fromY]: readonly [number, number], [toX, toY]: readonly [number, number]): string | null {
  if (keyOf(fromX, fromY) === keyOf(toX, toY)) return null;
  return String((Math.round(Math.atan2(toY - fromY, toX - fromX) * (180 / Math.PI)) + 360) % 360);
}

export function pinDotsOf(circuit: Circuit, placed: readonly PlacedWire[], spotOf: (address: Address) => Spot): readonly Spot[] {
  const arms = new Map<string, { readonly spot: Spot; readonly names: Set<string> }>();
  const armsAt = ([x, y]: readonly [number, number]): Set<string> => {
    const key = keyOf(x, y);
    const names = arms.get(key)?.names ?? new Set<string>();
    if (!arms.has(key)) arms.set(key, { spot: { x, y }, names });
    return names;
  };
  const ends = placed.flatMap(({ wire, points }) => {
    // 長さの無い区間 (曲がり角が端と重なる線) は、向きを持たないので落とす。
    const path = points.filter((point, index) => index === 0 || headingOf(points[index - 1] ?? point, point) !== null);
    const [first, last] = [path[0], path.at(-1)];
    if (first === undefined || last === undefined) return [];
    return [{ end: wire.from, at: first, next: path[1] }, { end: wire.to, at: last, next: path.at(-2) }];
  });
  // ピンのある点だけを見る。
  for (const { end, at } of ends) if (end.kind === 'pin') armsAt(at).add(`${end.part}.${end.pin}`);
  // 番地で書いた線と部品は、長さの無い線でピンにつないであるときだけ同じ点に数える (場所が同じだけではつながっていない)。
  const joined = new Set(placed.filter(({ points }) => points.every((point) => headingOf(points[0] ?? point, point) === null)).map(({ points }) => keyOf(...(points[0] ?? [0, 0]))));
  const counts = (end: Endpoint, key: string): boolean => arms.has(key) && (end.kind === 'pin' || joined.has(key));
  for (const { end, at, next } of ends) {
    const heading = next === undefined ? null : headingOf(at, next);
    if (heading !== null && counts(end, keyOf(...at))) armsAt(at).add(heading);
  }
  for (const part of circuit.parts) {
    const cells = part.kind === 'two-terminal' ? [part.from, part.to] : part.kind === 'one-terminal' ? [part.at] : [];
    for (const { x, y } of cells.map(spotOf)) if (joined.has(keyOf(x, y)) && arms.has(keyOf(x, y))) armsAt([x, y]).add(part.id);
  }
  return [...arms.values()].filter(({ names }) => names.size >= JUNCTION_ENDS).map(({ spot }) => spot);
}
