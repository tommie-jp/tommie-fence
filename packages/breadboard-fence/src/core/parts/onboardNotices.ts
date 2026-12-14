import { lookupBoardPart, onboardPinNotes, onboardPins } from 'fence-kit';
import { notice, safeToken } from '../errors.ts';
import { parseAddress } from '../model/address.ts';
import { stripOf } from '../model/board.ts';
import type { FenceError, PlacedPart, WireSpec } from '../types.ts';

/**
 * ヘッダのピンのうち、ボードに載った部品 (LED・WS2812・TF の口) にもつながっている物を使ったら知らせる
 * (52 の docs/170)。ブレッドボードでそのピンを使うと、ボードの部品も一緒に動く (LED が光る、カードの線とぶつかる)。
 *
 * 「使った」は、**そのピンと同じ列 (5 穴のひと続き) に線の端かほかの部品の足がある**か、線の端に `U1.IO36` と
 * 名前で書いたこと。**図にオンボードの部品を描く・描かない (`onboard=`) に依らない** — 絵を消してもつながりは残る。
 * エラーにはしない (わざとボードの LED と並べて使う題がある)。
 */
export function onboardNotices(parts: readonly PlacedPart[], wires: readonly WireSpec[]): FenceError[] {
  return parts.flatMap((part) => {
    const definition = lookupBoardPart(part.type);
    const shared = onboardPins(definition);
    if (shared.size === 0) return [];
    const notes = onboardPinNotes(definition);
    const used = usedStrips(part, parts, wires);
    const named = new Set(wires.flatMap((wire) => [wire.from, wire.to]));
    return part.pins.flatMap((pin) => {
      const owners = shared.get(pin.name);
      if (owners === undefined || pin.address === null) return [];
      if (!used.has(stripOf(pin.address)) && !named.has(`${part.id}.${pin.name}`)) return [];
      return [notice(
        `${safeToken(part.id)}.${safeToken(pin.name)} はボードに載った ${owners.map(safeToken).join('・')} にもつながっています`
        + ' (FPGA の同じピン)。ボードの部品と信号がぶつからないか確かめます'
        + (notes.get(pin.name) ?? []).map((note) => `。${note.replace(/。$/, '')}`).join(''),
        part.line,
      )];
    });
  });
}

/** 線の端と、ほかの部品の足が挿さっている列。 */
function usedStrips(board: PlacedPart, parts: readonly PlacedPart[], wires: readonly WireSpec[]): ReadonlySet<string> {
  const holes = wires.flatMap((wire) => [wire.from, wire.to]).flatMap((end) => {
    const address = parseAddress(end);
    return address === null ? [] : [address];
  });
  const legs = parts.filter((part) => part !== board).flatMap((part) => part.pins.flatMap((pin) => (pin.address === null ? [] : [pin.address])));
  return new Set([...holes, ...legs].map(stripOf));
}

/**
 * 線の端に書いた名前がオンボードの部品 (`U1.S1`) なら、断る理由 (「そのピンはありません」に添える)。
 * オンボードの部品は目印で、線の相手にならない。無ければ null。
 */
export function onboardPinHint(part: PlacedPart, wanted: string): string | null {
  const found = lookupBoardPart(part.type)?.onboard?.find((one) => one.name.toUpperCase() === wanted.toUpperCase());
  return found === undefined
    ? null
    : ` (${safeToken(found.name)} はボードに載ったオンボードの部品で、図の目印です。線はつなげません。つながる FPGA のピンは ${found.pins.length === 0 ? 'ありません' : found.pins.map(safeToken).join(' ')})`;
}
