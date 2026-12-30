import { cardKicadText, embedKicadSymbol, kicadUnitId } from 'fence-kit';
import { bundledKicadText, isBundledKicadRef } from 'kicad-symbols';
import { fenceError, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { KICAD, kicadStacksOf, kicadUnitOf } from '../kicadPart.ts';
import type { KicadUnit } from '../kicadPart.ts';
import { formatAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import type { Circuit } from '../model/circuit.ts';
import { pinPlacesOnGrid } from '../model/pinCells.ts';
import type { Standard } from '../standard.ts';
import { isNamedHeader, partTypeOf, pinRefName } from '../parts.ts';
import type { PartType, PinSide } from '../parts.ts';
import type { FenceError, MultiTerminalPart, OneTerminalPart, PartSpec, StyleSpec, TwoTerminalPart } from '../types.ts';
import { partAnchorPoint } from '../draw/drawCircuit.ts';
import { boxBounds, boxSymbolText } from './boxSymbol.ts';
import type { BoxPin } from './boxSymbol.ts';
import { NATIVE_SYMBOLS, placeAround, placeBetween } from './nativeSymbols.ts';
import type { Extent, NativePlace } from './nativeSymbols.ts';
import type { OutField, OutSymbol } from './outSheet.ts';
import { POWER_LIBRARY } from './powerSymbol.ts';
import { hiddenNetOf } from './readSheet.ts';
import type { Mm } from './sheet.ts';
import { graphicSpots, kicadTurnOf } from './units.ts';

/** フェンスの部品を、KiCad の記号として図面に置く (52 の docs/215)。 */

/** 置いたピン。`node` はフェンスの節点の鍵 (配線の端を引く)、`root` はフェンスの図でのまとまり、`wireAt` は配線の端を置く所 (書かなければピンの場所)。 */
export type OutPin = { readonly wireAt?: Mm; readonly node: string; readonly root: string; readonly name: string; readonly at: Mm; readonly electrical: string; readonly hiddenNet: string | null };
export type OutPart = {
  readonly id: string;
  readonly symbol: OutSymbol;
  readonly pins: readonly OutPin[];
  /** 番地から記号のピンまで継ぐ線。 */
  readonly stubs: readonly { readonly step: readonly [Mm, Mm]; readonly root: string }[];
  /** 図面に埋める記号の字。 */
  readonly text: string;
  /** フェンスのネットリストのピンの名前 (`1` `B`) → KiCad のピンの番号。 */
  readonly numbers: ReadonlyMap<string, string>;
};

type BoxNames = (type: string, draw: (name: string) => string) => { readonly name: string; readonly text: string };
/** 箱の記号の名前を配る。1 つめの形は種類の名前のまま (`dip8`)、形が違えば番号を付ける (`dip8_2`)。 */
export function boxNames(): BoxNames {
  const shapes = new Map<string, { readonly name: string; readonly text: string }[]>();
  return (type, draw) => {
    const known = shapes.get(type) ?? [];
    const same = known.find(({ name, text }) => draw(name) === text);
    if (same !== undefined) return same;
    const name = known.length === 0 ? type : `${type}_${known.length + 1}`;
    const made = { name, text: draw(name) };
    shapes.set(type, [...known, made]);
    return made;
  };
}

export type Ground = {
  readonly style: StyleSpec & { readonly pitch: number; readonly standard: Standard; readonly wireWidth: number };
  readonly spotOf: (cell: Address) => Mm;
  readonly rootOf: (node: string) => string;
  /** そのピンに来ている線。`folded` は、折れて来る線だけ (ピンが動いても、縦と横のまま届く)。 */
  readonly wiringTo: (node: string) => 'none' | 'folded' | 'straight';
  /** 箱の記号の名前と字。同じ形の箱は 1 つの記号を使い回す。 */
  readonly boxes: BoxNames;
  /** KiCad の標準の記号に割り当てるか。割り当てなければ、全部を箱にする。 */
  readonly hasNative: boolean;
};

/** 電源の印と名札にする 1 端子の種類。 */
export const MARK_TYPES: readonly string[] = ['ground', 'vcc', 'vee', 'port'];

/** KiCad の字 1 文字の幅の見積もり (mm)。 */
const CHAR = 1.1;
const TEXT_GAP = 1.27;
/** 図の 1 cm は何 pt か (描き手の座標の単位)。 */
const PT_PER_CM = 72.27 / 2.54;

const round = (value: number): number => Math.round(value * 1e4) / 1e4;
export const nodeOf = (part: string, anchor: string): string => `${part}.${anchor}`;

/**
 * ピンの場所 (`pinPlacesOnGrid`。書く番地と同じ **1 始まり**) を、番地の内側の形 (0 始まり) にする。
 * 番地に書ける桁に丸め、計算の端数だけの短い線を作らない。
 */
const cellOfPin = ({ col, row }: Address): Address => ({ col: Number((col - 1).toFixed(LIMITS.addressDecimals)), row: Number((row - 1).toFixed(LIMITS.addressDecimals)) });

/** 記号の胴の、置き場からの広がり (図面の向き。y は下向き)。 */
function boundsOf(unit: KicadUnit): Extent {
  const points = unit.graphics.flatMap(graphicSpots);
  const spots = points.length > 0 ? points : unit.pins.map(({ pin }): Mm => [pin.x, pin.y]);
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => -y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** 名前と値の置き場。上下にピンの出る記号は右に、ほかは上と下に置く。 */
function fieldsOf({ left, right, top, bottom }: Extent, isUpright: boolean, at: Mm, reference: string, value: string, isTurned: boolean): { readonly reference: OutField; readonly value: OutField } {
  // 90 度回した記号の字は、KiCad が一緒に回す。90 と書くと横に戻る。
  const field = (text: string, x: number, y: number): OutField => ({ text, at: [at[0] + x, at[1] + y], angle: isTurned ? 90 : 0, isHidden: false });
  if (isUpright) {
    const beside = (text: string): number => right + TEXT_GAP + (text.length * CHAR) / 2;
    return { reference: field(reference, beside(reference), -TEXT_GAP), value: field(value, beside(value), TEXT_GAP) };
  }
  const middle = (left + right) / 2;
  return { reference: field(reference, middle, top - TEXT_GAP), value: field(value, middle, bottom + TEXT_GAP) };
}

/** 記号の字。内蔵が先 (描くときと同じ順)。 */
function embeddedText(ref: string): string | null {
  const library = ref.slice(0, ref.indexOf('/'));
  const isBundled = isBundledKicadRef(ref);
  return embedKicadSymbol(ref, (name) => (isBundled ? bundledKicadText : cardKicadText)(`${library}/${name}`));
}

/** `kicad` の部品。記号はそのまま写す。 */
function kicadPart(part: MultiTerminalPart, unit: KicadUnit, reference: string, text: string, { spotOf, rootOf }: Ground): OutPart {
  const [at, turn, type] = [spotOf(part.at), kicadTurnOf(part.turn), partTypeOf(part)];
  // 同じ場所に重なったピンは、フェンスでも 1 つの節点。
  const stacks = kicadStacksOf(part.id, part.value);
  const first = (anchor: string): string => [...stacks.get(anchor) ?? [anchor]].sort()[0] ?? anchor;
  const isUpright = unit.pins.length <= 3 && unit.pins.some(({ pin }) => pin.angle % 180 !== 0);
  return {
    id: part.id, text, stubs: [],
    symbol: { libId: (part.value ?? '').replace('/', ':'), at, ...turn, unit: unit.unit, ...fieldsOf(boundsOf(unit), isUpright, at, reference, part.kicadValue ?? unit.symbol.name, turn.angle % 180 !== 0) },
    pins: unit.pins.map(({ pin, anchor, id }) => ({
      node: nodeOf(part.id, anchor), root: rootOf(nodeOf(part.id, first(anchor))), name: `${part.id}.${id}`, at: [round(at[0] + pin.x), round(at[1] - pin.y)], electrical: pin.electrical, hiddenNet: hiddenNetOf(pin),
    })),
    numbers: new Map(unit.pins.map(({ anchor, numbers }) => [pinRefName(type, anchor), numbers[0] ?? ''])),
  };
}

type Spot = { readonly anchor?: string; readonly node: string; readonly ref: string; readonly name: string; readonly number: string; readonly at: Mm; readonly side: PinSide };

/** 箱の記号にする。ピンはフェンスの図のピンの場所のまま。 */
function boxPart(part: PartSpec, at: Mm, spots: readonly Spot[], ends: readonly [Mm, Mm] | null, { rootOf, boxes }: Ground): OutPart {
  const local = ([x, y]: Mm): Mm => [x - at[0], at[1] - y];
  const pins = spots.map(({ number, name, at: spot, side }): BoxPin => ({ number, name, at: local(spot), side }));
  const { name, text } = boxes(part.type, (wanted) => boxSymbolText(wanted, pins, ends === null ? null : [local(ends[0]), local(ends[1])]));
  const [left, bottom, right, top] = boxBounds(pins);
  const isUpright = ends !== null && Math.abs(ends[0][1] - ends[1][1]) > Math.abs(ends[0][0] - ends[1][0]);
  // 上か下にピンの出る箱では、名前と値がピンの線に掛からないよう、左の角の上と下に置く。
  const hasUpright = spots.some(({ side }) => side === 'top' || side === 'bottom');
  const bounds = ends === null ? { left, right: hasUpright ? left : right, top: -top, bottom: -bottom } : { left: -1.27, right: 1.27, top: -1.27, bottom: 1.27 };
  const value = part.kind === 'one-terminal' ? null : part.value;
  return {
    id: part.id, text, stubs: [],
    symbol: { libId: `${POWER_LIBRARY}:${name}`, at, angle: 0, mirror: null, unit: 1, ...fieldsOf(bounds, isUpright, at, part.id, value ?? part.type, false) },
    pins: spots.map((spot) => ({ node: spot.node, root: rootOf(spot.node), name: `${part.id}.${spot.ref}`, at: spot.at, electrical: 'passive', hiddenNet: null })),
    numbers: new Map(spots.map(({ ref, number }) => [ref, number])),
  };
}

const alongOf = (side: PinSide): 0 | 1 => (side === 'left' || side === 'right' ? 1 : 0);

/**
 * KiCad の記号を置いた部品。番地の端は記号のピンまで線で継ぐ。
 * フェンスのピンは、行か列が合うか、折れる線しか来ていなければ記号のピンに置き換え、ほかは、線の来ているピンだけ元の場所から継ぐ。
 */
function nativePart(part: PartSpec, place: NativePlace, text: string, spots: readonly (Spot & { readonly isCell: boolean })[], isUpright: boolean, { rootOf, wiringTo }: Ground): OutPart {
  const pins = spots.map((spot) => {
    const to = place.spots.get(spot.number) ?? spot.at;
    const axis = alongOf(spot.side);
    const isMoved = !spot.isCell && (Math.abs(to[axis] - spot.at[axis]) < 1e-3 || wiringTo(spot.node) === 'folded');
    return { spot, to, isMoved };
  });
  const name = place.ref.slice(place.ref.indexOf('/') + 1);
  const value = part.kind === 'one-terminal' ? null : part.value;
  return {
    id: part.id, text,
    stubs: pins.filter(({ spot, isMoved }) => !isMoved && (spot.isCell || wiringTo(spot.node) !== 'none')).map(({ spot, to }) => ({ step: [spot.at, to], root: rootOf(spot.node) })),
    symbol: { libId: place.ref.replace('/', ':'), at: place.at, angle: place.angle, mirror: place.mirror, unit: 1, ...fieldsOf(place.extent, isUpright, place.at, part.id, value ?? name, place.angle % 180 !== 0) },
    pins: pins.map(({ spot, to, isMoved }) => ({ node: spot.node, root: rootOf(spot.node), name: `${part.id}.${spot.ref}`, at: to, wireAt: isMoved ? to : spot.at, electrical: 'passive', hiddenNet: null })),
    numbers: new Map(spots.map(({ ref, number }) => [ref, number])),
  };
}

/** 2 端子の部品。割り当てがあり、両端の間に入れば KiCad の記号、ほかは箱。 */
function twoTerminalPart(part: TwoTerminalPart, ground: Ground): OutPart {
  const { spotOf, style } = ground;
  const [start, end] = [spotOf(part.from), spotOf(part.to)];
  const native = ground.hasNative ? NATIVE_SYMBOLS.get(part.type) : undefined;
  const middle: Mm = [round((start[0] + end[0]) / 2), round((start[1] + end[1]) / 2)];
  const sideOf = (at: Mm): PinSide => (Math.abs(at[0] - middle[0]) >= Math.abs(at[1] - middle[1]) ? (at[0] <= middle[0] ? 'left' : 'right') : at[1] < middle[1] ? 'top' : 'bottom');
  const type = partTypeOf(part);
  const isFlat = Math.abs(start[0] - end[0]) >= Math.abs(start[1] - end[1]);
  // ワイパーとゲート。
  const more = [...new Set(Object.values(type?.pins ?? {}))].flatMap((anchor): Spot[] => {
    const point = partAnchorPoint(part, anchor, style.pitch, style.standard, style.wireWidth);
    if (point === null) return [];
    const cell = style.pitch * PT_PER_CM;
    const at = spotOf(cellOfPin({ col: point.x / cell + 1, row: -point.y / cell + 1 }));
    const side = isFlat ? (at[1] < middle[1] ? 'top' : 'bottom') : at[0] < middle[0] ? 'left' : 'right';
    return [{ node: nodeOf(part.id, anchor), ref: pinRefName(type, anchor), name: anchor, number: '3', at, side }];
  });
  const ends = [part.from, part.to].map((cell, index): Spot => {
    const at = index === 0 ? start : end;
    return { node: formatAddress(cell), ref: String(index + 1), name: String(index + 1), number: String(index + 1), at, side: sideOf(at) };
  });
  const [third] = more;
  const thirdNumber = third === undefined ? undefined : native?.pins?.[third.name];
  const isCovered = third === undefined || (more.length === 1 && thirdNumber !== undefined);
  const place = native === undefined || !isCovered ? null : placeBetween(native, [start, end], third === undefined ? null : { ...third, number: thirdNumber ?? '' });
  const text = place === null ? null : embeddedText(place.ref);
  if (place !== null && text !== null) {
    const spots = [...ends.map((one, index) => ({ ...one, number: native?.ends?.[index] ?? one.number, isCell: true })), ...more.map((one) => ({ ...one, number: thirdNumber ?? one.number, isCell: false }))];
    return nativePart(part, place, text, spots, !isFlat, ground);
  }
  return boxPart(part, middle, [...ends, ...more], [start, end], ground);
}

/** 割り当てがあり、どのピンも同じ辺に出るように置ければ KiCad の記号、ほかは箱。 */
function aroundPart(part: PartSpec, at: Mm, spots: readonly Spot[], isCell: boolean, ground: Ground): OutPart {
  // ピンに名前を付けた `sipN` は箱で書く (KiCad の汎用のコネクタは、名前が `Pin_1` に決まっている)。
  const native = ground.hasNative && !isNamedHeader(part) ? NATIVE_SYMBOLS.get(part.type) : undefined;
  const numbered = spots.map((spot) => ({ ...spot, number: native?.pins?.[isCell ? spot.name : spot.anchor ?? ''] ?? '', isCell }));
  const place = native === undefined || numbered.some(({ number }) => number === '') ? null : placeAround(native, at, numbered);
  const text = place === null ? null : embeddedText(place.ref);
  return place === null || text === null ? boxPart(part, at, spots, null, ground) : nativePart(part, place, text, numbered, true, ground);
}

/**
 * 実物のピンの番号。**箱の中の並び (`pin 3`) とは違うことがある** — 7 セグや 6 ピンのフォトカプラでは、
 * 書ける名前の表の数字が実物の番号を持つ。
 */
const realNumber = (type: PartType | null, anchor: string): string | null =>
  Object.entries(type?.pins ?? {}).find(([name, one]) => one === anchor && /^\d+$/.test(name))?.[0] ?? null;

function multiTerminalPart(part: MultiTerminalPart, ground: Ground): OutPart {
  const type = partTypeOf(part);
  const places = pinPlacesOnGrid(part, ground.style);
  const wanted = places.map(({ anchor, number, name }) => (realNumber(type, anchor) ?? number ?? name).replace(/\s/g, ''));
  const isClear = new Set(wanted).size === wanted.length && wanted.every((one) => one !== '');
  return aroundPart(part, ground.spotOf(part.at), places.map(({ anchor, name, side, col, row }, index) => ({
    anchor, node: nodeOf(part.id, anchor), ref: pinRefName(type, anchor), name, number: isClear ? wanted[index] ?? '' : String(index + 1), at: ground.spotOf(cellOfPin({ col, row })), side,
  })), false, ground);
}

const oneTerminalPart = (part: OneTerminalPart, ground: Ground): OutPart => {
  const at = ground.spotOf(part.at);
  return aroundPart(part, at, [{ node: formatAddress(part.at), ref: '1', name: '1', number: '1', at, side: 'bottom' }], true, ground);
};

/** 記号の名前。読むときに付けた番号 (`TL072_2`) は、同じ IC の、形を変えたユニットなので除く。 */
const shapeName = ({ symbol }: KicadUnit): string => symbol.name.replace(/_\d+$/, '');

/** 部品を全部置く。書けない部品は理由を積む。同じ IC のユニットは 1 つの名前にまとめる。 */
export function placeParts(circuit: Circuit, ground: Ground, errors: FenceError[]): readonly OutPart[] {
  const symbolOf = new Map<string, KicadUnit | null>();
  const drawn = new Set<string>();
  const texts = new Map<string, string | null>();
  return circuit.parts.flatMap((part): OutPart[] => {
    if (part.kind === 'one-terminal' && MARK_TYPES.includes(part.type)) return [];
    const unit = part.kind === 'multi-terminal' && part.type === KICAD ? kicadUnitOf(part.id, part.value, part.turn) : null;
    const reference = unit !== null && unit.symbol.units > 1 ? kicadUnitId(part.id)?.base ?? part.id : part.id;
    const known = symbolOf.get(reference);
    const seat = `${reference} ${unit?.unit ?? 1}`;
    const isSame = unit !== null && known !== undefined && known !== null && unit.symbol.units > 1 && known.symbol.units === unit.symbol.units && shapeName(known) === shapeName(unit);
    if (drawn.has(seat) || (known !== undefined && !isSame)) {
      errors.push(fenceError(`部品 ${safeToken(part.id)} は、KiCad では ${safeToken(reference)} という名前がほかの部品と重なります。ID を替えます`, part.line));
      return [];
    }
    symbolOf.set(reference, unit);
    drawn.add(seat);
    if (part.kind === 'one-terminal') return [oneTerminalPart(part, ground)];
    if (part.kind === 'two-terminal') return [twoTerminalPart(part, ground)];
    if (unit === null) return [multiTerminalPart(part, ground)];
    const ref = part.value ?? '';
    if (!texts.has(ref)) texts.set(ref, embeddedText(ref));
    const text = texts.get(ref) ?? null;
    if (text !== null) return [kicadPart(part, unit, reference, text, ground)];
    errors.push(fenceError(`KiCad の記号 ${safeToken(ref)} の字を取り出せません`, part.line));
    return [];
  });
}
