import { isSameSpot, netText, spotKey } from './sheet.ts';
import type { LibPin, LibSymbol, Mm, Sheet, SheetSymbol } from './sheet.ts';
import { sheetOffset } from './units.ts';

/** 図面に置いた記号のピン (52 の docs/215)。 */

export const FLAG = 'PWR_FLAG';

/** 電源の印の名前を、値の欄ではなくピンの名前から取る版 (KiCad の `FixLegacyPowerSymbolMismatches`)。 */
const POWER_BY_VALUE_SINCE = 20230221;

/**
 * 電源の印の、ネットの名前。**ピンが `power_in` の印だけ**が、名前でつながる。`PWR_FLAG` のように電気を出す印は
 * 置いた所とだけつながるので null (KiCad にネットリストを書かせて確かめた)。
 */
export function powerNetOf({ version }: Pick<Sheet, 'version'>, found: LibSymbol, { value }: Pick<SheetSymbol, 'value'>): string | null {
  if (found.name === FLAG || found.pins[0]?.electrical !== 'power_in') return null;
  return netText(version < POWER_BY_VALUE_SINCE && found.powerName !== null ? found.powerName : value);
}

export type PlacedPin = { readonly pin: LibPin; readonly at: Mm; readonly heading: number };

/** 図面に置いた記号の、ピンの結ぶ端の場所。 */
export function placedPins(found: LibSymbol, { at, angle, mirror, unit }: SheetSymbol): readonly PlacedPin[] {
  const here = found.pins.filter((pin) => pin.unit === 0 || pin.unit === unit || found.units === 1);
  // 電源の印が使うのは 1 本目だけ。
  return (found.isPower ? here.slice(0, 1) : here).map((pin) => {
    const [dx, dy] = sheetOffset([pin.x, pin.y], angle, mirror);
    const turn = pin.angle * Math.PI / 180;
    const [hx, hy] = sheetOffset([Math.cos(turn), Math.sin(turn)], angle, mirror);
    return { pin, at: [at[0] + dx, at[1] + dy], heading: Math.round(Math.atan2(hy, hx) * 180 / Math.PI) };
  });
}

const NEAR = 1e-6;

/** 点が線の途中 (両端を除く) に乗っているか。 */
export function isOn([a, b]: readonly [Mm, Mm], p: Mm): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) > NEAR) return false;
  const along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx ** 2 + dy ** 2);
  return along > NEAR && along < 1 - NEAR;
}

/**
 * 線の途中をつなぐ所。**丸と、名札だけ。** ただし、ピン・電源の印・つながない印のある所の名札は、線が 1 本しか
 * 来ていなければ、その相手とだけつながり、下を通る線にはつながらない (KiCad にネットリストを書かせて確かめた)。
 */
export function cutSpots(sheet: Sheet): readonly Mm[] {
  const taken = new Set([
    ...sheet.noConnects,
    ...sheet.symbols.flatMap((symbol) => { const found = sheet.library.get(symbol.shape); return found === undefined ? [] : placedPins(found, symbol).map(({ at }) => at); }),
  ].map(spotKey));
  const ends = new Map<string, number>();
  for (const wire of sheet.wires) for (const key of new Set(wire.map(spotKey))) ends.set(key, (ends.get(key) ?? 0) + 1);
  const isShared = (at: Mm): boolean => {
    let count = ends.get(spotKey(at)) ?? 0;
    return count > 1 || sheet.wires.some((wire) => isOn(wire, at) && !wire.some((end) => isSameSpot(end, at)) && (count += 1) > 1);
  };
  const labels = sheet.labels.map(({ at }) => at).filter((at) => !taken.has(spotKey(at)) || isShared(at));
  return [...new Map([...labels, ...sheet.junctions].map((at) => [spotKey(at), at])).values()];
}

/** 重ねて引いた線は 1 本に数える。 */
export const distinctWires = ({ wires }: Pick<Sheet, 'wires'>): Sheet['wires'] => [...new Map(wires.map((one) => [one.map(spotKey).sort().join('|'), one])).values()];
