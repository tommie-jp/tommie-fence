import { lookupBoardPart, onboardPinNotes, onboardPins } from 'fence-kit';
import { notice, safeToken } from '../errors.ts';
import type { Address, FenceError, PlacedPart } from '../types.ts';

/**
 * ヘッダのピンのうち、ボードに載った部品 (LED・WS2812・TF の口) にもつながっている物を使ったら知らせる
 * (52 の docs/170。breadboard と同じ文面)。「使った」は、**そのピンの穴に線の端がある**こと
 * (ユニバーサル基板は穴ごとに独立なので、同じ穴だけを見る)。図に描く・描かない (`onboard=`) に依らない。
 */
export function onboardNotices(parts: readonly PlacedPart[], ends: readonly Address[]): FenceError[] {
  const touched = new Set(ends.map(holeKey));
  return parts.flatMap((part) => {
    const definition = lookupBoardPart(part.type);
    const shared = onboardPins(definition);
    if (shared.size === 0) return [];
    const notes = onboardPinNotes(definition);
    // ピンは 1 番から順に並ぶ (`render/parts.ts` が名前を当てるのと同じ並び)。
    return (definition?.pins ?? []).flatMap((name, index) => {
      const owners = shared.get(name);
      const hole = part.pins[index]?.address;
      if (owners === undefined || hole === undefined || !touched.has(holeKey(hole))) return [];
      return [notice(
        `${safeToken(part.id)}.${safeToken(name)} はボードに載った ${owners.map(safeToken).join('・')} にもつながっています`
        + ' (FPGA の同じピン)。ボードの部品と信号がぶつからないか確かめます'
        + (notes.get(name) ?? []).map((note) => `。${note.replace(/。$/, '')}`).join(''),
        part.line,
      )];
    });
  });
}

const holeKey = (address: Address): string => `${address.row}:${address.col}`;
