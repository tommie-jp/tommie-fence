import { describe, expect, test } from 'vitest';
import { drawOnboard, placeOnboard } from './boardOnboard.ts';
import { LIT, readLedStates } from './boardLit.ts';
import type { LedStates } from './boardLit.ts';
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
const drawStates = (leds: LedStates | null): string =>
  drawOnboard(placeOnboard(POINTS, 0, TN20K, PITCH, ['LED'], leds), PITCH, 1, INK, true).front;
const draw = (lit: readonly number[] | null): string => drawStates(lit === null ? null : { lit, blink: [] });
const count = (svg: string, text: string): number => svg.split(text).length - 1;
const nameY = (svg: string): number => Number(/y="([\d.-]+)"[^>]*>LED</.exec(svg)?.[1]);

describe('readLedStates', () => {
  test('reads the numbers printed on the LEDs', () => {
    expect(readLedStates('tang-nano-20k', { led: '0,2,3' }, null)).toEqual({ ok: true, leds: { lit: [0, 2, 3], blink: [] } });
    expect(readLedStates('tang-nano-20k', { led: '5' }, ['LED'])).toEqual({ ok: true, leds: { lit: [5], blink: [] } });
  });

  test('refuses a number the board does not have, with the range it has', () => {
    const bad = readLedStates('tang-nano-20k', { led: '0,6' }, null);
    expect(bad).toMatchObject({ ok: false, token: '6' });
    expect(bad.ok ? '' : bad.message).toContain('0 1 2 3 4 5');
  });

  test('refuses a row of bits instead of reading it as a number (led=101100)', () => {
    const bad = readLedStates('tang-nano-20k', { led: '101100' }, null);
    expect(bad.ok ? '' : bad.message).toContain('led=0,2,3');
  });

  test('refuses an empty list, a repeated number and a spelling that is not a digit', () => {
    for (const written of ['', ',', '1,', '1,1', 'x', '01', '-1']) {
      expect(readLedStates('tang-nano-20k', { led: written }, null).ok, written).toBe(false);
    }
  });

  test('refuses a board without LEDs', () => {
    const none = readLedStates('pico2', { led: '0' }, null);
    expect(none.ok ? '' : none.message).toContain('番号の付いた LED がありません');
  });

  test('refuses led= when onboard= leaves the LEDs out of the figure', () => {
    const hidden = readLedStates('tang-nano-20k', { led: '0' }, ['TF']);
    expect(hidden.ok ? '' : hidden.message).toContain('onboard=');
  });

  test('reads blink= next to led=, or on its own', () => {
    expect(readLedStates('tang-nano-20k', { led: '0,4', blink: '2,3' }, null)).toEqual({ ok: true, leds: { lit: [0, 4], blink: [2, 3] } });
    expect(readLedStates('tang-nano-9k', { blink: '1' }, null)).toEqual({ ok: true, leds: { lit: [], blink: [1] } });
  });

  test('reads led=none as all off, and refuses it next to blink= or other numbers', () => {
    expect(readLedStates('tang-nano-20k', { led: 'none' }, null)).toEqual({ ok: true, leds: { lit: [], blink: [] } });
    expect(readLedStates('tang-nano-20k', { led: 'none', blink: '1' }, null)).toMatchObject({ ok: false });
    expect(readLedStates('tang-nano-20k', { led: 'none,1' }, null)).toMatchObject({ ok: false, token: 'none' });
    expect(readLedStates('tang-nano-20k', { blink: 'none' }, null)).toMatchObject({ ok: false, token: 'none' });
  });

  test('refuses a number written in both led= and blink=, and names blink= in its own errors', () => {
    const both = readLedStates('tang-nano-20k', { led: '0,2', blink: '2' }, null);
    expect(both).toMatchObject({ ok: false, token: '2' });
    expect(both.ok ? '' : both.message).toContain('led= と blink= の両方');
    const unknown = readLedStates('tang-nano-20k', { blink: '6' }, null);
    expect(unknown.ok ? '' : unknown.message).toContain('blink= の 6');
    const board = readLedStates('pico2', { blink: '0' }, null);
    expect(board.ok ? '' : board.message).toContain('番号の付いた LED がありません');
  });
});

describe('blinking and dark LEDs', () => {
  const dots = (svg: string): readonly { x: number; y: number }[] =>
    [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"[^>]*>/g)].map((hit) => ({ x: Number(hit[1]), y: Number(hit[2]) }));

  test('draw a blinking LED half amber with dotted rays and no solid ones', () => {
    const svg = drawStates({ lit: [], blink: [2, 3] });
    expect(count(svg, `fill="${LIT.lamp}"`)).toBe(2);
    expect(count(svg, `stroke="${LIT.ray}"`)).toBe(0);
    expect(dots(svg)).toHaveLength(2 * 18);
  });

  test('keep the dotted rays of neighbours farther apart than the dots of one LED, inside the reach of the solid rays', () => {
    const svg = drawStates({ lit: [], blink: [2, 3] });
    const cells = placeOnboard(POINTS, 0, TN20K, PITCH, ['LED'])[0]?.cells ?? [];
    const [left, right] = [dots(svg).slice(0, 18), dots(svg).slice(18)];
    const gap = Math.min(...right.map((dot) => dot.x)) - Math.max(...left.map((dot) => dot.x));
    expect(gap).toBeGreaterThan((Math.max(...left.map((dot) => dot.x)) - (cells[2]?.x ?? 0)) * 1.5);
    expect(Math.max(...left.map((dot) => Math.abs(dot.y - (cells[2]?.y ?? 0))))).toBeLessThanOrEqual((0.275 + 0.3) * PITCH);
  });

  test('darken the LEDs that are off once a state is written, and keep the plain drawing otherwise', () => {
    expect(count(drawStates({ lit: [0], blink: [2] }), `fill="${LIT.off}"`)).toBe(4);
    expect(count(drawStates({ lit: [], blink: [] }), `fill="${LIT.off}"`)).toBe(6);
    expect(count(drawStates(null), `fill="${LIT.off}"`)).toBe(0);
  });

  test('push the name of the row out of the dotted rays too', () => {
    expect(nameY(drawStates({ lit: [], blink: [2] }))).toBeLessThan(nameY(draw(null)) - 4);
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
    const [led] = placeOnboard(points, 0, lookupBoardPart('tang-nano-9k'), PITCH, ['LED'], { lit: [0], blink: [] });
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
