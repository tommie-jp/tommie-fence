import { describe, expect, test } from 'vitest';
import { atWidth } from './widthShape.ts';

describe('atWidth', () => {
  const base = { leadIn: -5, paths: [{ width: 1, fill: 'none', d: [['M', 0, 0], ['L', 10, 2]] }], box: { top: -3, bottom: 3 } };
  const thick = { paths: [{ width: 1, fill: 'none', d: [['M', 0, 0], ['L', 12, 4]] }], box: { top: -4, bottom: 4 } };

  test('returns the base shape at 0.8 pt and the thick one at 1.6 pt', () => {
    expect(atWidth(base, thick, 0.8)).toEqual(base);
    expect(atWidth(base, thick, 1.6)).toEqual({ ...base, ...thick });
  });

  test('moves every number in proportion to the wire width, on both sides of the two widths', () => {
    expect(atWidth(base, thick, 2.4).paths[0]?.d[1]).toEqual(['L', 14, 6]);
    expect(atWidth(base, thick, 0.4).box).toEqual({ top: -2.5, bottom: 2.5 });
  });

  test('keeps the fields the thick shape does not name', () => {
    expect(atWidth(base, thick, 2.4).leadIn).toBe(-5);
  });
});
