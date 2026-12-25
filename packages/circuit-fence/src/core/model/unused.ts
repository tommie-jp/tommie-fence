import { fenceError, safeToken } from '../errors.ts';
import { KICAD, kicadStacksOf } from '../kicadPart.ts';
import { partTypeOf, pinPlaces, pinRefName, shownPinName } from '../parts.ts';
import type { FenceError, PartSpec } from '../types.ts';
import type { Circuit } from './circuit.ts';
import type { Net } from './nets.ts';

/** `unused:` に書いた、意図して使わないピン。`pin` は種類の表の正式名 (2 端子は `1` か `2`)。 */
export type UnusedPin = { readonly part: string; readonly pin: string; readonly line: number };

/** 重ねたピン (何本もある GND) は、1 本に書けば全部に効く。 */
function stackOf(part: PartSpec, pin: string): readonly string[] {
  if (part.kind !== 'multi-terminal' || part.type !== KICAD) return [pin];
  return kicadStacksOf(part.id, part.value).get(pin) ?? [pin];
}

/** 部品と、書かれたピン (重なったピンを含む) の組。 */
const unusedOf = ({ parts, unused }: Circuit): readonly { readonly part: PartSpec; readonly pins: readonly string[]; readonly line: number }[] => {
  const byId = new Map(parts.map((part) => [part.id, part]));
  return unused.flatMap(({ part: id, pin, line }) => {
    const part = byId.get(id);
    return part === undefined ? [] : [{ part, pins: stackOf(part, pin), line }];
  });
};

/** 使わないと書いたピンの節点の名前 (`U1.pin 5`)。検査は、ここに入ったピンが空いていても言わない。 */
export const unusedNodes = (circuit: Circuit): ReadonlySet<string> =>
  new Set(unusedOf(circuit).flatMap(({ part, pins }) => pins.map((pin) => `${part.id}.${pin}`)));

/** 使わないと書いたピンの、ネットリストでの呼び名と番号 (`U1.CV` と `U1.5`)。 */
export const unusedRefs = (circuit: Circuit): readonly string[] => [...new Set(unusedOf(circuit).flatMap(({ part, pins }) => pins.flatMap((pin) => {
  const number = /^pin (.+?)(?: #\d+)?$/.exec(pin)?.[1];
  return [`${part.id}.${pinRefName(partTypeOf(part), pin)}`, ...(number === undefined ? [] : [`${part.id}.${number}`])];
})))];

/** つながっているのに、使わないと書いたピン。**古い印が嘘にならないように言う** (後から線を足したとき)。 */
export function usedAfterAll(circuit: Circuit, netlist: readonly Net[]): FenceError[] {
  return unusedOf(circuit).flatMap(({ part, pins, line }) => {
    const refs = new Set(pins.map((pin) => `${part.id}.${pinRefName(partTypeOf(part), pin)}`));
    const isJoined = netlist.some((net) => net.refs.some((ref) => refs.has(ref)) && net.refs.some((ref) => !refs.has(ref)));
    const type = partTypeOf(part);
    const [first = ''] = pins;
    const name = type !== null && pinPlaces(type).some(({ anchor }) => anchor === first) ? shownPinName(type, first) : first;
    return isJoined ? [fenceError(`unused: に書いた ${safeToken(`${part.id}.${name}`)} がつながっています`, line)] : [];
  });
}
