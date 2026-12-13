import { describe, expect, test } from 'vitest';
import { boardBox } from './boardBox.ts';
import { lookupBoardPart } from './boards.ts';
import type { ChipPoint } from './chips.ts';

/** マイコンボードの外形。縁の出が両端で違うボード (部品カードの `reach-far:`) も含めて。 */

const PITCH = 20;

/** 2 列のヘッダ。1 番は (0, 0)、1 列目を x の向きへ進み、折り返して 2 列目を戻る。 */
const header = (perRow: number, rowSpan: number): readonly ChipPoint[] => [
  ...Array.from({ length: perRow }, (_, index) => ({ x: index * PITCH, y: 0 })),
  ...Array.from({ length: perRow }, (_, index) => ({ x: (perRow - 1 - index) * PITCH, y: rowSpan * PITCH })),
];

describe('boardBox', () => {
  const nine = lookupBoardPart('tang-nano-9k');
  const points = header(24, 9);
  const last = 23 * PITCH;

  test('puts the short overhang at the USB end of the Tang Nano 9K and the long one at the HDMI end', () => {
    const box = boardBox(points, PITCH, nine);

    expect(box.x).toBeCloseTo(-1.0 * PITCH);
    expect(box.x + box.width).toBeCloseTo(last + 3.56 * PITCH);
  });

  test('keeps the board 70 mm long, as the sum of the two overhangs and the header', () => {
    const box = boardBox(points, PITCH, nine);

    expect((box.width / PITCH) * 2.54).toBeCloseTo(70.0, 1);
  });

  test('swaps the ends when pin 1 sits at the other end, since the USB follows pin 1', () => {
    const box = boardBox(points, PITCH, nine, 24);

    expect(box.x).toBeCloseTo(-3.56 * PITCH);
    expect(box.x + box.width).toBeCloseTo(last + 1.0 * PITCH);
  });

  test('reads the ends along y for a standing board', () => {
    const standing = points.map(({ x, y }) => ({ x: y, y: x }));
    const box = boardBox(standing, PITCH, nine);

    expect(box.y).toBeCloseTo(-1.0 * PITCH);
    expect(box.y + box.height).toBeCloseTo(last + 3.56 * PITCH);
  });

  test('gives both ends the same overhang when the board has no reach-far (Pico)', () => {
    const box = boardBox(header(20, 7), PITCH, lookupBoardPart('pico'), 20);

    expect(box.x).toBeCloseTo(-0.55 * PITCH);
    expect(box.x + box.width).toBeCloseTo(19 * PITCH + 0.55 * PITCH);
  });
});
