import { measured } from '../format.ts';
import type { Measured } from '../types.ts';
import { responseOf, summaryOf } from './ac.ts';
import type { Response } from './ac.ts';

type Complex = { readonly real: Float64Array; readonly imag: Float64Array | null };

/** S パラメータ (dB と位相)。 */
export type Scattering = { readonly s11: Response; readonly s21: Response; readonly s12: Response; readonly s22: Response };

/**
 * 両端に基準の抵抗をつなぎ、片側の電源を 2 V にして回した電圧から求める。整合していれば口の電圧は 1 V なので、
 * 反射は (口の電圧 − 1)、透過は反対側の口の電圧そのもの。ngspice の `.sp` と同じ値になる。
 */
export function scatteringOf(
  hertz: Float64Array,
  forward: { readonly first: Complex; readonly second: Complex },
  backward: { readonly first: Complex; readonly second: Complex },
): Scattering {
  const reflected = ({ real, imag }: Complex): Complex => ({ real: real.map((value) => value - 1), imag });
  const read = (value: Complex): Response => responseOf(hertz, value, null);
  return { s11: read(reflected(forward.first)), s21: read(forward.second), s12: read(backward.first), s22: read(reflected(backward.second)) };
}

/** 行きと帰りが同じか (受動の回路なら同じになる)。 */
export const isReciprocal = ({ s21, s12 }: Scattering): boolean => s21.decibels.every((value, i) => Math.abs(value - (s12.decibels[i] as number)) < 0.01);

export function measureScattering(all: Scattering): readonly Measured[] {
  const { peak, peakAt, low, high } = summaryOf(all.s21);
  const edge = (key: string, side: string, value: number | null): readonly Measured[] => (value === null ? [] : [measured(key, `S21 の −3 dB (${side})`, value, 'Hz')]);
  const lowest = (key: 's11' | 's22', name: string): readonly Measured[] => {
    const { hertz, decibels } = all[key];
    const at = decibels.reduce((best, value, i) => (value < (decibels[best] as number) ? i : best), 0);
    const size = Math.min(10 ** ((decibels[at] ?? 0) / 20), 1);
    const swr = (1 + size) / (1 - size);
    return [
      measured(`${key}.min`, `${name} がいちばん低い所`, decibels[at] ?? 0, 'dB'),
      measured(`${key}.minHz`, 'その周波数', hertz[at] ?? 0, 'Hz'),
      ...(swr > 1e4 ? [] : [{ key: `${key}.swr`, label: `そこでの SWR (${key === 's11' ? '入口' : '出口'})`, value: swr, unit: '', text: String(Number(swr.toPrecision(4))) }]),
    ];
  };
  return [
    measured('s21.max', 'S21 の山', peak, 'dB'),
    measured('s21.maxHz', 'その周波数', peakAt, 'Hz'),
    ...edge('s21.lowHz', '低い側', low),
    ...edge('s21.highHz', '高い側', high),
    ...lowest('s11', 'S11'),
    ...lowest('s22', 'S22'),
    ...(isReciprocal(all) ? [] : [measured('s12.max', 'S12 の山', summaryOf(all.s12).peak, 'dB')]),
  ];
}
