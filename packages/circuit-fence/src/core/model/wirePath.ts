import { cellOf } from '../types.ts';
import type { Endpoint, WireSpec } from '../types.ts';
import { cornerOf } from './address.ts';

/** 平面の 1 点。単位は呼ぶ側が決める (番地の目盛り・px)。 */
export type PathPoint = { readonly x: number; readonly y: number };

/**
 * 配線が通る折れ線。`-|` は先に横・`|-` は先に縦 (TikZ と同じ)。曲がり角が端に乗れば曲げない。
 *
 * 端の位置は呼ぶ側が渡す (ピンの位置は部品の形で決まるので、ここでは分からない)。
 */
export function bentPoints(
  { from: fromEnd, to: toEnd, operator }: Pick<WireSpec, 'operator'> & { readonly from: Endpoint; readonly to: Endpoint },
  from: PathPoint,
  to: PathPoint,
): readonly PathPoint[] {
  const fromCell = cellOf(fromEnd);
  const toCell = cellOf(toEnd);
  const isStraight = fromCell !== null && toCell !== null
    ? cornerOf(fromCell, toCell, operator) === null
    : operator === '--' || from.x === to.x || from.y === to.y;
  if (isStraight) return [from, to];
  return [from, operator === '-|' ? { x: to.x, y: from.y } : { x: from.x, y: to.y }, to];
}
