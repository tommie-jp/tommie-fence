import { cardKicadText, embedKicadSymbol, kicadUnitId } from 'fence-kit';
import { bundledKicadText, isBundledKicadRef } from 'kicad-symbols';
import { fenceError, safeToken } from '../errors.ts';
import { KICAD, kicadStacksOf, kicadStepOf, kicadUnitOf } from '../kicadPart.ts';
import type { KicadUnit } from '../kicadPart.ts';
import { wireContacts } from '../model/circuit.ts';
import type { Circuit } from '../model/circuit.ts';
import { formatAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { wiringOf } from '../model/nets.ts';
import { cellOf, nameOfEndpoint } from '../types.ts';
import type { Endpoint, FenceError, MultiTerminalPart, OneTerminalPart, WireSpec } from '../types.ts';
import type { OutField, OutLabel, OutSheet, OutSymbol } from './outSheet.ts';
import { POWER_LIBRARY, powerSymbolText } from './powerSymbol.ts';
import type { PowerShape } from './powerSymbol.ts';
import { hiddenNetOf } from './readSheet.ts';
import { spotKey } from './sheet.ts';
import type { Mm } from './sheet.ts';
import { kicadTurnOf } from './units.ts';

/** 検証を通った図を、KiCad の図面の中間の形にする (52 の docs/215)。 */

/** フェンスの ID → KiCad の名前とユニット (`U1A` → `U1` の 1)。 */
export type KicadRefs = ReadonlyMap<string, { readonly reference: string; readonly unit: number }>;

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
const TEXT_GAP = 1.27;
const POWER: Readonly<Record<string, PowerShape>> = { ground: 'GND', vcc: 'VCC', vee: 'VEE' };

type Pin = { readonly at: Mm; readonly electrical: string; readonly name: string; readonly hiddenNet: string | null };
type Placed = { readonly part: MultiTerminalPart; readonly unit: KicadUnit; readonly at: Mm; readonly reference: string };

const round = (value: number): number => Math.round(value * 1e4) / 1e4;
const nodeOf = (part: string, anchor: string): string => `${part}.${anchor}`;

/** 記号の胴の、置き場からの広がり (図面の向き。y は下向き)。 */
function boxOf(unit: KicadUnit): { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } {
  const points = unit.graphics.flatMap((graphic): readonly Mm[] => {
    switch (graphic.kind) {
      case 'text': return [];
      case 'circle': return [[graphic.centre[0] - graphic.radius, graphic.centre[1] - graphic.radius], [graphic.centre[0] + graphic.radius, graphic.centre[1] + graphic.radius]];
      case 'rectangle': return [graphic.from, graphic.to];
      case 'arc': return [graphic.start, graphic.mid, graphic.end];
      default: return graphic.points;
    }
  });
  const spots = points.length > 0 ? points : unit.pins.map(({ pin }): Mm => [pin.x, pin.y]);
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => -y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** 名前と値の置き場。上下にピンの出る記号は右に、ほかは上と下に置く。 */
function fieldsOf(unit: KicadUnit, at: Mm, reference: string, value: string, isTurned: boolean): { readonly reference: OutField; readonly value: OutField } {
  const { left, right, top, bottom } = boxOf(unit);
  const isUpright = unit.pins.length <= 3 && unit.pins.some(({ pin }) => pin.angle % 180 !== 0);
  // 90 度回した記号の字は、KiCad が一緒に回す。90 と書くと横に戻る。
  const field = (text: string, x: number, y: number): OutField => ({ text, at: [at[0] + x, at[1] + y], angle: isTurned ? 90 : 0, isHidden: false });
  if (isUpright) {
    const beside = (text: string): number => right + TEXT_GAP + (text.length * CHAR) / 2;
    return { reference: field(reference, beside(reference), -TEXT_GAP), value: field(value, beside(value), TEXT_GAP) };
  }
  const middle = (left + right) / 2;
  return { reference: field(reference, middle, top - TEXT_GAP), value: field(value, middle, bottom + TEXT_GAP) };
}

/** 記号の名前。読むときに付けた番号 (`TL072_2`) は、同じ IC の、形を変えたユニットなので除く。 */
const shapeName = ({ symbol }: KicadUnit): string => symbol.name.replace(/_\d+$/, '');

/** 同じ名前の IC として書く部品を集める。書けない部品は理由を積む。 */
function placeParts(circuit: Circuit, spotOf: (cell: Address) => Mm, errors: FenceError[]): readonly Placed[] {
  const symbolOf = new Map<string, KicadUnit>();
  const drawn = new Map<string, string>();
  return circuit.parts.flatMap((part): Placed[] => {
    if (part.kind === 'one-terminal' && (part.type in POWER || part.type === 'port')) return [];
    const unit = part.kind === 'multi-terminal' && part.type === KICAD ? kicadUnitOf(part.id, part.value, part.turn) : null;
    if (part.kind !== 'multi-terminal' || unit === null) {
      errors.push(fenceError(`部品 ${safeToken(part.id)} (${safeToken(part.type)}) は、まだ KiCad に書き出せません (書けるのは kicad の記号と、ground / vcc / vee / port)`, part.line));
      return [];
    }
    const reference = unit.symbol.units > 1 ? kicadUnitId(part.id)?.base ?? part.id : part.id;
    const known = symbolOf.get(reference);
    const twin = drawn.get(`${reference} ${unit.unit}`);
    if (twin !== undefined || (known !== undefined && (unit.symbol.units === 1 || known.symbol.units !== unit.symbol.units || shapeName(known) !== shapeName(unit)))) {
      errors.push(fenceError(`部品 ${safeToken(part.id)} は、KiCad では ${safeToken(reference)} という名前がほかの部品と重なります。ID を替えます`, part.line));
      return [];
    }
    symbolOf.set(reference, unit);
    drawn.set(`${reference} ${unit.unit}`, part.id);
    return [{ part, unit, at: spotOf(part.at), reference }];
  });
}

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

/** 線の両端 (と曲がり角) を順に並べ、途中に乗る端で切る。 */
function stepsOf(wire: WireSpec, from: Mm, to: Mm, contacts: readonly Mm[]): readonly (readonly [Mm, Mm])[] {
  const corner: readonly Mm[] = wire.operator === '--' ? [] : [wire.operator === '-|' ? [to[0], from[1]] : [from[0], to[1]]];
  const stops: readonly Mm[] = [from, ...corner, to];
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

/** 記号の字。内蔵が先 (描くときと同じ順)。 */
function embeddedText(ref: string): string | null {
  const library = ref.slice(0, ref.indexOf('/'));
  const isBundled = isBundledKicadRef(ref);
  return embedKicadSymbol(ref, (name) => (isBundled ? bundledKicadText : cardKicadText)(`${library}/${name}`));
}

type EndPin = Pin & { readonly isLoose: boolean; readonly isWired: boolean };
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

export function fromCircuit(circuit: Circuit, title: string | null, pitch: number): FromCircuitResult {
  const errors: FenceError[] = [];
  // KiCad の記号のピンが、描いた図と同じ番地に乗る長さ。
  const cell = (2.54 * pitch) / kicadStepOf(pitch);
  const spotOf = ({ row, col }: Address): Mm => [round((col + MARGIN_CELLS) * cell), round((row + MARGIN_CELLS) * cell)];

  const placed = placeParts(circuit, spotOf, errors);
  const texts = new Map(placed.map(({ part }) => [part.value ?? '', embeddedText(part.value ?? '')]));
  for (const [ref, text] of texts) if (text === null) errors.push(fenceError(`KiCad の記号 ${safeToken(ref)} の字を取り出せません`, placed.find(({ part }) => part.value === ref)?.part.line ?? null));
  if (errors.length > 0) return { ok: false, errors };

  const pins = new Map<string, Pin>(placed.flatMap(({ part, unit, at }) => unit.pins.map(({ pin, anchor, id }) =>
    [nodeOf(part.id, anchor), { at: [round(at[0] + pin.x), round(at[1] - pin.y)] as const, electrical: pin.electrical, name: `${part.id}.${id}`, hiddenNet: hiddenNetOf(pin) }] as const)));
  const endOf = (end: Endpoint): Mm | null => {
    const address = cellOf(end);
    return address === null ? pins.get(nameOfEndpoint(end))?.at ?? null : spotOf(address);
  };

  const contacts = new Map<WireSpec, Mm[]>();
  for (const { wire, cell: at } of wireContacts(circuit)) contacts.set(wire, [...(contacts.get(wire) ?? []), spotOf(at)]);
  const steps = circuit.wires.flatMap((wire) => {
    const [from, to] = [endOf(wire.from), endOf(wire.to)];
    return from === null || to === null ? [] : stepsOf(wire, from, to, contacts.get(wire) ?? []);
  });
  const wires = [...new Map(steps.map((step) => [step.map(spotKey).sort().join('|'), step])).values()];

  const { signs, ports } = marksOf(circuit, spotOf);
  const { rootOf } = wiringOf(circuit);
  const cellRoot = (part: OneTerminalPart): string => rootOf(formatAddress(part.at));
  /** 線の来ていないピンは、同じ場所に重なった物どうしだけが同じまとまり。 */
  const pinRoot = (part: MultiTerminalPart, anchor: string): string => rootOf(nodeOf(part.id, [...kicadStacksOf(part.id, part.value).get(anchor) ?? [anchor]].sort()[0] ?? anchor));
  const pinEnds = placed.flatMap(({ part, unit }) => unit.pins.flatMap(({ anchor }) => {
    const pin = pins.get(nodeOf(part.id, anchor));
    return pin === undefined ? [] : [{ ...pin, root: pinRoot(part, anchor) }];
  }));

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
    ...placed.map(({ part, unit, at, reference }): OutSymbol => {
      const turn = kicadTurnOf(part.turn);
      return {
        libId: (part.value ?? '').replace('/', ':'), at, ...turn, unit: unit.unit,
        ...fieldsOf(unit, at, reference, part.kicadValue ?? unit.symbol.name, turn.angle % 180 !== 0),
      };
    }),
    ...signs.map(({ shape, spot, net, turn }, index) => powerSymbol(shape, spot, `#PWR${String(index + 1).padStart(2, '0')}`, net, kicadTurnOf(turn))),
    ...[...hungry.values()].map((at, index) => powerSymbol('PWR_FLAG', at, `#FLG${String(index + 1).padStart(2, '0')}`, 'PWR_FLAG', { angle: 0, mirror: null })),
  ];
  const shapes = new Set<PowerShape>([...signs.map(({ shape }) => shape), ...(hungry.size > 0 ? ['PWR_FLAG' as const] : [])]);
  const labels: readonly OutLabel[] = ports.map(({ spot, text, isGlobal }) => ({ text, at: spot, angle: labelAngle(spot, wires), isGlobal }));
  const open = circuit.unused.map(({ part, pin }) => pins.get(nodeOf(part, pin))?.at).filter((at) => at !== undefined);
  return {
    ok: true,
    value: {
      sheet: {
        title, library: [...[...texts.values()].filter((text) => text !== null), ...[...shapes].map(powerSymbolText)], symbols, wires, labels,
        junctions: junctionsOf(wires, [...pinEnds.map(({ at }) => at), ...signs.map(({ spot }) => spot)]),
        noConnects: [...new Map(open.map((at) => [spotKey(at), at])).values()],
      },
      loose: pinEnds.filter(isLoose).map(({ name, hiddenNet }) => ({ name, net: hiddenNet ?? '' })),
      refs: new Map(placed.map(({ part, unit, reference }) => [part.id, { reference, unit: unit.unit }])),
      ends: [
        ...pinEnds.filter((pin) => pin.electrical !== 'no_connect' && !isLoose(pin)).map(({ name, at, root }) => ({ name, at, root, isPin: true })),
        ...[...signs.map((sign) => ({ part: sign, at: sign.spot })), ...ports.map(({ part, spot }) => ({ part, at: spot }))]
          .map(({ part, at }) => ({ name: part.id, at, root: cellRoot(part), isPin: false })),
      ],
    },
  };
}
