import { expect, test } from 'vitest';
import { rhythmOf } from './rhythm.ts';

const wave = (of: (t: number) => number, length = 1, count = 4000) => {
  const time = Float64Array.from({ length: count }, (_, index) => (index * length) / (count - 1));
  return { time, value: time.map(of) };
};

test('方形波の周波数と、高いほうの割合', () => {
  const read = rhythmOf(wave((t) => ((t * 20) % 1 < 0.3 ? 5 : 0)));
  expect(read?.hertz).toBeCloseTo(20, 0);
  expect(read?.high).toBeCloseTo(0.3, 1);
});

test('始めだけ違う発振は、後ろの半分で数える', () => {
  expect(rhythmOf(wave((t) => (t < 0.4 ? 9 : Math.sin(2 * Math.PI * 25 * t))))?.hertz).toBeCloseTo(25, 1);
});

test.each<[string, (t: number) => number]>([
  ['止まっている', () => 3], ['1 度だけ立ち上がる', (t) => 1 - Math.exp(-t * 5)], ['減っていく揺れ', (t) => Math.exp(-t * 12) * Math.sin(2 * Math.PI * 30 * t)],
  ['周期が揃わない', (t) => Math.sin(2 * Math.PI * (5 + 40 * t) * t)], ['周期が足りない', (t) => Math.sin(2 * Math.PI * 5 * t)],
])('%s波形を、発振と言わない', (_, of) => {
  expect(rhythmOf(wave(of))).toBeNull();
});
