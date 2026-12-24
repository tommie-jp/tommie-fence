import { measured } from '../format.ts';
import type { Measured } from '../types.ts';
import type { Wave } from './tran.ts';

/**
 * 自分で発振する回路 (555 など) の周波数。**電源に周波数が無いときだけ使う。**
 *
 * 記録の後ろの半分で、山と谷の真ん中を上へ横切る時刻から数える。揃って繰り返していると言えるときだけ返す
 * (減っていく揺れや、1 度だけの立ち上がりを発振と言わない)。
 */
export type Rhythm = { readonly hertz: number; /** 真ん中より上にいる時間の割合 (0〜1)。 */ readonly high: number };

/** 数えるのに要る周期の数、周期のそろい方 (割合)、いちばん小さい振れがいちばん大きい振れに対して要る割合。 */
const MIN_PERIODS = 3;
const EVEN = 0.05;
const STEADY = 0.8;

export function rhythmOf({ time, value }: Wave): Rhythm | null {
  const [first, last] = [time[0] ?? 0, time.at(-1) ?? 0];
  const from = time.findIndex((at) => at >= (first + last) / 2);
  if (from < 0) return null;
  let [low, high] = [Infinity, -Infinity];
  for (let i = from; i < value.length; i += 1) {
    low = Math.min(low, value[i] as number);
    high = Math.max(high, value[i] as number);
  }
  if (high - low < 1e-3) return null;
  const middle = (low + high) / 2;
  const [ups, downs]: [number[], number[]] = [[], []];
  const swings: { low: number; high: number }[] = [];
  for (let i = from + 1; i < value.length; i += 1) {
    const [a, b] = [value[i - 1] as number, value[i] as number];
    const at = (time[i - 1] as number) + (((time[i] as number) - (time[i - 1] as number)) * (middle - a)) / (b - a);
    if (a < middle && b >= middle) {
      ups.push(at);
      swings.push({ low: b, high: b });
    } else if (a >= middle && b < middle && ups.length > 0) downs.push(at);
    const swing = swings.at(-1);
    if (swing === undefined) continue;
    swing.low = Math.min(swing.low, b);
    swing.high = Math.max(swing.high, b);
  }
  const periods = ups.slice(1).map((at, index) => at - (ups[index] as number));
  if (periods.length < MIN_PERIODS) return null;
  const mean = periods.reduce((sum, period) => sum + period, 0) / periods.length;
  if (periods.some((period) => Math.abs(period / mean - 1) > EVEN)) return null;
  // 終わりの 1 つは途中で切れているので見ない。
  if (swings.slice(0, -1).some((swing) => swing.high - swing.low < (high - low) * STEADY)) return null;
  const above = periods.reduce((sum, _, index) => sum + ((downs[index] ?? 0) - (ups[index] ?? 0)), 0);
  return { hertz: 1 / mean, high: above / (mean * periods.length) };
}

export const measureRhythm = ({ hertz, high }: Rhythm, name: string): readonly Measured[] => [
  measured(`${name}.hertz`, `${name} の周波数 (波形から)`, hertz, 'Hz'),
  measured(`${name}.high`, `${name} が高いほうにいる割合`, high * 100, '%'),
];
