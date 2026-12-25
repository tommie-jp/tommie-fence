import { fenceError, safeToken } from '../errors.ts';
import { hiddenKicadAnchors } from '../kicadPart.ts';
import { LIMITS } from '../limits.ts';
import { cellOf, nameOfEndpoint } from '../types.ts';
import type { Endpoint, FenceError, PartSpec, StyleSpec, WireSpec } from '../types.ts';
import { formatAddress } from './address.ts';
import type { Address } from './address.ts';
import { endpointsOf } from './circuit.ts';
import type { Circuit } from './circuit.ts';
import { wiringOf } from './nets.ts';
import type { Wiring } from './nets.ts';
import { pinPlacesOnGrid } from './pinCells.ts';
import type { PinPlace } from './pinCells.ts';
import { TOUCHING } from './pinTouch.ts';
import { bentPoints } from './wirePath.ts';
import type { PathPoint } from './wirePath.ts';

/**
 * **線が、つながっていない相手に触れて見える所。**
 *
 * 多端子のピンは名前で指した線だけがつながり、ピンへ行く線の途中には何もつながらない (`nets.ts`)。図では触れて
 * 見えるのにネットリストでは切れているので、図を目で見ても気づけない。見るのは 2 つ:
 *
 * - 線が、ほかのネットのピンの先を通る (隣のピンへ曲げた線の横の区間が、手前のピンの先をなぞる形)
 * - 線の途中に、つながらない端が乗る (ピンへ行く線に、T 字のつもりで当てた形)
 *
 * 十字に横切るだけの所は数えない (回路図の約束どおり、つながらないと読める)。
 *
 * **ピンの位置は描き手と同じ数え方** (`pinPlacesOnGrid`) なので、箱の幅や向きが変わっても図とずれない。
 */

/** 1 件の中で名指すピンの数。 */
const PINS_SHOWN = 4;

type Box = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
type Placed = { readonly part: PartSpec; readonly pins: readonly PinPlace[]; readonly box: Box };
type Path = { readonly wire: WireSpec; readonly points: readonly PathPoint[]; readonly box: Box; readonly root: string };
/** ほかの線に乗りうる端。 */
type Tip = { readonly at: PathPoint; readonly shown: string; readonly root: string };

export function unjoinedWireTouches(circuit: Circuit, style: StyleSpec): readonly FenceError[] {
  if (circuit.wires.length === 0) return [];
  const placed = circuit.parts.map((part): Placed => { const pins = pinPlacesOnGrid(part, style); return { part, pins, box: boxOf(pins.map(spotOfPin)) }; });
  const wiring = wiringOf(circuit);
  const paths = pathsOf(circuit, placed, wiring);
  const isOnPin = (at: PathPoint): boolean => placed.some(({ pins, box }) => isInside(at, box) && pins.some((pin) => distance(spotOfPin(pin), at) <= TOUCHING));
  // ピンの場所に来た端は `pinTouch.ts` が言うので、ここでは重ねて言わない。
  const tips = tipsOf(circuit, wiring).filter(({ at }) => !isOnPin(at));
  return paths.flatMap((path) => [...pinsUnder(path, placed, wiring), ...tipUnder(path, tips)]);
}

/** 点を囲む箱。線の数 × ピンの数を全部くらべると、大きい図で遅いので、先にこれで振り落とす。 */
function boxOf(points: readonly PathPoint[]): Box {
  return points.reduce((box, { x, y }) => ({ left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y), bottom: Math.max(box.bottom, y) }),
    { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
}
const isInside = ({ x, y }: PathPoint, { left, right, top, bottom }: Box): boolean =>
  x >= left - TOUCHING && x <= right + TOUCHING && y >= top - TOUCHING && y <= bottom + TOUCHING;
const isApart = (one: Box, other: Box): boolean =>
  one.left > other.right + TOUCHING || other.left > one.right + TOUCHING || one.top > other.bottom + TOUCHING || other.top > one.bottom + TOUCHING;

/** 番地は 0 始まり、ピンの置き場所は番地の綴りと同じ 1 始まり。綴りの目盛りにそろえる。 */
const spotOfCell = ({ col, row }: Address): PathPoint => ({ x: col + 1, y: row + 1 });
const spotOfPin = ({ col, row }: PinPlace): PathPoint => ({ x: col, y: row });

/** 線ごとの折れ線。端の位置が分からない線 (置き場所を数えられない部品のピン) は見ない。 */
function pathsOf(circuit: Circuit, placed: readonly Placed[], { rootOf }: Wiring): readonly Path[] {
  const spots = new Map<string, PathPoint>(placed.flatMap(({ part, pins }) => pins.map((pin) => [`${part.id}.${pin.anchor}`, spotOfPin(pin)] as const)));
  const spotOf = (end: Endpoint): PathPoint | null => {
    const cell = cellOf(end);
    return cell === null ? spots.get(nameOfEndpoint(end)) ?? null : spotOfCell(cell);
  };
  return circuit.wires.flatMap((wire) => {
    const [from, to] = [spotOf(wire.from), spotOf(wire.to)];
    if (from === null || to === null) return [];
    const points = bentPoints(wire, from, to);
    return [{ wire, points, box: boxOf(points), root: rootOf(nameOfEndpoint(wire.from)) }];
  });
}

/** 部品と配線の端のうち、番地で書いた物。 */
function tipsOf(circuit: Circuit, { rootOf }: Wiring): readonly Tip[] {
  return endpointsOf(circuit).map((cell) => ({ at: spotOfCell(cell), shown: formatAddress(cell), root: rootOf(formatAddress(cell)) }));
}

/** 線が先を通っている、つながっていないピン。**線と部品の組ごとに 1 件**。 */
function pinsUnder({ wire, points, root, box: around }: Path, placed: readonly Placed[], { rootOf }: Wiring): readonly FenceError[] {
  return placed.flatMap(({ part, pins, box }) => {
    if (isApart(around, box)) return [];
    // 同じ場所に重なったピンは、どれか 1 本につながっていれば足りる。
    const isJoined = (pin: PinPlace): boolean => pins.some((other) =>
      distance(spotOfPin(other), spotOfPin(pin)) <= TOUCHING && rootOf(`${part.id}.${other.anchor}`) === root);
    // KiCad の記号が見せないピンは、図に無いので触れて見えない。
    const hidden = hiddenKicadAnchors(part.id, part.kind === 'multi-terminal' ? part.value : null);
    const under = pins.filter((pin) => !hidden.has(pin.anchor) && isPassing(spotOfPin(pin), points) && !isJoined(pin));
    // 重なったピン (同じ番地) は、先の 1 本だけを名指す。
    const spots = under.map((pin) => ({ pin, at: spelled(spotOfPin(pin)) }));
    const named = spots.filter(({ at }, index) => spots.findIndex((one) => one.at === at) === index);
    if (named.length === 0) return [];
    const list = named.slice(0, PINS_SHOWN).map(({ at, pin }) => `${safeToken(pin.name)} (${at})`).join('、');
    const rest = named.length > PINS_SHOWN ? ` ほか ${named.length - PINS_SHOWN} 本` : '';
    return [fenceError(
      `この線は、つながっていない ${safeToken(part.id)} のピン ${list}${rest} の先を通っています`
      + ' (図ではつながって見えます。つながないなら線を別の行か列へ回し、つなぐなら配線にピンの名前を書きます)',
      wire.line,
    )];
  });
}

/** 線の途中に乗っている、つながっていない端。**線ごとに 1 件**。 */
function tipUnder({ wire, points, root, box }: Path, tips: readonly Tip[]): readonly FenceError[] {
  const tip = tips.find((one) => one.root !== root && isInside(one.at, box) && isPassing(one.at, points));
  return tip === undefined ? [] : [fenceError(
    `${tip.shown} はこの線の上に見えますが、つながりません (つなぐなら、そこを通る番地で配線を分けます。つながないなら離します)`,
    wire.line,
  )];
}

const rounded = (value: number): number => Number(value.toFixed(LIMITS.addressDecimals));
const spelled = ({ x, y }: PathPoint): string => `${rounded(x)},${rounded(y)}`;
const distance = (a: PathPoint, b: PathPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 点が折れ線に乗っているか。**その線の両端は除く** (端どうしが会う所は、番地が同じならつながっている)。 */
function isPassing(point: PathPoint, points: readonly PathPoint[]): boolean {
  const [first, last] = [points[0], points[points.length - 1]];
  if (first === undefined || last === undefined || distance(point, first) <= TOUCHING || distance(point, last) <= TOUCHING) return false;
  return points.slice(1).some((to, index) => distanceToLine(point, points[index]!, to) <= TOUCHING);
}

function distanceToLine(point: PathPoint, from: PathPoint, to: PathPoint): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = dx * dx + dy * dy;
  if (length === 0) return distance(point, from);
  const along = Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length));
  return distance(point, { x: from.x + along * dx, y: from.y + along * dy });
}
