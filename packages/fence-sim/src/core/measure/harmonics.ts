import { measured, quantity } from '../format.ts';
import type { Measured } from '../types.ts';

/** 高調波の、基本波に対する大きさ (dB) と割合 (%)。周波数ごと。 */
export type Harmonics = { readonly hertz: ArrayLike<number>; readonly second: readonly number[]; readonly third: readonly number[] };

type Complex = { readonly real: ArrayLike<number>; readonly imag: ArrayLike<number> | null };
const sizes = ({ real, imag }: Complex): readonly number[] => Array.from(real, (re, i) => Math.hypot(re, imag?.[i] ?? 0));

/** 基本波が出口に出ていない点は 0 にする。 */
export function harmonicsOf(hertz: ArrayLike<number>, fundamental: Complex, second: Complex, third: Complex): Harmonics {
  const base = sizes(fundamental);
  const ratio = (part: Complex): readonly number[] => sizes(part).map((value, i) => ((base[i] ?? 0) > 1e-15 ? (100 * value) / (base[i] as number) : 0));
  return { hertz, second: ratio(second), third: ratio(third) };
}

/** これより大きい割合では、小さい振幅の見積もりが合わない。 */
export const TOO_LARGE_PERCENT = 10;
/** 線形の回路でも計算の残りかすが出る。 */
export const LINEAR_PERCENT = 1e-9;

export const decibelsOf = (percents: readonly number[]): readonly number[] => percents.map((value) => 20 * Math.log10(Math.max(value, 1e-9) / 100));

export function measureHarmonics({ hertz, second, third }: Harmonics): readonly Measured[] {
  const rows = (key: string, name: string, percents: readonly number[]): readonly Measured[] => {
    const at = percents.reduce((best, value, i) => (value > (percents[best] as number) ? i : best), 0);
    const worst = percents[at] ?? 0;
    return [
      { key: `${key}.max`, label: `${name}のひずみがいちばん大きい所`, value: worst, unit: '%', text: worst < LINEAR_PERCENT ? '0 %' : `${Number(worst.toPrecision(4))} % (${quantity(20 * Math.log10(worst / 100), 'dB')})` },
      measured(`${key}.maxHz`, 'その周波数', hertz[at] ?? 0, 'Hz'),
    ];
  };
  return [...rows('hd2', '2 次', second), ...rows('hd3', '3 次', third)];
}
