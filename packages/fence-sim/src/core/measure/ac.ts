import { measured, unmeasured } from '../format.ts';
import type { Measured } from '../types.ts';

/** 周波数ごとの利得 (dB) と位相 (度。飛びをならしてある)。 */
export type Response = {
  readonly hertz: readonly number[];
  readonly decibels: readonly number[];
  readonly degrees: readonly number[];
};

type Complex = { readonly real: Float64Array; readonly imag: Float64Array | null };

/** 出口 ÷ 入口。入口が無ければ (電流源)、出口の電圧そのもの。 */
export function responseOf(hertz: Float64Array, output: Complex, input: Complex | null): Response {
  const decibels: number[] = [];
  const degrees: number[] = [];
  for (let i = 0; i < hertz.length; i += 1) {
    const [a, b] = [output.real[i] ?? 0, output.imag?.[i] ?? 0];
    const [c, d] = input === null ? [1, 0] : [input.real[i] ?? 0, input.imag?.[i] ?? 0];
    const below = c * c + d * d;
    const [re, im] = [(a * c + b * d) / below, (b * c - a * d) / below];
    decibels.push(Math.max(20 * Math.log10(Math.hypot(re, im)), -400));
    const raw = (Math.atan2(im, re) * 180) / Math.PI;
    const last = degrees.at(-1);
    degrees.push(last === undefined ? raw : raw - 360 * Math.round((raw - last) / 360));
  }
  return { hertz: [...hertz], decibels, degrees };
}

/** `level` を横切る周波数。周波数は対数で、利得は dB で内挿する。 */
function crossing({ hertz, decibels }: Response, level: number, from: number, step: 1 | -1): number | null {
  for (let i = from; decibels[i + step] !== undefined; i += step) {
    const [near, far] = [decibels[i] as number, decibels[i + step] as number];
    if (near < level || far >= level) continue;
    const ratio = (near - level) / (near - far);
    const [a, b] = [Math.log(hertz[i] as number), Math.log(hertz[i + step] as number)];
    return Math.exp(a + (b - a) * ratio);
  }
  return null;
}

export type AcSummary = { readonly peak: number; readonly peakAt: number; readonly low: number | null; readonly high: number | null };

export function summaryOf(response: Response): AcSummary {
  const { hertz, decibels } = response;
  const peak = decibels.reduce((best, value) => Math.max(best, value), -Infinity);
  // 平らな山では左右の端に寄らないよう、山から 0.01 dB 以内の真ん中を採る。
  const top = decibels.flatMap((value, index) => (value >= peak - 0.01 ? [index] : []));
  const at = decibels.indexOf(peak);
  const [first = at, last = at] = [top[0], top.at(-1)];
  const flat = top.length === last - first + 1;
  return {
    peak,
    peakAt: hertz[flat ? Math.round((first + last) / 2) : at] ?? 0,
    low: crossing(response, peak - 3, at, -1),
    high: crossing(response, peak - 3, at, 1),
  };
}

export function measureAc(response: Response, gain: boolean): readonly Measured[] {
  const { peak, peakAt, low, high } = summaryOf(response);
  const what = gain ? '利得' : '出口の電圧 (1 V が 0 dB)';
  const edge = (key: string, side: string, value: number | null): Measured =>
    (value === null
      ? unmeasured(key, `−3 dB (${side})`, 'Hz', '回した範囲の中に無い')
      : measured(key, `−3 dB (${side})`, value, 'Hz'));
  return [
    measured('peakDb', `${what}の山`, peak, 'dB'),
    ...(gain ? [{ key: 'peakRatio', label: '同じ山の倍率', value: 10 ** (peak / 20), unit: '倍', text: `${Number((10 ** (peak / 20)).toPrecision(4))} 倍` }] : []),
    measured('peakHz', '山の周波数', peakAt, 'Hz'),
    edge('lowHz', '低い側', low),
    edge('highHz', '高い側', high),
    ...(low === null || high === null ? [] : [measured('bandwidthHz', '帯域幅', high - low, 'Hz')]),
  ];
}
