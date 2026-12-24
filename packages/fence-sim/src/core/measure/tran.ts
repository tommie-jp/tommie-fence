import { measured, unmeasured } from '../format.ts';
import type { Measured } from '../types.ts';

export type Wave = { readonly time: Float64Array; readonly value: Float64Array };

const PER_PERIOD = 512;
const HARMONICS = 9;
/** 基本波が振れ幅のこれだけも無ければ (両波整流の出口など)、ひずみ率は意味を持たない。 */
const MIN_FUNDAMENTAL = 0.05;
/** THD を測るのに要る周期の数と、1 周期あたりの点の数。 */
const MIN_POINTS_PER_PERIOD = 40;
/** 山から p-p の 2 % 以内にいる時間の割合。正弦波は約 9 %。これより長ければ潰れとみなす。 */
const FLAT_BAND = 0.02;
const FLAT_SHARE = 0.16;

/** `at` の時刻の値 (直線で内挿)。`hint` は前に見つけた場所。 */
function resample({ time, value }: Wave, start: number, step: number, count: number): Float64Array {
  const result = new Float64Array(count);
  let i = 0;
  for (let k = 0; k < count; k += 1) {
    const at = start + step * k;
    while (i + 2 < time.length && (time[i + 1] as number) < at) i += 1;
    const [t0, t1] = [time[i] as number, time[i + 1] as number];
    const [v0, v1] = [value[i] as number, value[i + 1] as number];
    result[k] = t1 === t0 ? v1 : v0 + ((v1 - v0) * (at - t0)) / (t1 - t0);
  }
  return result;
}

/** 電源の周波数の整数個ぶんの窓。始めの落ち着かない所を避けて、後ろの半分から採る。 */
export function steadyWindow({ time }: Wave, frequency: number | null): { readonly start: number; readonly periods: number } | null {
  if (frequency === null || time.length < 3) return null;
  const [first, last] = [time[0] as number, time.at(-1) as number];
  const cycles = Math.floor((last - first) * frequency + 1e-6);
  if (cycles < 1) return null;
  const periods = Math.min(Math.max(Math.floor(cycles / 2), 1), 50);
  return { start: Math.max(last - periods / frequency, first), periods };
}

/** 基本波に対する高調波の割合 (%)。 */
function distortion(samples: Float64Array, periods: number): { readonly amplitude: number; readonly thd: number } {
  const level = (cycles: number): number => {
    let [re, im] = [0, 0];
    for (let k = 0; k < samples.length; k += 1) {
      const angle = (2 * Math.PI * cycles * k) / samples.length;
      re += (samples[k] as number) * Math.cos(angle);
      im += (samples[k] as number) * Math.sin(angle);
    }
    return (2 * Math.hypot(re, im)) / samples.length;
  };
  const amplitude = level(periods);
  const rest = Array.from({ length: HARMONICS - 1 }, (_, index) => level(periods * (index + 2)));
  return { amplitude, thd: (100 * Math.hypot(...rest)) / amplitude };
}

const shareNear = (samples: Float64Array, inside: (value: number) => boolean): number => samples.filter(inside).length / samples.length;

export type TranOptions = { readonly name: string; readonly key: string; readonly frequency: number | null; readonly sine: boolean; readonly unit?: 'V' | 'A' };

export function measureTran(wave: Wave, { name, key, frequency, sine, unit = 'V' }: TranOptions): readonly Measured[] {
  const window = steadyWindow(wave, frequency);
  const [first, last] = [wave.time[0] ?? 0, wave.time.at(-1) ?? 0];
  // 窓が決まらないとき (周波数が無い) は、回した全部を等間隔に取り直して見る。
  const count = window === null ? 4096 : PER_PERIOD * window.periods;
  const [start, length] = window === null ? [first, last - first] : [window.start, window.periods / (frequency as number)];
  const samples = resample(wave, start, length / count, count);
  // 山と谷は取り直す前の点からも拾う (細い山を落とさない)。
  let [low, high] = [Infinity, -Infinity];
  const see = (value: number): void => {
    low = Math.min(low, value);
    high = Math.max(high, value);
  };
  samples.forEach(see);
  wave.time.forEach((time, index) => {
    if (time >= start) see(wave.value[index] as number);
  });
  const mean = samples.reduce((sum, value) => sum + value, 0) / count;
  const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / count);
  const rows = [
    measured(`${key}.max`, `${name} の最大`, high, unit),
    measured(`${key}.min`, `${name} の最小`, low, unit),
    measured(`${key}.pp`, `${name} の p-p`, high - low, unit),
    measured(`${key}.mean`, `${name} の平均`, mean, unit),
    measured(`${key}.rms`, `${name} の実効値`, rms, unit),
    measured(`${key}.end`, `${name} の終わりの値`, wave.value.at(-1) ?? 0, unit),
  ];
  if (!sine || window === null || high - low < 1e-9) return rows;
  const inside = wave.time.reduce((sum, time) => sum + (time >= window.start ? 1 : 0), 0) / window.periods;
  if (inside < MIN_POINTS_PER_PERIOD) {
    return [...rows, unmeasured(`${key}.thd`, `${name} のひずみ率`, '%', `刻みが粗くて測れません (1 周期に ${MIN_POINTS_PER_PERIOD} 点より多く)`)];
  }
  const { thd, amplitude } = distortion(samples, window.periods);
  if (amplitude < ((high - low) / 2) * MIN_FUNDAMENTAL) {
    return [...rows, unmeasured(`${key}.thd`, `${name} のひずみ率`, '%', '電源と同じ周波数の成分がほとんど無いので測れません')];
  }
  const band = (high - low) * FLAT_BAND;
  const top = shareNear(samples, (value) => value >= high - band) > FLAT_SHARE;
  const bottom = shareNear(samples, (value) => value <= low + band) > FLAT_SHARE;
  const side = top && bottom ? '上と下が潰れている' : top ? '上が潰れている' : bottom ? '下が潰れている' : '潰れは見えない';
  return [
    ...rows,
    measured(`${key}.thd`, `${name} のひずみ率`, thd, '%'),
    { key: `${key}.clipped`, label: `${name} の波形`, value: top || bottom ? 1 : 0, unit: '', text: side },
  ];
}
