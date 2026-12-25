import type { Address } from '../model/address.ts';
import type { Circuit } from '../model/circuit.ts';
import { wiringOf } from '../model/nets.ts';
import { partTypeOf, pinPlaces } from '../parts.ts';
import type { PinSide } from '../parts.ts';
import { nameOfEndpoint } from '../types.ts';
import type { WireSpec } from '../types.ts';

/**
 * 分岐の黒丸を打つ場所。
 *
 * **図に見えている線で数える。** 書いた番地に集まる端の数では数えない — 線は曲がった先で、同じネットの別の線や
 * 部品のリードに重なって進むことがあり、そのとき目に見える分かれ目 (T 字) は書いた番地ではなく、重なりの始まる所にある。
 *
 * 1 つの点から、同じネットの物が何方向へ出ているかを数え、3 つ以上で打つ。同じ向きに重なる線は 1 本に見えるので 1 つ。
 * **別のネットの線は数えない** (交わって見えるだけの所に打つと、つながって読める)。
 */
export type Spot = { readonly x: number; readonly y: number };
type Point = readonly [number, number];
export type PlacedWire = { readonly wire: WireSpec; readonly points: readonly Point[] };
/** 2 端子部品の、端から記号までの線。`cell` は端の番地。 */
export type PlacedLead = { readonly cell: Address; readonly from: Spot; readonly to: Spot };

/** 黒丸を打つ、出ている向きの数。2 つは通過か曲がりなので打たない (打つと線がただ太って見える)。 */
const BRANCH_ARMS = 3;
/** 同じ場所と見なす隔たり (pt)。番地を丸めた誤差より粗く、線の太さ (0.8 pt) より細かい。 */
const TOUCH = 0.3;
/**
 * 点の周りの、向きを数える円の半径 (pt)。黒丸の大きさにほぼ等しい。**この円を横切る所を数える**ので、番地の丸めで
 * 1 pt だけ行き過ぎて戻る線のように、黒丸に隠れて見えない短い出っ張りは数えない。
 */
const RING = 2;
/** 円の上で、同じ向きの線と見なす隔たり (pt)。角度にして 6 度ほど — 狭い角度で分かれる斜めの線は、別の向きに数える。 */
const ONE_LINE = 0.2;

/** `inner` は、`to` が記号の胴の側の端。線の端ではないので、黒丸の候補にしない。 */
type Segment = { readonly net: string; readonly from: Point; readonly to: Point; readonly inner?: true };
/** 記号の端子が 1 点につながる所 (グラウンド・電源・端子の丸など)。どちらへ出るかは問わず、1 つの向きに数える。 */
type Stub = { readonly net: string; readonly at: Point; readonly name: string };

/** 多端子部品のピンの先から胴までの線と見なす長さ (pt)。IC の箱の短い線 (0.4 cm) より短く取る。 */
const PIN_LENGTH = 8;

/** ピンの出ている辺 → ピンの先から胴へ向かう向き (y は上が +)。 */
const INWARD: Readonly<Record<PinSide, Point>> = { left: [1, 0], right: [-1, 0], top: [0, -1], bottom: [0, 1] };

const distance = ([ax, ay]: Point, [bx, by]: Point): number => Math.hypot(ax - bx, ay - by);
const isIn = (values: readonly Point[], point: Point, reach: number): boolean => values.some((other) => distance(other, point) <= reach);
const distinct = (points: readonly Point[], reach: number): readonly Point[] =>
  points.reduce<readonly Point[]>((kept, point) => (isIn(kept, point, reach) ? kept : [...kept, point]), []);

/** 点の周りの円を、線分が横切る所。 */
function crossingsOf([cx, cy]: Point, { from, to }: Segment): readonly Point[] {
  const length = distance(from, to);
  const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const along = (cx - from[0]) * dx + (cy - from[1]) * dy;
  const off = Math.hypot(from[0] + along * dx - cx, from[1] + along * dy - cy);
  if (off >= RING) return [];
  const half = Math.sqrt(RING * RING - off * off);
  return [along - half, along + half].filter((t) => t >= 0 && t <= length).map((t): Point => [from[0] + t * dx, from[1] + t * dy]);
}

/** その点から、いくつの向きに物が出ているか。 */
function armsAt(point: Point, segments: readonly Segment[], stubs: readonly Stub[]): number {
  const crossings = segments.flatMap((segment) => crossingsOf(point, segment));
  const names = new Set(stubs.filter(({ at }) => distance(at, point) <= TOUCH).map(({ name }) => name));
  return distinct(crossings, ONE_LINE).length + names.size;
}

/** 多端子部品のピン → 先から胴へ向かう向き。辺の分からないピンは入らない。 */
const inwardsOf = (circuit: Circuit): ReadonlyMap<string, Point> => new Map(circuit.parts.flatMap((part) => {
  const type = part.kind === 'multi-terminal' ? partTypeOf(part) : null;
  if (part.kind !== 'multi-terminal' || type === null) return [];
  return pinPlaces(type, part.turn).map(({ anchor, side }) => [nameOfEndpoint({ kind: 'pin', part: part.id, pin: anchor }), INWARD[side]] as const);
}));

export function branchDotsOf(circuit: Circuit, wires: readonly PlacedWire[], leads: readonly PlacedLead[], spotOf: (address: Address) => Spot): readonly Spot[] {
  const { rootOf } = wiringOf(circuit);
  const inwards = inwardsOf(circuit);
  const netOfCell = (address: Address): string => rootOf(nameOfEndpoint({ kind: 'cell', address }));
  const pins = wires.flatMap(({ wire, points }) => [{ end: wire.from, at: points[0] }, { end: wire.to, at: points.at(-1) }])
    .flatMap(({ end, at }) => (end.kind === 'pin' && at !== undefined
      ? [{ net: rootOf(nameOfEndpoint(end)), at, name: end.part, inward: inwards.get(nameOfEndpoint(end)) }] : []));

  const segments = [
    ...wires.flatMap(({ wire, points }): readonly Segment[] => {
      const net = rootOf(nameOfEndpoint(wire.from));
      return points.slice(1).map((to, index) => ({ net, from: points[index] ?? to, to }));
    }),
    ...leads.map(({ cell, from, to }): Segment => ({ net: netOfCell(cell), from: [from.x, from.y], to: [to.x, to.y], inner: true })),
    ...pins.flatMap(({ net, at, inward }): readonly Segment[] =>
      (inward === undefined ? [] : [{ net, from: at, to: [at[0] + inward[0] * PIN_LENGTH, at[1] + inward[1] * PIN_LENGTH], inner: true }])),
  ].filter(({ from, to }) => distance(from, to) > TOUCH);

  const stubs = [
    ...circuit.parts.flatMap((part): readonly Stub[] => {
      if (part.kind !== 'one-terminal') return [];
      const { x, y } = spotOf(part.at);
      return [{ net: netOfCell(part.at), at: [x, y], name: part.id }];
    }),
    ...pins.filter(({ inward }) => inward === undefined),
  ];

  return [...new Set([...segments, ...stubs].map(({ net }) => net))].flatMap((net) => {
    const [lines, ends] = [segments.filter((one) => one.net === net), stubs.filter((one) => one.net === net)];
    const branches = distinct([...lines.flatMap(({ from, to, inner }) => (inner === true ? [from] : [from, to])), ...ends.map(({ at }) => at)], TOUCH)
      .map((point) => ({ point, arms: armsAt(point, lines, ends) }))
      .filter(({ arms }) => arms >= BRANCH_ARMS);
    // 隣り合って重なる黒丸は 1 つにする。向きの多いほう (本当の分かれ目) を残す。
    const ranked = [...branches].sort((a, b) => b.arms - a.arms).map(({ point }) => point);
    return distinct(ranked, RING).map(([x, y]) => ({ x, y }));
  });
}
