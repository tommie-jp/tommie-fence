import { describe, expect, test } from 'vitest';
import { measureHarmonics, harmonicsOf } from './harmonics.ts';
import { measureNoise, powerOf } from './noise.ts';
import { agrees, measureRoots, rootsOf, stretched, unstable } from './poles.ts';
import { isReciprocal, measureScattering, scatteringOf } from './scattering.ts';
import { alignedLength, measureSpectrum, peaksOf, spectrumOf, transform } from './spectrum.ts';

const valueOf = (rows: readonly { key: string; value: number | null }[], key: string) => rows.find((row) => row.key === key)?.value;
const textOf = (rows: readonly { key: string; text: string }[], key: string) => rows.find((row) => row.key === key)?.text;
const logs = (from: number, to: number, perDecade: number): Float64Array =>
  Float64Array.from({ length: Math.round(Math.log10(to / from) * perDecade) + 1 }, (_, i) => from * 10 ** (i / perDecade));

describe('スペクトル', () => {
  const wave = (shape: (time: number) => number, length: number, points: number) => {
    const time = Float64Array.from({ length: points + 1 }, (_, i) => (i * length) / points);
    return { time, value: time.map(shape) };
  };
  const turn = 2 * Math.PI;

  test('FFT は、1 つの成分を 1 本の線にする', () => {
    const [re, im] = [Float64Array.from({ length: 16 }, (_, k) => Math.cos((turn * 3 * k) / 16)), new Float64Array(16)];
    transform(re, im);
    expect(re[3]).toBeCloseTo(8, 9);
    expect(re[13]).toBeCloseTo(8, 9);
    expect(Math.hypot(...re.filter((_, k) => k !== 3 && k !== 13), ...im)).toBeCloseTo(0, 9);
  });

  test('レベルは実効値の dBV で、高調波とひずみ率が式と合う。直流は基本波に混ざらない', () => {
    const made = wave((t) => 2 + Math.sin(turn * 1e3 * t) + 0.1 * Math.sin(turn * 3e3 * t), 0.02, 10_000);
    const read = spectrumOf(made, 0.01, 2e-6, [1e3]);
    if (read === null) throw new Error('分けられない');
    expect(read.aligned).toBe(true);
    const rows = measureSpectrum(read, 'out', 1e3);
    expect(valueOf(rows, 'out.h1')).toBeCloseTo(-3.0103, 3);
    expect(valueOf(rows, 'out.h3')).toBeCloseTo(-23.0103, 3);
    expect(valueOf(rows, 'out.thd')).toBeCloseTo(10, 3);
    // 無い成分を、計算の残りかすの数で答えない。
    expect(valueOf(rows, 'out.h2')).toBeNull();
    expect(textOf(rows, 'out.h2')).toContain('100 dB 以上小さい');
  });

  test('窓の長さは、どの電源の周期でも整数倍になる所にする。無ければ null', () => {
    expect(alignedLength(0.0205, [1000])).toBeCloseTo(0.02, 12);
    expect(alignedLength(0.0205, [1000, 1100])).toBeCloseTo(0.02, 12);
    expect(alignedLength(0.005, [1000, 1100])).toBeNull();
    expect(alignedLength(0.02, [])).toBeNull();
  });

  test('揃わないときはハンの窓を掛け、山の周波数と高さを間の点から読む', () => {
    const read = spectrumOf(wave((t) => 5 + Math.sin(turn * 1234.5 * t), 0.02, 10_000), 0, 2e-6, []);
    if (read === null) throw new Error('分けられない');
    expect(read.aligned).toBe(false);
    const [top] = peaksOf(read);
    expect(Math.abs((top?.hertz ?? 0) - 1234.5)).toBeLessThan(3);
    expect(Math.abs((top?.level ?? 0) + 3.01)).toBeLessThan(0.2);
    expect(measureSpectrum(read, 'out', null)[0]?.key).toBe('out.peak1');
  });
});

describe('雑音', () => {
  test('範囲の実効値は、平らな所も 1 次で下がる所も式と合う', () => {
    const hertz = logs(10, 1e6, 10);
    expect(Math.sqrt(powerOf(hertz, hertz.map(() => 2e-9)))).toBeCloseTo(2e-9 * Math.sqrt(1e6 - 10), 12);
    // 1/f 雑音: 密度 1/√f の 2 乗を足すと ln(f1/f0)。
    expect(powerOf(hertz, hertz.map((f) => 1 / Math.sqrt(f)))).toBeCloseTo(Math.log(1e5), 6);
    expect(powerOf([1, 2], [0, 0])).toBe(0);
  });

  test('内訳は電力の割合で、大きい順に並べる', () => {
    const hertz = [1, 10, 100];
    const rows = measureNoise({ hertz, output: [5, 5, 5], input: [2, 1, 2], parts: [{ part: 'R1', density: [3, 3, 3] }, { part: 'R2', density: [4, 4, 4] }] }, false);
    expect(rows.filter(({ key }) => key.startsWith('share.')).map(({ key }) => key)).toEqual(['share.R2', 'share.R1']);
    expect(valueOf(rows, 'share.R2')).toBeCloseTo(64, 6);
    expect(valueOf(rows, 'inoise.minHz')).toBe(10);
  });
});

describe('極と零点', () => {
  const pole = (name: string, re: number, im = 0) => ({ name, real: Float64Array.of(re), imag: Float64Array.of(im) });
  const hertz = logs(0.1, 1e6, 5);
  /** 1/((1 + s/1000)(1 + s/50000)) */
  const response = (() => {
    const parts = [...hertz].map((f) => {
      const w = 2 * Math.PI * f;
      const [a, b] = [1 - (w * w) / 5e7, w * (1 / 1000 + 1 / 50_000)];
      return [a / (a * a + b * b), -b / (a * a + b * b)] as const;
    });
    return { real: parts.map(([re]) => re), imag: parts.map(([, im]) => im) };
  })();

  test('全部そろった極は応答と合い、1 つ欠けると合わない', () => {
    // 機械の ngspice は名前を v(…) で包む。
    expect(agrees(rootsOf([pole('v(pole(1))', -5e4), pole('pole(2)', -1e3)]), hertz, response)).toBe(true);
    expect(agrees(rootsOf([pole('pole(1)', -1e3)]), hertz, response)).toBe(false);
    expect(agrees(rootsOf([]), hertz, response)).toBe(false);
    expect(agrees(rootsOf([pole('pole(1)', -5e4), pole('pole(2)', 1e3)]), hertz, response)).toBe(false);
  });

  test('共役の組は 1 つにして Q を言い、右半面と打ち消し合いも言う', () => {
    const roots = rootsOf([pole('pole(1)', -100, 1e4), pole('pole(2)', -100, -1e4), pole('pole(3)', 5), pole('zero(1)', 0), pole('pole(4)', -7e6), pole('zero(2)', -7e6)]);
    const rows = measureRoots(roots);
    expect(textOf(rows, 'pole1')).toContain('右半面');
    expect(valueOf(rows, 'pole2.q')).toBeCloseTo(50, 1);
    expect(textOf(rows, 'pole3')).toContain('零点と打ち消し合う');
    expect(textOf(rows, 'zero1')).toBe('0 Hz (原点)');
    expect(rows.map(({ key }) => key)).not.toContain('pole4');
    expect(unstable(roots)).toBe(true);
  });

  test('時間の尺度を伸ばすのは、容量・コイルと、モデルの容量・走行時間だけ', () => {
    const deck = 'R1 a b 1000\nC1 a 0 1e-7 IC=5\nL1 a b 0.001\nV1 a 0 DC 0 AC 1\n.model M NPN (IS=2e-14 VAF=100 CJE=8p TF=0.45n TR=50n)\n.model Z D (BV=5.1 CJO=100p)';
    expect(stretched(deck, 10)).toBe('R1 a b 1000\nC1 a 0 0.000001 IC=5\nL1 a b 0.01\nV1 a 0 DC 0 AC 1\n.model M NPN (IS=2e-14 VAF=100 CJE=80p TF=4.5n TR=500n)\n.model Z D (BV=5.1 CJO=1000p)');
    expect(rootsOf([pole('pole(1)', -100)], 10).poles[0]?.re).toBe(-1000);
  });
});

test('ひずみは基本波に対する割合で、いちばん大きい所を言う', () => {
  const of = (values: readonly number[]) => ({ real: values, imag: null });
  const rows = measureHarmonics(harmonicsOf([100, 1000], of([2, 1]), of([0.02, 0.05]), of([0, 0])));
  expect(valueOf(rows, 'hd2.max')).toBeCloseTo(5, 9);
  expect(valueOf(rows, 'hd2.maxHz')).toBe(1000);
  expect(textOf(rows, 'hd3.max')).toBe('0 %');
});

test('直列の 100 Ω を 50 Ω 系で見ると、反射も透過も 1/2 (SWR 3)', () => {
  const flat = (value: number) => ({ real: Float64Array.of(value, value), imag: Float64Array.of(0, 0) });
  // 2 V の電源 → 50 Ω → 100 Ω → 50 Ω。入口の口は 1.5 V、出口は 0.5 V。
  const all = scatteringOf(Float64Array.of(1e3, 1e6), { first: flat(1.5), second: flat(0.5) }, { first: flat(0.5), second: flat(1.5) });
  const rows = measureScattering(all);
  expect(valueOf(rows, 's21.max')).toBeCloseTo(-6.0206, 4);
  expect(valueOf(rows, 's11.swr')).toBeCloseTo(3, 9);
  expect(isReciprocal(all)).toBe(true);
});
