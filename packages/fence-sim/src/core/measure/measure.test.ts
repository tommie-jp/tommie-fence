import { describe, expect, test } from 'vitest';
import { quantity } from '../format.ts';
import { simplify } from '../simplify.ts';
import { combosOf, countOf } from '../sweep.ts';
import { measureAc, responseOf, summaryOf } from './ac.ts';
import { measureTran, steadyWindow } from './tran.ts';

const CORNER = 1000;
/** 1 次のローパス 1/(1 + jf/f0) を、式から作る。 */
function lowpass(perDecade: number) {
  const hertz = Float64Array.from({ length: perDecade * 4 + 1 }, (_, i) => 10 * 10 ** (i / perDecade));
  const real = hertz.map((f) => 1 / (1 + (f / CORNER) ** 2));
  const imag = hertz.map((f) => -(f / CORNER) / (1 + (f / CORNER) ** 2));
  return { hertz, output: { real, imag } };
}
const valueOf = (rows: readonly { key: string; value: number | null }[], key: string) => rows.find((row) => row.key === key)?.value;

describe('周波数特性', () => {
  test('1 次のローパスの −3 dB と位相が式と合う', () => {
    const { hertz, output } = lowpass(50);
    const response = responseOf(hertz, output, null);
    const { high, low } = summaryOf(response);
    // −3 dB ちょうどは 1/√2 (−3.0103 dB) の少し手前。
    expect(high).toBeCloseTo(CORNER * Math.sqrt(10 ** 0.3 - 1), -1);
    expect(low).toBeNull();
    expect(response.degrees[100]).toBeCloseTo(-45, 5);
  });

  test('入口で割った利得と、倍率と、帯域幅を出す', () => {
    const { hertz, output } = lowpass(20);
    const input = { real: hertz.map(() => 0.1), imag: hertz.map(() => 0) };
    const rows = measureAc(responseOf(hertz, output, input), true);
    expect(valueOf(rows, 'peakDb')).toBeCloseTo(20, 2);
    expect(valueOf(rows, 'peakRatio')).toBeCloseTo(10, 2);
    expect(valueOf(rows, 'lowHz')).toBeNull();
    expect(rows.find(({ key }) => key === 'lowHz')?.text).toBe('回した範囲の中に無い');
  });

  test('山の両側に −3 dB があれば帯域幅も出し、位相の飛びをならす', () => {
    const hertz = Float64Array.from({ length: 201 }, (_, i) => 100 * 10 ** (i / 50));
    // 2 次のバンドパスに、360° 回る遅れを掛けた物。
    const parts = [...hertz].map((f) => {
      const x = 2 * (f / 1e4 - 1e4 / f);
      const size = 1 / Math.hypot(1, x);
      const angle = -Math.atan(x) - f / 2000;
      return [size * Math.cos(angle), size * Math.sin(angle)] as const;
    });
    const output = { real: Float64Array.from(parts, ([re]) => re), imag: Float64Array.from(parts, ([, im]) => im) };
    const response = responseOf(hertz, output, null);
    expect(valueOf(measureAc(response, false), 'bandwidthHz')).toBeCloseTo(5000, -2);
    expect(response.degrees.at(-1)).toBeLessThan(-360);
  });
});

describe('時間波形', () => {
  const FREQUENCY = 1000;
  const wave = (shape: (phase: number) => number, points = 4001, cycles = 10) => {
    const time = Float64Array.from({ length: points }, (_, i) => (i * cycles) / FREQUENCY / (points - 1));
    return { time, value: time.map((t) => shape(2 * Math.PI * FREQUENCY * t)) };
  };
  const options = { name: 'out', key: 'out', frequency: FREQUENCY, sine: true };

  test('正弦波の p-p・平均・実効値と、ほぼ 0 のひずみ率', () => {
    const rows = measureTran(wave((phase) => 2 + Math.sin(phase)), options);
    expect(valueOf(rows, 'out.pp')).toBeCloseTo(2, 3);
    expect(valueOf(rows, 'out.mean')).toBeCloseTo(2, 3);
    expect(valueOf(rows, 'out.rms')).toBeCloseTo(Math.sqrt(4.5), 3);
    expect(valueOf(rows, 'out.thd')).toBeLessThan(0.1);
    expect(valueOf(rows, 'out.clipped')).toBe(0);
  });

  test('10 % の 2 次高調波を 10 % と読む', () => {
    const rows = measureTran(wave((phase) => Math.sin(phase) + 0.1 * Math.sin(2 * phase)), options);
    expect(valueOf(rows, 'out.thd')).toBeCloseTo(10, 1);
  });

  test('下だけ・上だけ・両方の潰れを言う', () => {
    const said = (shape: (phase: number) => number) => measureTran(wave(shape), options).find(({ key }) => key === 'out.clipped')?.text;
    expect(said((phase) => Math.max(Math.sin(phase), -0.7))).toBe('下が潰れている');
    expect(said((phase) => Math.min(Math.sin(phase), 0.7))).toBe('上が潰れている');
    expect(said((phase) => Math.max(Math.min(Math.sin(phase), 0.7), -0.7))).toBe('上と下が潰れている');
  });

  test('刻みが粗ければひずみ率は測らず、そう言う。周波数が無ければ窓も決めない', () => {
    const coarse = measureTran(wave(Math.sin, 101), options);
    expect(valueOf(coarse, 'out.thd')).toBeNull();
    expect(measureTran(wave(Math.sin), { ...options, frequency: null }).map(({ key }) => key)).not.toContain('out.thd');
    expect(steadyWindow(wave(Math.sin), null)).toBeNull();
    expect(steadyWindow(wave(Math.sin, 101, 0.5), FREQUENCY)).toBeNull();
  });
});

describe('字と点', () => {
  test('接頭辞つきの字にする', () => {
    expect(quantity(1588, 'Hz')).toBe('1.588 kHz');
    expect(quantity(-0.0002, 'A')).toBe('-200 µA');
    expect(quantity(999.99, 'V')).toBe('1 kV');
    expect(quantity(1e-18, 'V')).toBe('0 V');
    expect(quantity(43.654, 'dB')).toBe('43.65 dB');
  });

  test('間引いても、縁と細い山の点は残る', () => {
    const x = Float64Array.from({ length: 10_001 }, (_, i) => i);
    const spike = x.map((i) => (i === 5000 ? 1 : 0));
    expect(simplify(x, spike, 50)).toEqual([0, 4999, 5000, 5001, 10_000]);
    expect(simplify(x, x.map((i) => Math.sin(i / 100)), 60)).toHaveLength(60);
    expect(simplify([0, 1], [0, 1], 10)).toEqual([0, 1]);
  });

  test('値の組を全部並べる', () => {
    expect(combosOf({ R1: ['1k', '2k'], C1: ['1u', '2u'] })).toEqual([
      { R1: '1k', C1: '1u' }, { R1: '1k', C1: '2u' }, { R1: '2k', C1: '1u' }, { R1: '2k', C1: '2u' },
    ]);
    expect(countOf({ R1: ['1k', '2k'], C1: ['1u', '2u', '3u'] })).toBe(6);
  });
});
