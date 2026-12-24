import { measured, quantity } from '../format.ts';
import type { Measured } from '../types.ts';

/** 雑音の密度 (V/√Hz)。`parts` は、部品ごとの出口に出る分。 */
export type Noise = {
  readonly hertz: ArrayLike<number>;
  readonly output: ArrayLike<number>;
  /** 入口に直した密度。入口が電流源なら A/√Hz。 */
  readonly input: ArrayLike<number>;
  readonly parts: readonly { readonly part: string; readonly density: ArrayLike<number> }[];
};

/** 内訳に並べる部品の数。 */
const SHOWN_PARTS = 5;

/** 密度の 2 乗を周波数で足す。点の間は両対数で直線とみなす (桁ごとに点を打った結果を、そのまま台形で足すとずれる)。 */
export function powerOf(hertz: ArrayLike<number>, density: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i + 1 < hertz.length; i += 1) {
    const [f0, f1] = [hertz[i] as number, hertz[i + 1] as number];
    const [p0, p1] = [(density[i] as number) ** 2, (density[i + 1] as number) ** 2];
    if (f1 <= f0) continue;
    if (p0 <= 0 || p1 <= 0) {
      sum += ((p0 + p1) / 2) * (f1 - f0);
      continue;
    }
    const slope = Math.log(p1 / p0) / Math.log(f1 / f0);
    sum += Math.abs(slope + 1) < 1e-6 ? p0 * f0 * Math.log(f1 / f0) : (p1 * f1 - p0 * f0) / (slope + 1);
  }
  return sum;
}

const extreme = (values: ArrayLike<number>, better: (a: number, b: number) => boolean): number =>
  Array.from(values).reduce((best, value, index, all) => (better(value, all[best] as number) ? index : best), 0);

export function measureNoise({ hertz, output, input, parts }: Noise, current: boolean): readonly Measured[] {
  const [first, last] = [hertz[0] ?? 0, hertz[hertz.length - 1] ?? 0];
  const total = powerOf(hertz, output);
  const loud = extreme(output, (a, b) => a > b);
  const quiet = extreme(input, (a, b) => a < b);
  const shares = parts.map(({ part, density }) => ({ part, share: total > 0 ? (100 * powerOf(hertz, density)) / total : 0 }))
    .filter(({ share }) => share >= 0.1).sort((a, b) => b.share - a.share).slice(0, SHOWN_PARTS);
  return [
    measured('onoise.rms', `出口の雑音 (${quantity(first, 'Hz')}〜${quantity(last, 'Hz')} の実効値)`, Math.sqrt(total), 'V'),
    measured('onoise.max', '出口の雑音の密度がいちばん高い所', output[loud] ?? 0, 'V/√Hz'),
    measured('onoise.maxHz', 'その周波数', hertz[loud] ?? 0, 'Hz'),
    measured('inoise.min', '入口に直した雑音の密度がいちばん低い所', input[quiet] ?? 0, current ? 'A/√Hz' : 'V/√Hz'),
    measured('inoise.minHz', 'その周波数', hertz[quiet] ?? 0, 'Hz'),
    // 雑音は電力で足し合わさるので、内訳も電力の割合で言う。
    ...shares.map(({ part, share }) => measured(`share.${part}`, `出口の雑音のうち ${part} の分 (電力)`, share, '%')),
  ];
}
