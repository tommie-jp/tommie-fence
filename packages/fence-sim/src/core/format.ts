import type { Measured } from './types.ts';

const PREFIXES = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']] as const;

/** 有効数字を決めて、`1e-7` の形にならない字にする。 */
export const plain = (value: number, digits: number): string => {
  const text = String(Number(value.toPrecision(digits)));
  return text.includes('e') ? Number(text).toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : text;
};

/** 接頭辞をつけた字 (`1.59 kHz`)。dB・度・% には接頭辞を付けない。 */
export function quantity(value: number, unit: string, digits = 4): string {
  if (unit === 'dB' || unit === '°' || unit === '%') return `${Number(value.toFixed(2))} ${unit}`;
  // 計算の残りかす (1e-15 V など) は 0 と言う。
  if (Math.abs(value) < 1e-14) return `0 ${unit}`;
  const size = Math.abs(Number(value.toPrecision(digits)));
  const [scale, prefix] = PREFIXES.find(([step]) => size >= step) ?? [1e-12, 'p'];
  return `${plain(value / scale, digits)} ${prefix}${unit}`;
}

export const measured = (key: string, label: string, value: number, unit: string): Measured =>
  ({ key, label, value, unit, text: quantity(value, unit) });

export const unmeasured = (key: string, label: string, unit: string, why: string): Measured =>
  ({ key, label, value: null, unit, text: why });

/** 縦に 4 つまでの桁で、軸に載せる接頭辞を選ぶ。 */
export function axisScale(largest: number): { readonly scale: number; readonly prefix: string } {
  const [scale, prefix] = PREFIXES.find(([step]) => largest >= step) ?? [1e-12, 'p'];
  return { scale, prefix };
}

export const digits = (value: number): string => plain(value, 6);
