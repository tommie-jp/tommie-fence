import { icPinLine } from '../icPinLine.ts';
import { KICAD, kicadPinSpot } from '../kicadPart.ts';
import { partTypeOf, pinAxis } from '../parts.ts';
import { gridPinLine } from '../pinGrid.ts';
import type { MultiTerminalPart } from '../types.ts';
import { isNearlyZero } from './address.ts';
import type { Address } from './address.ts';

/** ピンから番地へ `--` で引いた線が、縦か横にまっすぐ入るか。 */
export function reachesStraight(part: MultiTerminalPart, pin: string, cell: Address, pitch: number): boolean {
  const type = partTypeOf(part);
  // **向きを渡す。** 記号を回すとピンの乗る中心線も回るので、渡さないと
  // 回した部品では正しく引いた線に「斜めです」と言い、斜めの線を黙って通す。
  const axis = type === null ? null : pinAxis(type, pin, part.turn);
  // 交点の間の番地は小数なので、丸めの残りを 0 として見る
  // (`===` だと、揃っている線に「斜めです」と言ってしまう)。
  if (axis === 'h' && isNearlyZero(cell.row - part.at.row)) return true;
  if (axis === 'v' && isNearlyZero(cell.col - part.at.col)) return true;
  // KiCad の記号は、ピンの先から直角に出る線もまっすぐ (先の場所の行か列が合えばよい)。
  if (part.type === KICAD) {
    const spot = kicadPinSpot(part.id, part.value, pin, part.at, pitch, part.turn);
    return spot !== null && (isNearlyZero(cell.row - spot.row) || isNearlyZero(cell.col - spot.col));
  }
  // **番地の刻みに乗った箱** (DIP・ボード・機器・ピンヘッダ) はピンの行 (列) を数えて見る。
  // 中心線に乗らないピンでも、その行の番地へはまっすぐ届く。
  const line = type === null ? null : gridPinLine(type, pin, part.turn, part.at, pitch) ?? icPinLine(part, pin, pitch);
  if (line === null) return false;
  return isNearlyZero(line.axis === 'h' ? cell.row - line.value : cell.col - line.value);
}
