import type { PinSide } from '../parts.ts';
import { POWER_LIBRARY } from './powerSymbol.ts';
import type { Mm } from './sheet.ts';

/**
 * 割り当てる KiCad の記号が無い種類に作る、自前の箱の記号 (52 の docs/215)。
 * **ピンはフェンスの図のピンの場所にそのまま置く**ので、線を足さなくてもつながりが変わらない。
 */

/** `at` は記号の置き場からの離れ (mm。y は上向き)。 */
export type BoxPin = { readonly number: string; readonly name: string; readonly at: Mm; readonly side: PinSide };

const MIN_MM = 2.54;
const round = (value: number): number => Math.round(value * 1e4) / 1e4 + 0;
const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')}"`;
const FONT = '(effects (font (size 1.27 1.27)))';
const LINE = '(stroke (width 0) (type default)) (fill (type none))';
const polyline = (...points: readonly Mm[]): string => `(polyline (pts ${points.map(([x, y]) => `(xy ${round(x)} ${round(y)})`).join(' ')}) ${LINE})`;
/** ピンの線の向き (胴へ向かう)。 */
const ANGLES: Readonly<Record<PinSide, number>> = { left: 0, right: 180, top: 270, bottom: 90 };

/** 両端だけの部品: 2 点の間に、傾きに合わせた四角と、両端までの線。 */
function betweenTwo([from, to]: readonly [Mm, Mm]): string {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / length, dy / length];
  const [half, side] = [Math.min(length / 4, 2.54), Math.min(length / 6, 1.27)];
  const middle: Mm = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const at = (along: number, off: number): Mm => [middle[0] + ux * along - uy * off, middle[1] + uy * along + ux * off];
  return [polyline(at(-half, side), at(half, side), at(half, -side), at(-half, -side), at(-half, side)), polyline(from, at(-half, 0)), polyline(at(half, 0), to)].join(' ');
}

/** KiCad の字 1 文字の幅の見積もりと、ピンから胴の角までの空き (mm)。 */
const CHAR_MM = 1.1;
const EDGE_MM = 1.27;
/** 胴の四角 (左・下・右・上)。ピンの出る辺はピンの場所に合わせ、ほかの辺は、ピンの名前が枠に掛からないだけ外へ広げる。 */
export function boxBounds(pins: readonly BoxPin[]): readonly [number, number, number, number] {
  const has = (side: PinSide): boolean => pins.some((pin) => pin.side === side);
  const room = Math.max(MIN_MM, Math.max(...pins.map(({ name }) => name.length)) * CHAR_MM + EDGE_MM);
  const spread = (values: readonly number[], isLow: boolean, isHigh: boolean): readonly [number, number] => {
    const [low, high] = [Math.min(...values) - (isLow ? 0 : EDGE_MM), Math.max(...values) + (isHigh ? 0 : EDGE_MM)];
    const lack = isLow === isHigh ? 0 : Math.max(0, room - (high - low));
    return [low - (isLow ? 0 : lack), high + (isHigh ? 0 : lack)];
  };
  const [left, right] = spread(pins.map(({ at }) => at[0]), has('left'), has('right'));
  const [bottom, top] = spread(pins.map(({ at }) => at[1]), has('bottom'), has('top'));
  return [left, bottom, right, top];
}

/** 図面に埋める記号の字。`ends` があれば、2 端子の形に描く。 */
export function boxSymbolText(name: string, pins: readonly BoxPin[], ends: readonly [Mm, Mm] | null): string {
  const [left, bottom, right, top] = boxBounds(pins);
  const body = ends === null ? `(rectangle (start ${round(left)} ${round(top)}) (end ${round(right)} ${round(bottom)}) ${LINE})` : betweenTwo(ends);
  const field = (key: string, value: string): string => `(property "${key}" ${quoted(value)} (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))`;
  const lines = pins.map((pin) => `(pin passive line (at ${round(pin.at[0])} ${round(pin.at[1])} ${ANGLES[pin.side]}) (length 0) (name ${quoted(pin.name)} ${FONT}) (number ${quoted(pin.number)} ${FONT}))`);
  return `(symbol ${quoted(`${POWER_LIBRARY}:${name}`)} (pin_numbers (hide yes)) (pin_names (offset 0.508)${ends === null ? '' : ' (hide yes)'}) (exclude_from_sim no) (in_bom yes) (on_board yes)`
    + ` ${field('Reference', 'U')} ${field('Value', name)} ${field('Footprint', '')} ${field('Datasheet', '')}`
    + ` (symbol ${quoted(`${name}_0_1`)} ${body}) (symbol ${quoted(`${name}_1_1`)} ${lines.join(' ')}))`;
}
