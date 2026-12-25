import { fenceError, safeToken } from '../errors.ts';
import { DEFAULT_STANDARD } from '../draw/drawCircuit.ts';
import { DEFAULT_WIRE_WIDTH } from '../draw/layout.ts';
import { kicadStepOf } from '../kicadPart.ts';
import { DEFAULT_PITCH, formatAddress } from '../model/address.ts';
import type { Address, WireOperator } from '../model/address.ts';
import { wireContacts } from '../model/circuit.ts';
import type { Circuit } from '../model/circuit.ts';
import { wiringOf } from '../model/nets.ts';
import { cellOf, nameOfEndpoint } from '../types.ts';
import type { Endpoint, FenceError, OneTerminalPart, StyleSpec, WireSpec } from '../types.ts';
import type { OutLabel, OutSheet, OutSymbol } from './outSheet.ts';
import { boxNames, nodeOf, placeParts } from './placeParts.ts';
import type { Ground, OutPin } from './placeParts.ts';
import { POWER_LIBRARY, powerSymbolText } from './powerSymbol.ts';
import type { PowerShape } from './powerSymbol.ts';
import { spotKey } from './sheet.ts';
import type { Mm } from './sheet.ts';
import { kicadTurnOf } from './units.ts';

/** 検証を通った図を、KiCad の図面の中間の形にする (52 の docs/215)。 */

/** フェンスの ID → KiCad の名前とユニット (`U1A` → `U1` の 1)。`pins` はフェンスのピンの名前 → KiCad のピンの番号、`libId` `value` は使った記号と、値の欄の字。 */
export type KicadRefs = ReadonlyMap<string, { readonly reference: string; readonly unit: number; readonly libId: string; readonly value: string; readonly pins: ReadonlyMap<string, string> }>;

/** つながりを確かめる端。`root` はフェンスの図でのまとまり。 */
export type CheckedEnd = { readonly name: string; readonly at: Mm; readonly root: string; readonly isPin: boolean };

export type FromCircuit = {
  readonly sheet: OutSheet;
  readonly refs: KicadRefs;
  readonly ends: readonly CheckedEnd[];
  /** 線の無い、隠れた電源のピン。KiCad が名前でつなぐ。 */
  readonly loose: readonly { readonly name: string; readonly net: string }[];
};
export type FromCircuitResult = { readonly ok: true; readonly value: FromCircuit } | { readonly ok: false; readonly errors: readonly FenceError[] };

/** 図の左と上に空ける番地の数。 */
const MARGIN_CELLS = 4;
/** KiCad の字 1 文字の幅の見積もり (mm)。 */
const CHAR = 1.1;
const POWER: Readonly<Record<string, PowerShape>> = { ground: 'GND', vcc: 'VCC', vee: 'VEE' };

const round = (value: number): number => Math.round(value * 1e4) / 1e4;
/** 線の途中に乗っているか。斜めの線では、0.1 µm に丸めた分だけ線から外れる。 */
const NEAR_MM = 1e-3;
function isAlong([a, b]: readonly [Mm, Mm], p: Mm): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy);
  if (length < NEAR_MM) return false;
  const [ex, ey] = [p[0] - a[0], p[1] - a[1]];
  const along = (ex * dx + ey * dy) / length;
  return Math.abs(ex * dy - ey * dx) / length < NEAR_MM && along > NEAR_MM && along < length - NEAR_MM;
}

const cornerOf = (operator: WireOperator, from: Mm, to: Mm): Mm | null => (operator === '--' ? null : operator === '-|' ? [to[0], from[1]] : [from[0], to[1]]);

type Cut = { readonly at: Mm; readonly root: string };
/** ほかのネットの名札か丸が、線の途中に乗るか。 */
const isCut = (cuts: readonly Cut[], leg: readonly [Mm, Mm], root: string): boolean => cuts.some((cut) => cut.root !== root && isAlong(leg, cut.at));

/** 線の途中をつなぐ所: 名札と、端が 3 つ以上集まって丸の付く所。線の途中に来た端 (`contacts`) では、その線の切れ目も 2 つに数える。 */
function cutsOf(wires: readonly Route[], ends: readonly Cut[], labels: readonly Cut[], contacts: readonly Cut[]): readonly Cut[] {
  const crowd = new Map<string, Cut & { readonly count: number }>();
  for (const { at, root } of [...ends, ...wires.flatMap(({ from, to, root: own }) => [from, to].map((one) => ({ at: one, root: own }))), ...contacts, ...contacts]) {
    crowd.set(spotKey(at), { at, root, count: (crowd.get(spotKey(at))?.count ?? 0) + 1 });
  }
  return [...labels, ...[...crowd.values()].filter(({ count }) => count >= 3)];
}

type Route = { readonly wire: WireSpec; readonly from: Mm; readonly to: Mm; readonly root: string };
/**
 * 線の折れ方を決める。**ピンへ折れる線の角は、フェンスでは何にもつながらないが、KiCad では、同じ場所に来た端とつながる。**
 * 線の途中に来た名札と丸 (`cuts`) も、KiCad ではその線とつながる。
 * ほかのネットに当たるときは反対に折り、それも当たるなら線を引かず (null)、両端を同じ名前の名札でつなぐ。
 */
function routesOf(wires: readonly Route[], ends: readonly { readonly at: Mm; readonly root: string }[], cuts: readonly Cut[]): readonly (Route & { readonly operator: WireOperator | null })[] {
  const roots = new Map<string, Set<string>>();
  const hold = (at: Mm, root: string): void => { roots.set(spotKey(at), (roots.get(spotKey(at)) ?? new Set()).add(root)); };
  for (const { at, root } of ends) hold(at, root);
  for (const { from, to, root } of wires) for (const at of [from, to]) hold(at, root);
  // 番地どうしの線の角は、フェンスでもつながるので動かせない。先に場所を取る。
  const isFixed = ({ wire }: Route): boolean => wire.from.kind === 'cell' && wire.to.kind === 'cell';
  for (const route of wires) {
    const corner = isFixed(route) ? cornerOf(route.wire.operator, route.from, route.to) : null;
    if (corner !== null) hold(corner, route.root);
  }
  return wires.map((route) => {
    const { wire, from, to, root } = route;
    const isClear = (operator: WireOperator): boolean => {
      const corner = cornerOf(operator, from, to);
      const legs: readonly (readonly [Mm, Mm])[] = corner === null ? [[from, to]] : [[from, corner], [corner, to]];
      if (legs.some((leg) => isCut(cuts, leg, root))) return false;
      return corner === null || [...roots.get(spotKey(corner)) ?? []].every((one) => one === root);
    };
    if (isFixed(route)) return { ...route, operator: wire.operator };
    const operators: readonly WireOperator[] = wire.operator === '--' ? ['--'] : wire.operator === '-|' ? ['-|', '|-'] : ['|-', '-|'];
    const operator = operators.find(isClear) ?? null;
    const corner = operator === null ? null : cornerOf(operator, from, to);
    if (corner !== null) hold(corner, root);
    return { ...route, operator };
  });
}

/** 線の両端 (と曲がり角) を順に並べ、途中に乗る端で切る。 */
function stepsOf(operator: WireOperator, from: Mm, to: Mm, contacts: readonly Mm[]): readonly (readonly [Mm, Mm])[] {
  const corner = cornerOf(operator, from, to);
  const stops: readonly Mm[] = [from, ...(corner === null ? [] : [corner]), to];
  return stops.slice(1).flatMap((end, index) => {
    const start = stops[index] ?? end;
    const reach = (at: Mm): number => Math.hypot(at[0] - start[0], at[1] - start[1]);
    const on = contacts.filter((at) => isAlong([start, end], at)).sort((a, b) => reach(a) - reach(b));
    const path = [start, ...on, end];
    return path.slice(1).map((next, step) => [path[step] ?? next, next] as const).filter(([a, b]) => spotKey(a) !== spotKey(b));
  });
}

/** 線の 3 つ以上集まる所に丸を打つ。ピンと電源の印は 1 つに数え、名札は数えない。 */
function junctionsOf(wires: readonly (readonly [Mm, Mm])[], stems: readonly Mm[]): readonly Mm[] {
  const counts = new Map<string, { readonly at: Mm; readonly count: number }>();
  for (const at of [...wires.flat(), ...new Map(stems.map((one) => [spotKey(one), one])).values()]) {
    counts.set(spotKey(at), { at, count: (counts.get(spotKey(at))?.count ?? 0) + 1 });
  }
  return [...counts.values()].filter(({ count }) => count >= 3).map(({ at }) => at);
}

/** 線の 1 区切り。`isLinked` なら線を引かず、両端を同じ名前の名札でつなぐ。 */
type Leg = { readonly step: readonly [Mm, Mm]; readonly root: string; readonly isLinked: boolean };
const drawnSteps = (legs: readonly Leg[]): readonly (readonly [Mm, Mm])[] => [...new Map(legs.filter(({ isLinked }) => !isLinked).map(({ step }) => [step.map(spotKey).sort().join('|'), step])).values()];

/** ほかのネットの丸か名札の上を通る区切りを、名札に替える。替えると丸と名札の場所が変わるので、当たる線が無くなるまで繰り返す。 */
function linkedLegs(legs: readonly Leg[], stems: readonly Cut[], labels: readonly Cut[]): readonly Leg[] {
  const roots = new Map([...stems, ...legs.flatMap(({ step, root }) => step.map((at) => ({ at, root })))].map(({ at, root }) => [spotKey(at), root]));
  const cuts = [
    ...labels, ...legs.filter(({ isLinked }) => isLinked).flatMap(({ step, root }) => step.map((at) => ({ at, root }))),
    ...junctionsOf(drawnSteps(legs), stems.map(({ at }) => at)).map((at) => ({ at, root: roots.get(spotKey(at)) ?? '' })),
  ];
  const next = legs.map((leg) => (leg.isLinked || !isCut(cuts, leg.step, leg.root) ? leg : { ...leg, isLinked: true }));
  return next.every((leg, index) => leg === legs[index]) ? legs : linkedLegs(next, stems, labels);
}

/** 名札の字を、線の来ない側へ伸ばす。 */
function labelAngle(at: Mm, wires: readonly (readonly [Mm, Mm])[]): number {
  const taken = new Set(wires.flatMap(([a, b]) => {
    const other = spotKey(a) === spotKey(at) ? b : spotKey(b) === spotKey(at) ? a : null;
    if (other === null) return [];
    const [dx, dy] = [other[0] - at[0], other[1] - at[1]];
    return [Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 180) : (dy > 0 ? 270 : 90)];
  }));
  return [0, 180, 90, 270].find((angle) => taken.has((angle + 180) % 360) && !taken.has(angle)) ?? [0, 180, 90, 270].find((angle) => !taken.has(angle)) ?? 0;
}

/** 電源の印 1 つ。値の欄がネットの名前になる。 */
function powerSymbol(shape: PowerShape, at: Mm, reference: string, value: string, turn: { readonly angle: number; readonly mirror: 'x' | 'y' | null }): OutSymbol {
  // 印の先 (GND は 2.54 mm 下) の外側に字を置く。
  const reach = shape === 'GND' || shape === 'VEE' ? 4.1 : -4.1;
  const [dx, dy] = { 0: [0, reach], 90: [reach, 0], 180: [0, 0 - reach], 270: [0 - reach, 0] }[turn.angle] ?? [0, reach];
  const beside = dx === 0 ? 0 : Math.sign(dx ?? 0) * Math.max(0, (value.length * CHAR) / 2 - 0.6);
  return {
    libId: `${POWER_LIBRARY}:${shape}`, at, angle: turn.angle, mirror: turn.mirror, unit: 1,
    reference: { text: reference, at, angle: 0, isHidden: true },
    value: { text: value, at: [at[0] + (dx ?? 0) + beside, at[1] + (dy ?? 0)], angle: turn.angle % 180 === 0 ? 0 : 90, isHidden: shape === 'PWR_FLAG' },
  };
}

type Marks = { readonly signs: readonly (OneTerminalPart & { readonly shape: PowerShape; readonly net: string; readonly spot: Mm })[]; readonly ports: readonly { readonly part: OneTerminalPart; readonly spot: Mm; readonly text: string; readonly isGlobal: boolean }[] };

/** 電源の印と端子。電圧を書いた電源は、図と同じく `+5V` の名前になる。 */
function marksOf(circuit: Circuit, spotOf: (cell: Address) => Mm): Marks {
  const ones = circuit.parts.flatMap((part) => (part.kind === 'one-terminal' ? [part] : []));
  const rails = ones.filter(({ type }) => type === 'vcc' || type === 'vee');
  const netOf = (id: string): string => rails.find((one) => one.id === id && one.supply !== undefined)?.supply ?? id;
  const railIds = new Set(rails.map(({ id }) => id));
  return {
    signs: ones.flatMap((part) => {
      const shape = POWER[part.type];
      return shape === undefined ? [] : [{ ...part, shape, net: shape === 'GND' ? 'GND' : part.supply ?? netOf(part.id), spot: spotOf(part.at) }];
    }),
    ports: ones.filter(({ type }) => type === 'port').map((part) => ({ part, spot: spotOf(part.at), text: netOf(part.id), isGlobal: railIds.has(part.id) })),
  };
}

type EndPin = OutPin & { readonly isLoose: boolean; readonly isWired: boolean };
/**
 * 読み戻しのくらべに出ないピンの食い違い。
 * - 線の無い隠れた電源のピンは、KiCad が名前でつなぐ。同じ場所にほかの端があれば、それもそのネットに入ってしまう
 * - 種類が「つながない」のピンは、線を引いても KiCad ではつながらない
 */
function lostPin(pins: readonly EndPin[], marks: readonly { readonly name: string; readonly at: Mm }[]): string | null {
  const shut = pins.find(({ electrical, isWired }) => electrical === 'no_connect' && isWired);
  if (shut !== undefined) return `${safeToken(shut.name)} は、種類が「つながない」のピンなので、線を引いても KiCad ではつながりません。線を外します`;
  const here = new Map<string, { readonly name: string; readonly net: string | null }>();
  for (const { name, at } of marks) here.set(spotKey(at), { name, net: null });
  for (const pin of pins) if (!pin.isLoose && pin.electrical !== 'no_connect') here.set(spotKey(pin.at), { name: safeToken(pin.name), net: null });
  for (const pin of pins) {
    if (!pin.isLoose) continue;
    const other = here.get(spotKey(pin.at));
    if (other !== undefined && other.net !== pin.hiddenNet) return `${safeToken(pin.name)} は隠れた電源のピンで、KiCad では名前のネット ${safeToken(pin.hiddenNet ?? '')} につながります。同じ場所に ${other.name} があるので、それも一緒につながってしまいます。離します`;
    here.set(spotKey(pin.at), { name: safeToken(pin.name), net: pin.hiddenNet });
  }
  return null;
}

/** `hasNative: false` なら、フェンスの部品を KiCad の標準の記号に割り当てず、ピンの場所が図と同じ箱の記号にする。 */
export function fromCircuit(circuit: Circuit, title: string | null, style: StyleSpec, hasNative = true): FromCircuitResult {
  const errors: FenceError[] = [];
  const pitch = style.pitch ?? DEFAULT_PITCH;
  // KiCad の記号のピンが、描いた図と同じ番地に乗る長さ。
  const cell = (2.54 * pitch) / kicadStepOf(pitch);
  const spotOf = ({ row, col }: Address): Mm => [round((col + MARGIN_CELLS) * cell), round((row + MARGIN_CELLS) * cell)];
  const { rootOf } = wiringOf(circuit);
  const [wireNodes, straight] = [circuit.wires, circuit.wires.filter(({ operator }) => operator === '--')].map((wires) => new Set(wires.flatMap(({ from, to }) => [nameOfEndpoint(from), nameOfEndpoint(to)])));
  const wiringTo: Ground['wiringTo'] = (node) => (straight?.has(node) ? 'straight' : wireNodes?.has(node) ? 'folded' : 'none');
  const drawStyle = { ...style, pitch, standard: style.standard ?? DEFAULT_STANDARD, wireWidth: style.wireWidth ?? DEFAULT_WIRE_WIDTH };
  const placed = placeParts(circuit, { style: drawStyle, boxes: boxNames(), spotOf, rootOf, wiringTo, hasNative }, errors);
  if (errors.length > 0) return { ok: false, errors };

  const pinEnds = placed.flatMap(({ pins }) => pins);
  const pinSpots = new Map(pinEnds.map(({ node, at, wireAt }) => [node, wireAt ?? at]));
  const endOf = (end: Endpoint): Mm | null => {
    const address = cellOf(end);
    return address === null ? pinSpots.get(nameOfEndpoint(end)) ?? null : spotOf(address);
  };

  const contacts = new Map<WireSpec, Mm[]>();
  for (const { wire, cell: at } of wireContacts(circuit)) contacts.set(wire, [...(contacts.get(wire) ?? []), spotOf(at)]);
  const { signs, ports } = marksOf(circuit, spotOf);
  const cellRoot = (part: OneTerminalPart): string => rootOf(formatAddress(part.at));
  const portEnds = ports.map(({ part, spot }) => ({ at: spot, root: cellRoot(part) }));
  const wanted = circuit.wires.flatMap((wire): Route[] => {
    const [from, to] = [endOf(wire.from), endOf(wire.to)];
    return from === null || to === null ? [] : [{ wire, from, to, root: rootOf(nameOfEndpoint(wire.from)) }];
  });
  const allEnds = [...pinEnds, ...signs.map((sign) => ({ at: sign.spot, root: cellRoot(sign) })), ...portEnds];
  const cuts = cutsOf(wanted, allEnds, portEnds, wanted.flatMap(({ wire, root }) => (contacts.get(wire) ?? []).map((at) => ({ at, root }))));
  const wantedLegs = routesOf(wanted, allEnds, cuts).flatMap(({ wire, from, to, root, operator }): Leg[] => (operator === null
    ? [{ step: [from, to] as const, root, isLinked: true }]
    : stepsOf(operator, from, to, contacts.get(wire) ?? []).map((step) => ({ step, root, isLinked: false }))));
  const stubs = placed.flatMap((one) => one.stubs).filter(({ step: [a, b] }) => spotKey(a) !== spotKey(b)).map((stub): Leg => ({ ...stub, isLinked: false }));
  const stems = [...pinEnds, ...signs.map((sign) => ({ at: sign.spot, root: cellRoot(sign) }))];
  const legs = linkedLegs([...wantedLegs, ...stubs], stems, portEnds);
  const wires = drawnSteps(legs);

  // 電気を受けるピンのあるネットで、電気を出すピンが無ければ、外から電気が来る印を 1 つ付ける (無いと KiCad が誤りと言う)。
  // 信号の出力につながるネットには付けない (付けると、出力どうしの衝突という誤りに替わるだけ)。
  const fed = new Set(pinEnds.filter(({ electrical }) => electrical === 'power_out' || electrical === 'output').map(({ root }) => root));
  const wired = new Set(circuit.wires.flatMap(({ from, to }) => [rootOf(nameOfEndpoint(from)), rootOf(nameOfEndpoint(to))]));
  // 旗は、何も無い線の端か、線の来ていない電源の印があればそこへ置く (KiCad の図では、旗だけを付けた線をよく引く。読むと旗は落ち、線は残る)。
  const taken = new Set([...pinEnds.map(({ at }) => at), ...signs.map(({ spot }) => spot), ...ports.map(({ spot }) => spot)].map(spotKey));
  const touches = new Map<string, number>();
  for (const at of wires.flat()) touches.set(spotKey(at), (touches.get(spotKey(at)) ?? 0) + 1);
  const lonely = signs.filter(({ spot }) => !touches.has(spotKey(spot))).map((sign) => [cellRoot(sign), sign.spot] as const);
  const freeEnds = new Map<string, Mm>([...lonely, ...circuit.wires.flatMap(({ from, to }) => [from, to]).flatMap((end) => {
    const at = endOf(end);
    const isFree = at !== null && !taken.has(spotKey(at)) && touches.get(spotKey(at)) === 1;
    return isFree ? [[rootOf(nameOfEndpoint(end)), at] as const] : [];
  })]);
  const isLoose = ({ hiddenNet, root }: { readonly hiddenNet: string | null; readonly root: string }): boolean => hiddenNet !== null && !wired.has(root);
  const problem = lostPin(pinEnds.map((pin) => ({ ...pin, isLoose: isLoose(pin), isWired: wired.has(pin.root) })), [
    ...wires.flat().map((at) => ({ name: '線', at })), ...signs.map(({ id, spot }) => ({ name: safeToken(id), at: spot })), ...ports.map(({ part, spot }) => ({ name: safeToken(part.id), at: spot })),
  ]);
  if (problem !== null) return { ok: false, errors: [fenceError(problem, null)] };
  const hungry = new Map<string, Mm>();
  for (const { root, at } of [...signs.map((sign) => ({ root: cellRoot(sign), at: sign.spot })), ...pinEnds.filter(({ electrical }) => electrical === 'power_in')]) {
    if (wired.has(root) && !fed.has(root) && !hungry.has(root)) hungry.set(root, freeEnds.get(root) ?? at);
  }

  const symbols: readonly OutSymbol[] = [
    ...placed.map(({ symbol }) => symbol),
    ...signs.map(({ shape, spot, net, turn }, index) => powerSymbol(shape, spot, `#PWR${String(index + 1).padStart(2, '0')}`, net, kicadTurnOf(turn))),
    ...[...hungry.values()].map((at, index) => powerSymbol('PWR_FLAG', at, `#FLG${String(index + 1).padStart(2, '0')}`, 'PWR_FLAG', { angle: 0, mirror: null })),
  ];
  const shapes = new Set<PowerShape>([...signs.map(({ shape }) => shape), ...(hungry.size > 0 ? ['PWR_FLAG' as const] : [])]);
  const names = new Set([...circuit.parts.map(({ id }) => id), ...ports.map(({ text }) => text), ...signs.map(({ net }) => net), ...pinEnds.map(({ hiddenNet }) => hiddenNet ?? '')]);
  let count = 0;
  // **名札の名前は 1 つのネットに 1 つ。** 違う名前の名札が同じピンで鎖のようにつながると、KiCad はまとめ損ねることがある。
  const linkNames = new Map<string, string>();
  const linkName = (root: string): string => {
    const known = linkNames.get(root);
    if (known !== undefined) return known;
    do count += 1; while (names.has(`LINK${count}`));
    linkNames.set(root, `LINK${count}`);
    return `LINK${count}`;
  };
  const linkEnds = new Map(legs.filter(({ isLinked }) => isLinked).flatMap(({ step, root }) => step.map((at) => [spotKey(at), { at, root }] as const)));
  const labels: readonly OutLabel[] = [
    ...ports.map(({ spot, text, isGlobal }) => ({ text, at: spot, angle: labelAngle(spot, wires), isGlobal })),
    ...[...linkEnds.values()].map(({ at, root }) => ({ text: linkName(root), at, angle: labelAngle(at, wires), isGlobal: false })),
  ];
  const open = circuit.unused.map(({ part, pin }) => pinEnds.find(({ node }) => node === nodeOf(part, pin))?.at).filter((at) => at !== undefined);
  return {
    ok: true,
    value: {
      sheet: {
        title, library: [...new Set(placed.map(({ text }) => text)), ...[...shapes].map(powerSymbolText)], symbols, wires, labels,
        junctions: junctionsOf(wires, stems.map(({ at }) => at)),
        noConnects: [...new Map(open.map((at) => [spotKey(at), at])).values()],
      },
      loose: pinEnds.filter(isLoose).map(({ name, hiddenNet }) => ({ name, net: hiddenNet ?? '' })),
      refs: new Map(placed.map(({ id, symbol, numbers }) => [id, { reference: symbol.reference.text, unit: symbol.unit, libId: symbol.libId, value: symbol.value.text, pins: numbers }])),
      ends: [
        ...pinEnds.filter((pin) => pin.electrical !== 'no_connect' && !isLoose(pin)).map(({ name, at, root }) => ({ name, at, root, isPin: true })),
        ...[...signs.map((sign) => ({ part: sign, at: sign.spot })), ...ports.map(({ part, spot }) => ({ part, at: spot }))]
          .map(({ part, at }) => ({ name: part.id, at, root: cellRoot(part), isPin: false })),
      ],
    },
  };
}
