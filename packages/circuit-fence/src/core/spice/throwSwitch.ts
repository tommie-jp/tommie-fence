import { safeToken } from '../errors.ts';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { KicadUnit } from '../kicadPart.ts';
import { lookupPartType } from '../parts.ts';
import type { MultiTerminalPart, PartSpec } from '../types.ts';
import type { Deck } from './deckLines.ts';
import type { PinNode } from './placeIc.ts';

/**
 * 切り替えスイッチと 3 端子のジャンパ。`spice:` の `state=` に、**共通の端とつながるピン**の名前か番号を書く (`off` はどこにもつながない)。
 */
export type ThrowSwitch = {
  readonly common: { readonly name: string; readonly anchor: string };
  /** 行き先。`names` は指せる綴りで、先頭を案内に使う。 */
  readonly throws: readonly { readonly names: readonly string[]; readonly anchor: string }[];
  /** 書かなくてもつながっている行き先 (記号がつながった姿で描いてあるジャンパ)。 */
  readonly bridged: readonly string[];
};

const FENCE_SWITCHES: readonly string[] = ['spdt', 'slide-switch'];

/** 理想に近いスイッチの on の抵抗。 */
export const ON_OHMS = 0.01;

type Placed = KicadUnit['pins'][number];
const nameOf = ({ pin }: Placed): string => (pin.name === '' ? pin.number : pin.name);

/**
 * KiCad の記号の共通の端。切り替えスイッチは、**1 本だけ違う側に出ているピン** (番号も名前も品によって違う)、
 * ジャンパは真ん中の 2 番。
 */
function commonOf(ref: string, pins: readonly Placed[]): Placed | undefined {
  if (/^Switch\/SW_SPDT(_|$)/.test(ref)) {
    const alone = pins.filter(({ pin }) => pins.filter((other) => other.pin.angle === pin.angle).length === 1);
    return alone.length === 1 ? alone[0] : undefined;
  }
  return /^Jumper\/(Solder)?Jumper_3_(Open|Bridged12|Bridged123)$/.test(ref) ? pins.find(({ numbers }) => numbers.includes('2')) : undefined;
}

export function throwSwitchOf(part: PartSpec): ThrowSwitch | null {
  if (part.kind !== 'multi-terminal') return null;
  if (part.type === KICAD) {
    const unit = kicadUnitOf(part.id, part.value);
    if (unit === null || unit.symbol.units !== 1 || unit.pins.length !== 3) return null;
    const common = commonOf(unit.ref, unit.pins);
    if (common === undefined) return null;
    const bridged = /_Bridged(\d+)$/.exec(unit.ref)?.[1] ?? '';
    return {
      common: { name: nameOf(common), anchor: common.anchor },
      throws: unit.pins.filter((placed) => placed !== common).map((placed) => ({ names: [...new Set([nameOf(placed), ...placed.numbers])], anchor: placed.anchor })),
      bridged: [...bridged].filter((number) => number !== '2'),
    };
  }
  if (!FENCE_SWITCHES.includes(part.type)) return null;
  const pins = Object.entries(lookupPartType(part.type)?.pins ?? {});
  const anchors = [...new Set(pins.map(([, anchor]) => anchor))].filter((anchor) => anchor !== 'in');
  return {
    common: { name: 'com', anchor: 'in' },
    throws: anchors.map((anchor) => ({ names: pins.filter(([, to]) => to === anchor).map(([name]) => name), anchor })),
    bridged: [],
  };
}

const choices = ({ throws }: ThrowSwitch): readonly string[] => throws.map(({ names }) => names[0] ?? '');

/** 書いた `state=` の誤り。書いていなければ言わない (計算を頼まれたときに断る)。 */
export function throwProblem(sw: ThrowSwitch, state: string | undefined): string | null {
  if (state === undefined || state === 'off' || sw.throws.some(({ names }) => names.includes(state))) return null;
  return `state= には、${sw.common.name} とつながるピンを書きます (${[...choices(sw), 'off'].join(' / ')}。書いてあるのは ${safeToken(state)})`;
}

export function placeThrowSwitch(deck: Deck, part: MultiTerminalPart, sw: ThrowSwitch, pinNode: PinNode, state: string | undefined): void {
  if (throwProblem(sw, state) !== null) return;
  const closed = state === undefined ? sw.bridged : state === 'off' ? [] : [state];
  if (state === undefined && closed.length === 0) {
    const [first = '', second = ''] = choices(sw);
    deck.refuse(part, `${sw.common.name} がどちらにつながっているか分かりません (spice: に ${part.id}: state=${first} か state=${second}、開くなら state=off と書きます)`);
    return;
  }
  const common = pinNode(part.id, sw.common.anchor);
  if (common === null) return deck.refuse(part, `つながっていないピンがあります: ${sw.common.name}`);
  if (state === undefined) deck.assume(`${part.id} は、記号の姿のとおり ${sw.common.name} と ${closed.join('・')} 番をつないで回します (替えるなら spice: に ${part.id}: state=off などと書きます)`, part.line);
  for (const { names, anchor } of sw.throws) {
    const node = pinNode(part.id, anchor);
    if (node === null || node === common) continue;
    const isClosed = names.some((name) => closed.includes(name));
    deck.ties.push({ a: common, b: node, drop: isClosed ? 0 : null });
    if (!isClosed) continue;
    deck.add('R', part.id, `${common} ${node} ${ON_OHMS}`);
    deck.conducts.push([common, node]);
  }
}
