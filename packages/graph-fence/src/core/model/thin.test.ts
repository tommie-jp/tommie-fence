import { describe, expect, test } from 'vitest';
import { thinPoints } from './thin.ts';
import type { Point } from './lines.ts';

const wave = (count: number, y: (index: number) => number): readonly Point[] => Array.from({ length: count }, (_, index) => ({ x: index, y: y(index) }));

describe('thinPoints', () => {
  test('leaves a column within the limit as it is', () => {
    const points = wave(1001, (index) => index);
    expect(thinPoints(points, 1001)).toBe(points);
  });

  test('keeps a peak and a dip of one point, wherever they are', () => {
    for (const at of [1, 2, 777, 5000, 49_999, 99_998]) {
      const thinned = thinPoints(wave(100_000, (index) => (index === at ? 9 : index === at + 1 ? -9 : 0)), 1001);
      expect(thinned).toContainEqual({ x: at, y: 9 });
      if (at + 1 < 99_999) expect(thinned).toContainEqual({ x: at + 1, y: -9 });
    }
  });

  test('keeps the first and the last point, the order, and the limit', () => {
    for (const count of [1002, 1003, 1500, 2001, 5000, 100_001]) {
      const thinned = thinPoints(wave(count, (index) => Math.sin(index / 7)), 1001);
      expect(thinned.length).toBeLessThanOrEqual(1001);
      expect(thinned.length).toBeGreaterThan(600);
      expect([thinned[0]?.x, thinned.at(-1)?.x]).toEqual([0, count - 1]);
      expect(thinned.every((point, index) => index === 0 || point.x > (thinned[index - 1]?.x ?? Infinity))).toBe(true);
    }
  });

  test('spreads the points over a flat column too', () => {
    const thinned = thinPoints(wave(10_000, () => 1), 1001);
    const gaps = thinned.slice(1).map((point, index) => point.x - (thinned[index]?.x ?? 0));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(41);
    expect(thinned.length).toBeGreaterThan(900);
  });
});
