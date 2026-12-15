import { describe, expect, test } from 'vitest';
import { drawOnboard, placeOnboard } from './boardOnboard.ts';
import { LIT, readLitLeds } from './boardLit.ts';
import { lookupBoardPart } from './boards.ts';
import type { ChipInk, ChipPoint } from './chips.ts';

const PITCH = 20;
const INK: ChipInk = { body: '#2a2e35', pin: '#d8d2c2', chipText: '#e8e8e8', plate: '#f2efe6', outside: '#333', halo: '#fff', haloWidth: 2 };
const TN20K = lookupBoardPart('tang-nano-20k');
/** 横に置いた 40 ピン (列の間 8 ピッチ)。1 番は左下。 */
const POINTS: readonly ChipPoint[] = [
  ...Array.from({ length: 20 }, (_, index) => ({ x: index * PITCH, y: 8 * PITCH })),
  ...Array.from({ length: 20 }, (_, index) => ({ x: (19 - index) * PITCH, y: 0 })),
];
const draw = (lit: readonly number[] | null): string =>
  drawOnboard(placeOnboard(POINTS, 0, TN20K, PITCH, ['LED'], lit), PITCH, 1, INK, true).front;
const count = (svg: string, text: string): number => svg.split(text).length - 1;
const nameY = (svg: string): number => Number(/y="([\d.-]+)"[^>]*>LED</.exec(svg)?.[1]);

describe('readLitLeds', () => {
  test('reads the numbers printed on the LEDs', () => {
    expect(readLitLeds('tang-nano-20k', '0,2,3', null)).toEqual({ ok: true, lit: [0, 2, 3] });
    expect(readLitLeds('tang-nano-20k', '5', ['LED'])).toEqual({ ok: true, lit: [5] });
  });

  test('refuses a number the board does not have, with the range it has', () => {
    const bad = readLitLeds('tang-nano-20k', '0,6', null);
    expect(bad).toMatchObject({ ok: false, token: '6' });
    expect(bad.ok ? '' : bad.message).toContain('0 1 2 3 4 5');
  });

  test('refuses a row of bits instead of reading it as a number (led=101100)', () => {
    const bad = readLitLeds('tang-nano-20k', '101100', null);
    expect(bad.ok ? '' : bad.message).toContain('led=0,2,3');
  });

  test('refuses an empty list, a repeated number and a spelling that is not a digit', () => {
    for (const written of ['', ',', '1,', '1,1', 'x', '01', '-1']) {
      expect(readLitLeds('tang-nano-20k', written, null).ok, written).toBe(false);
    }
  });

  test('refuses a board without LEDs', () => {
    const none = readLitLeds('pico2', '0', null);
    expect(none.ok ? '' : none.message).toContain('番号の付いた LED がありません');
  });

  test('refuses led= when onboard= leaves the LEDs out of the figure', () => {
    const hidden = readLitLeds('tang-nano-20k', '0', ['TF']);
    expect(hidden.ok ? '' : hidden.message).toContain('onboard=');
  });
});

describe('lit LEDs', () => {
  test('are amber with a glow and rays on both sides, only on the numbers named', () => {
    const svg = draw([0, 2, 3]);
    expect(count(svg, `fill="${LIT.lamp}"`)).toBe(3);
    expect(count(svg, `stroke="${LIT.ray}"`)).toBe(3);
    expect(count(svg, '<text')).toBe(7);
  });

  test('have rays of the same length on both sides, short enough not to touch the pin names', () => {
    const [cell] = placeOnboard(POINTS, 0, TN20K, PITCH, ['LED'])[0]?.cells ?? [];
    const ys = [...(/<path d="([^"]+)"/.exec(draw([0]))?.[1] ?? '').matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((hit) => Number(hit[1]));
    const up = (cell?.y ?? 0) - Math.min(...ys);
    const down = Math.max(...ys) - (cell?.y ?? 0);
    expect(down).toBeCloseTo(up, 1);
    expect(down).toBeLessThanOrEqual((0.275 + 0.3) * PITCH);
  });

  test('send the rays sideways on the 9K, whose LEDs stand in a column', () => {
    const points = [
      ...Array.from({ length: 24 }, (_, index) => ({ x: index * PITCH, y: 9 * PITCH })),
      ...Array.from({ length: 24 }, (_, index) => ({ x: (23 - index) * PITCH, y: 0 })),
    ];
    const [led] = placeOnboard(points, 0, lookupBoardPart('tang-nano-9k'), PITCH, ['LED'], [0]);
    const svg = drawOnboard(led === undefined ? [] : [led], PITCH, 1, INK, true).front;
    const xs = [...(/<path d="([^"]+)"/.exec(svg)?.[1] ?? '').matchAll(/[ML]([\d.]+) /g)].map((hit) => Number(hit[1]));
    const x = led?.cells[0]?.x ?? 0;
    expect(Math.min(...xs)).toBeLessThan(x - 0.5 * PITCH);
    expect(Math.max(...xs)).toBeGreaterThan(x + 0.5 * PITCH);
  });

  test('leave the drawing as it was when nothing is lit', () => {
    expect(draw(null)).not.toContain(LIT.lamp);
    expect(draw(null)).toBe(drawOnboard(placeOnboard(POINTS, 0, TN20K, PITCH, ['LED']), PITCH, 1, INK, true).front);
  });

  test('push the name of the row out of the rays', () => {
    expect(nameY(draw([0]))).toBeLessThan(nameY(draw(null)) - 4);
  });
});
