import { describe, expect, test } from 'vitest';
import type { Trace } from '../model/readings.ts';
import type { Screen } from '../model/screen.ts';
import { decimate } from './trace.ts';

const GRID = { x: 0, y: 0, width: 10, height: 80 };
const SCREEN = { perDiv: 1, span: 10, samples: 80, left: 0 } as Screen;
const SCALE = { perDiv: 1, position: 0 };

function traceOf(values: readonly number[]): Trace {
  return { name: 'ch1', samples: Float64Array.from(values), dt: 10 / values.length, t0: 0 } as unknown as Trace;
}

describe('decimate', () => {
  test('draws a steep monotonic slope without vertical steps', () => {
    // Arrange: 8 samples per px column, rising steadily
    const ramp = Array.from({ length: 80 }, (_, index) => index / 80);

    // Act
    const points = decimate(traceOf(ramp), GRID, SCREEN, SCALE);

    // Assert: x always advances, so no segment is vertical
    for (let index = 1; index < points.length; index += 1) {
      expect(points[index]![0]).toBeGreaterThan(points[index - 1]![0]);
    }
  });

  test('keeps the min and max of every column for a fast oscillation', () => {
    // Arrange: alternates between -1 and +1 inside every column
    const fast = Array.from({ length: 80 }, (_, index) => (index % 2 === 0 ? -1 : 1));

    // Act
    const points = decimate(traceOf(fast), GRID, SCREEN, SCALE);

    // Assert: two points per column, spanning the full swing
    expect(points).toHaveLength(20);
    const ys = points.map(([, y]) => y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo((2 / 8) * GRID.height);
  });

  test('keeps each point inside its own px column', () => {
    const ramp = Array.from({ length: 80 }, (_, index) => index / 80);

    const points = decimate(traceOf(ramp), GRID, SCREEN, SCALE);

    points.forEach(([x], index) => {
      const column = Math.floor(index / 2);
      expect(x).toBeGreaterThanOrEqual(column);
      expect(x).toBeLessThanOrEqual(column + 1);
    });
  });

  // 辺の途中の点が列の終わりに来る形 (44) と、列の境目で跳ぶ形 (40・48) の両方。
  test.each([40, 44, 47, 48])('draws a falling edge at sample %i within two sample intervals', (edge) => {
    const square = Array.from({ length: 80 }, (_, index) => (index < edge ? 1 - (index % 3) * 1e-13 : index === edge ? 0.6 : 0));

    const points = decimate(traceOf(square), GRID, SCREEN, SCALE);

    const top = Math.min(...points.map(([, y]) => y));
    const bottom = Math.max(...points.map(([, y]) => y));
    const lastHigh = Math.max(...points.filter(([, y]) => y - top < 1e-6).map(([x]) => x));
    const firstLow = Math.min(...points.filter(([, y]) => y === bottom).map(([x]) => x));
    expect(firstLow - lastHigh).toBeLessThanOrEqual((2 * 10) / 80 + 1e-9);
  });
});
