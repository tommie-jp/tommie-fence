import { fenceError } from '../errors.ts';
import { cellOf } from '../types.ts';
import type { FenceError, StyleSpec } from '../types.ts';
import { formatAddress } from './address.ts';
import type { Address } from './address.ts';
import type { Circuit } from './circuit.ts';
import { wiringOf } from './nets.ts';
import { pinPlacesOnGrid } from './pinCells.ts';
import type { PinPlace } from './pinCells.ts';

/**
 * **番地で書いた端が、多端子部品のピンの場所に来ているのに、つながっていない所。**
 *
 * 多端子のピンは名前で指した線だけがつながる (`nets.ts`)。番地で書いた線がちょうどピンの先で終わると、図では
 * つながって見えるのに、ネットリストでは切れている — 図を目で見ても気づけないので言う。
 * 黙ってつなぐことはしない: 箱の幅はピンの名前や `pitch` で変わり、型番を替えただけで結線が変わってしまう。
 */

/** 触れて見える距離 (マス)。線の太さほど。小数 2 桁に丸めて書いた番地のずれも入る。 */
export const TOUCHING = 0.02;

type End = { readonly address: Address; readonly line: number };

export function unjoinedPinTouches(circuit: Circuit, style: StyleSpec): readonly FenceError[] {
  const ends = endsOf(circuit);
  if (ends.length === 0) return [];
  const { rootOf } = wiringOf(circuit);
  return circuit.parts.flatMap((part) => {
    const places = pinPlacesOnGrid(part, style);
    return ends.flatMap(({ address, line }) => {
      const here = places.filter((pin) => isAt(pin, address));
      const root = rootOf(formatAddress(address));
      // 同じ場所に重なったピンは、どれか 1 本につながっていれば足りる。
      if (here.length === 0 || here.some((pin) => rootOf(`${part.id}.${pin.anchor}`) === root)) return [];
      return [fenceError(messageOf(part.id, here[0]!, places, formatAddress(address)), line)];
    });
  });
}

/** 番地で書いた端 (配線の端・2 端子の両端・1 端子の置き場所)。同じ番地は、先に書いた 1 つだけ。 */
function endsOf(circuit: Circuit): readonly End[] {
  const written = [
    ...circuit.wires.flatMap((wire) => [wire.from, wire.to].map((end) => ({ address: cellOf(end), line: wire.line }))),
    ...circuit.parts.flatMap((part) => {
      if (part.kind === 'one-terminal') return [{ address: part.at, line: part.line }];
      return part.kind === 'two-terminal' ? [part.from, part.to].map((address) => ({ address, line: part.line })) : [];
    }),
  ].filter((end): end is End => end.address !== null);
  const first = new Map<string, End>();
  for (const end of written) {
    const key = formatAddress(end.address);
    if (!first.has(key)) first.set(key, end);
  }
  return [...first.values()];
}

/** `Address` は 0 始まり、ピンの置き場所は番地の綴りと同じ 1 始まり。 */
const isAt = (pin: PinPlace, { col, row }: Address): boolean => Math.abs(pin.col - 1 - col) <= TOUCHING && Math.abs(pin.row - 1 - row) <= TOUCHING;

function messageOf(id: string, pin: PinPlace, places: readonly PinPlace[], address: string): string {
  // 同じ名前のピンが何本もある部品 (GND など) は、番号で書かないとどれか決まらない。
  const isShared = places.filter(({ name }) => name === pin.name).length > 1;
  const written = isShared && pin.number !== null ? pin.number : pin.name;
  return `${address} は ${id} の ${pin.name} のピンの場所ですが、番地で書いてもつながりません (図ではつながって見えます。配線に ${id}.${written} と書きます)`;
}
