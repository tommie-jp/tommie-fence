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

/** 線の端を、場所の中で見分ける名前。同じ部品の重なったピンは、つながっている (KiCad と同じ)。 */
const ownerOf = (end: Endpoint, key: string): string => (end.kind === 'pin' ? `${end.part}@${key}` : `@${key}`);

export function pinDotsOf(circuit: Circuit, placed: readonly PlacedWire[], spotOf: (address: Address) => Spot): readonly Spot[] {
  const isPoint = ({ points }: PlacedWire): boolean => points.every((point) => headingOf(points[0] ?? point, point) === null);
  // **場所が同じだけではつながっていない。** 長さの無い線で結んだ物だけを、1 つの点に数える。
  const roots = new Map<string, string>();
  const rootOf = (owner: string): string => {
    const next = roots.get(owner);
    return next === undefined ? owner : rootOf(next);
  };
  for (const { wire, points } of placed.filter(isPoint)) {
    const key = keyOf(...(points[0] ?? [0, 0]));
    const [a, b] = [rootOf(ownerOf(wire.from, key)), rootOf(ownerOf(wire.to, key))];
    if (a !== b) roots.set(a, b);
  }

  const arms = new Map<string, { readonly spot: Spot; readonly names: Set<string> }>();
  const armsAt = (owner: string, [x, y]: readonly [number, number]): Set<string> => {
    const root = rootOf(owner);
    const names = arms.get(root)?.names ?? new Set<string>();
    if (!arms.has(root)) arms.set(root, { spot: { x, y }, names });
    return names;
  };
  const ends = placed.flatMap(({ wire, points }) => {
    // 長さの無い区間 (曲がり角が端と重なる線) は、向きを持たないので落とす。
    const path = points.filter((point, index) => index === 0 || headingOf(points[index - 1] ?? point, point) !== null);
    const [first, last] = [path[0], path.at(-1)];
    if (first === undefined || last === undefined) return [];
    return [{ end: wire.from, at: first, next: path[1] }, { end: wire.to, at: last, next: path.at(-2) }]
      .map((one) => ({ ...one, owner: ownerOf(one.end, keyOf(...one.at)) }));
  });
  // ピンのある点だけを見る (番地だけの分岐は `cellsOf` が数える)。
  for (const { end, at, owner } of ends) if (end.kind === 'pin') armsAt(owner, at).add(`${end.part}.${end.pin}`);
  const hasPin = (owner: string): boolean => arms.has(rootOf(owner));
  for (const { at, next, owner } of ends) {
    const heading = next === undefined ? null : headingOf(at, next);
    if (heading !== null && hasPin(owner)) armsAt(owner, at).add(heading);
  }
  for (const part of circuit.parts) {
    const cells = part.kind === 'two-terminal' ? [part.from, part.to] : part.kind === 'one-terminal' ? [part.at] : [];
    for (const { x, y } of cells.map(spotOf)) if (hasPin(`@${keyOf(x, y)}`)) armsAt(`@${keyOf(x, y)}`, [x, y]).add(part.id);
  }
  return [...arms.values()].filter(({ names }) => names.size >= JUNCTION_ENDS).map(({ spot }) => spot);
}
