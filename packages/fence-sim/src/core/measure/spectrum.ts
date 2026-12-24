import { measured, quantity, unmeasured } from '../format.ts';
import type { Measured } from '../types.ts';
import type { Wave } from './tran.ts';

/**
 * 時間波形を周波数の成分に分ける。
 *
 * 窓の長さは**電源の周期の整数倍**に揃える (揃っていれば窓関数は要らず、すそも広がらない)。電源が何個もあって揃わないとき、
 * 自分で発振する回路で周期が分からないときは、ハンの窓を掛けて、そう言う。
 * レベルは dBV (正弦波の**実効値**。1 V 0-p が −3.01 dBV) — spectrum フェンスと同じ数え方。
 */
export type Spectrum = {
  readonly hertz: Float64Array;
  /** dBV (実効値)。 */
  readonly levels: Float64Array;
  /** 周期の整数倍に揃っているか。 */
  readonly aligned: boolean;
  /** 見た長さ (秒)。 */
  readonly length: number;
};

const MAX_BITS = 17;
const MIN_BITS = 10;
const FLOOR = 1e-12;
const HARMONICS = 9;
const SHOWN_PEAKS = 10;
/** いちばん大きい成分からこれより下は、計算の誤差と見分けられない。 */
export const TRUSTED_RANGE = 100;

/** 隣の刻みとこれより違えば、折れ目とみなして直線でつなぐ。 */
const EVEN = 4;

/** `at` の値。なめらかな所は前後 4 点の 3 次式、縁の近くは直線でつなぐ (直線だけだと、内挿の誤差が高い周波数に出る)。 */
function valueAt({ time, value }: Wave, i: number, at: number): number {
  const [t1, t2, v1, v2] = [time[i] as number, time[i + 1] as number, value[i] as number, value[i + 1] as number];
  if (t2 === t1) return v2;
  const linear = v1 + ((v2 - v1) * (at - t1)) / (t2 - t1);
  if (i < 1 || i + 2 >= time.length) return linear;
  const [t0, t3] = [time[i - 1] as number, time[i + 2] as number];
  const [before, here, after] = [t1 - t0, t2 - t1, t3 - t2];
  if (Math.max(before, here, after) > EVEN * Math.min(before, here, after)) return linear;
  const [v0, v3] = [value[i - 1] as number, value[i + 2] as number];
  return (v0 * (at - t1) * (at - t2) * (at - t3)) / ((t0 - t1) * (t0 - t2) * (t0 - t3))
    + (v1 * (at - t0) * (at - t2) * (at - t3)) / ((t1 - t0) * (t1 - t2) * (t1 - t3))
    + (v2 * (at - t0) * (at - t1) * (at - t3)) / ((t2 - t0) * (t2 - t1) * (t2 - t3))
    + (v3 * (at - t0) * (at - t1) * (at - t2)) / ((t3 - t0) * (t3 - t1) * (t3 - t2));
}

/** 長さ 2^n の FFT (その場で書き替える)。 */
export function transform(re: Float64Array, im: Float64Array): void {
  const count = re.length;
  for (let i = 1, j = 0; i < count; i += 1) {
    let bit = count >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let span = 2; span <= count; span *= 2) {
    const half = span / 2;
    for (let k = 0; k < half; k += 1) {
      const angle = (-2 * Math.PI * k) / span;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let a = k; a < count; a += span) {
        const b = a + half;
        const [br, bi] = [re[b] as number, im[b] as number];
        const [tr, ti] = [br * c - bi * s, br * s + bi * c];
        re[b] = (re[a] as number) - tr;
        im[b] = (im[a] as number) - ti;
        re[a] = (re[a] as number) + tr;
        im[a] = (im[a] as number) + ti;
      }
    }
  }
}

const whole = (value: number): boolean => Math.abs(value - Math.round(value)) < 1e-6 * Math.max(value, 1);

/** どの電源の周期でも整数倍になる、いちばん長い窓。無ければ null。 */
export function alignedLength(available: number, frequencies: readonly number[]): number | null {
  if (frequencies.length === 0) return null;
  const slowest = Math.min(...frequencies);
  for (let cycles = Math.min(Math.floor(available * slowest * (1 + 1e-9) + 1e-9), 1e5); cycles >= 1; cycles -= 1) {
    const length = cycles / slowest;
    if (frequencies.every((hertz) => whole(hertz * length))) return length;
  }
  return null;
}

/** `from` 秒より後ろを使う。`step` は回した刻み (これより細かい所は意味を持たない)。 */
export function spectrumOf(wave: Wave, from: number, step: number, frequencies: readonly number[]): Spectrum | null {
  const { time } = wave;
  const last = time.at(-1) ?? 0;
  const available = last - Math.max(from, time[0] ?? 0);
  if (time.length < 8 || !(available > 0)) return null;
  const period = alignedLength(available, frequencies);
  const length = period ?? available;
  const bits = Math.min(Math.max(Math.ceil(Math.log2(length / step)), MIN_BITS), MAX_BITS);
  const count = 2 ** bits;
  const [re, im] = [new Float64Array(count), new Float64Array(count)];
  const start = last - length;
  for (let k = 0, i = 0; k < count; k += 1) {
    const at = start + (length * k) / count;
    while (i + 2 < time.length && (time[i + 1] as number) < at) i += 1;
    re[k] = valueAt(wave, i, at);
  }
  if (period === null) {
    // 直流を引いてから掛ける (引かないと、直流のすそが低い周波数を埋める)。
    const mean = re.reduce((sum, value) => sum + value, 0) / count;
    for (let k = 0; k < count; k += 1) re[k] = ((re[k] as number) - mean) * (1 - Math.cos((2 * Math.PI * k) / count));
  }
  transform(re, im);
  const shown = Math.min(count / 2, Math.floor(length / (2 * step)) + 1);
  const hertz = Float64Array.from({ length: shown }, (_, k) => k / length);
  const levels = Float64Array.from({ length: shown }, (_, k) => {
    const peak = (Math.hypot(re[k] as number, im[k] as number) * (k === 0 ? 1 : 2)) / count;
    return 20 * Math.log10(Math.max(k === 0 ? peak : peak / Math.SQRT2, FLOOR));
  });
  return { hertz, levels, aligned: period !== null, length };
}

export type Peak = { readonly hertz: number; readonly level: number };

/** 大きい順の山。ハンの窓では山が 2〜3 本の線にまたがるので、放物線で頂点を読む。 */
export function peaksOf({ hertz, levels, aligned }: Spectrum): readonly Peak[] {
  const top = levels.slice(1).reduce((best, value) => Math.max(best, value), -Infinity);
  const peaks: Peak[] = [];
  for (let k = 1; k + 1 < levels.length; k += 1) {
    const [a, b, c] = [levels[k - 1] as number, levels[k] as number, levels[k + 1] as number];
    if (b < top - TRUSTED_RANGE || b <= a && k > 1 || b < c) continue;
    const curve = a - 2 * b + c;
    const shift = aligned || curve >= 0 || k === 1 ? 0 : (a - c) / (2 * curve);
    peaks.push({ hertz: (hertz[k] as number) + shift * (hertz[1] as number), level: b - ((a - c) * shift) / 4 });
  }
  return peaks.sort((a, b) => b.level - a.level).slice(0, SHOWN_PEAKS);
}

const volts = (level: number): number => 10 ** (level / 20);

/** 電源が 1 つの周波数で揃っていれば基本波と高調波、そうでなければ大きい順の成分。 */
export function measureSpectrum(spectrum: Spectrum, name: string, frequency: number | null): readonly Measured[] {
  const { hertz, levels, aligned, length } = spectrum;
  if (frequency === null || !aligned) {
    const peaks = peaksOf(spectrum);
    return peaks.map((peak, index) => ({ key: `${name}.peak${index + 1}`, label: `${name} の ${quantity(peak.hertz, 'Hz')} の成分`, value: peak.level, unit: 'dBV', text: `${Number(peak.level.toFixed(2))} dBV` }));
  }
  const bins = Array.from({ length: HARMONICS }, (_, index) => Math.round(frequency * length) * (index + 1)).filter((bin) => bin < levels.length);
  const base = levels[bins[0] ?? 0] ?? -Infinity;
  const rows = bins.map((bin, index): Measured => {
    const level = levels[bin] as number;
    const [key, label] = [`${name}.h${index + 1}`, `${name} の${index === 0 ? '基本波' : ` ${index + 1} 次`} (${quantity(hertz[bin] as number, 'Hz')})`];
    if (level < base - TRUSTED_RANGE) return unmeasured(key, label, 'dBV', `基本波より ${TRUSTED_RANGE} dB 以上小さい (計算の誤差と見分けられない)`);
    return { key, label, value: level, unit: 'dBV', text: `${Number(level.toFixed(2))} dBV${index === 0 ? '' : ` (基本波より ${Number((level - base).toFixed(2))} dB)`}` };
  });
  const rest = bins.slice(1).map((bin) => volts(levels[bin] as number));
  const distortion = rest.length === 0 ? [] : [measured(`${name}.thd`, `${name} のひずみ率 (${bins.length} 次まで)`, (100 * Math.hypot(...rest)) / volts(base), '%')];
  return [...rows, ...distortion];
}
