import { describe, expect, test } from 'vitest';
import { placeLabel } from './labelPlace.ts';

/**
 * 期待値は、circuitikz 1.0 に描かせた図から測った数 (52 の docs/185)。
 * 抵抗の縁までは 5.634pt、コンデンサは 11.267pt。字の幅は 10pt と置く。
 */
const R = 5.634;
const C = 11.267;
const ORIGIN = { x: 0, y: 0 };

describe('横に置いた部品の字', () => {
  test('hangs the name under the symbol by the top of its box', () => {
    // 縁 5.634 + 余白 1.615 + strut の高さ 8.4 = 15.648 (TeX の図の R1)。
    const placed = placeLabel(ORIGIN, 0, R, 'below', 10);

    expect(placed.at.x).toBeCloseTo(0, 3);
    expect(placed.at.y).toBeCloseTo(-15.648, 2);
    expect(placed.turn).toBeUndefined();
  });

  test('sets the value over the symbol on its baseline, one label space off the edge', () => {
    // 縁 5.634 + 余白 3.229 = 8.863 (TeX の図の 10 kΩ)。
    expect(placeLabel(ORIGIN, 0, R, 'above', 26).at.y).toBeCloseTo(8.863, 2);
  });

  test('keeps the name below and the value above when the part runs right to left', () => {
    // 進む向きの右が名札なので、左向きの部品では名札が上に来る。
    const name = placeLabel(ORIGIN, 180, R, 'below', 10);
    const value = placeLabel(ORIGIN, 180, R, 'above', 10);

    expect(name.at.y).toBeGreaterThan(0);
    expect(value.at.y).toBeLessThan(0);
  });
});

describe('縦に置いた部品の字', () => {
  test('puts the value to the right of a part that runs down, level with the middle of the symbol', () => {
    // 下向き (270 度) の左は画面の右。字は mid (基線の 2.153 上) を記号の真ん中に合わせる。
    const placed = placeLabel(ORIGIN, 270, C, 'above', 30);

    expect(placed.at.x).toBeCloseTo(C + 1.615 + 15, 2);
    expect(placed.at.y).toBeCloseTo(-2.153, 3);
  });

  test('puts the name to the left of it, the same distance away', () => {
    const placed = placeLabel(ORIGIN, 270, C, 'below', 10);

    expect(placed.at.x).toBeCloseTo(-(C + 1.615 + 5), 2);
    expect(placed.at.y).toBeCloseTo(-2.153, 3);
  });

  test('swaps the sides for a part that runs up', () => {
    expect(placeLabel(ORIGIN, 90, C, 'above', 10).at.x).toBeLessThan(0);
    expect(placeLabel(ORIGIN, 90, C, 'below', 10).at.x).toBeGreaterThan(0);
  });
});

describe('斜めに置いた部品の字', () => {
  test('turns the text along the part', () => {
    // 右下がり (TeX で 315 度) の部品の字は、時計回りに 45 度。
    expect(placeLabel(ORIGIN, 315, R, 'below', 10).turn?.angle).toBe(45);
    expect(placeLabel(ORIGIN, 45, R, 'above', 10).turn?.angle).toBe(-45);
  });

  test('never turns the text upside down', () => {
    // 左向きの部品では 180 度返す。
    expect(placeLabel(ORIGIN, 135, R, 'above', 10).turn?.angle).toBe(45);
    expect(placeLabel(ORIGIN, 225, R, 'below', 10).turn?.angle).toBe(-45);
  });

  test('pushes the name further off than the value, as circuitikz does', () => {
    const off = (side: 'above' | 'below'): number => {
      const about = placeLabel(ORIGIN, 45, R, side, 10).turn?.about ?? ORIGIN;
      return Math.hypot(about.x, about.y);
    };

    // 値は余白の 1.5 倍、名札はさらに 1.5 倍。
    expect(off('above')).toBeCloseTo(R + 1.5 * 3.229, 2);
    expect(off('below')).toBeCloseTo(R + 2.25 * 3.229, 2);
  });

  test('leaves a part within twenty degrees of the axes unturned', () => {
    expect(placeLabel(ORIGIN, 10, R, 'above', 10).turn).toBeUndefined();
    expect(placeLabel(ORIGIN, 80, R, 'above', 10).turn).toBeUndefined();
  });
});

describe('字の箱 (図の外枠に数える)', () => {
  test('holds the width of the text and the strut, with the inner margin around them', () => {
    const { at, box } = placeLabel(ORIGIN, 0, R, 'above', 20);

    expect(box.right - box.left).toBeCloseTo(20 + 3.229, 2);
    expect(box.top - at.y).toBeCloseTo(8.4 + 1.615, 2);
    expect(at.y - box.bottom).toBeCloseTo(3.6 + 1.615, 2);
  });
});
