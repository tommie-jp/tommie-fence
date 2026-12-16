import { describe, expect, test } from 'vitest';
import { LIT } from './boardLit.ts';
import { drawLedLegend, ledLegendSize, ledLegendStates } from './ledLegend.ts';
import type { LedLegendLook } from './ledLegend.ts';

const look = (lang: 'ja' | 'en' = 'ja'): LedLegendLook => ({
  pitch: 20, lang, tile: '#2b2f36', measure: (text) => text.length * 10, write: (x, y, text) => `<text x="${x}" y="${y}">${text}</text>`, size: 12,
});
const count = (svg: string, text: string): number => svg.split(text).length - 1;

describe('ledLegendStates', () => {
  test('lists only the states the figure uses, in a fixed order', () => {
    const states = (lit: number[], blink: number[]) => ledLegendStates([{ type: 'tang-nano-20k', leds: { lit, blink } }]);
    expect(states([0, 4], [2, 3])).toEqual(['lit', 'blink', 'off']);
    expect(states([], [0])).toEqual(['blink', 'off']);
    expect(states([], [])).toEqual(['off']);
    expect(states([0, 1, 2, 3, 4, 5], [])).toEqual(['lit']);
  });

  test('is empty when no board writes led= or blink=', () => {
    expect(ledLegendStates([{ type: 'tang-nano-20k' }, { type: 'tang-nano-9k', leds: null }, { type: 'resistor' }])).toEqual([]);
  });

  test('merges the states of several boards into one list', () => {
    expect(ledLegendStates([
      { type: 'tang-nano-9k', leds: { lit: [0, 1, 2, 3, 4, 5], blink: [] } },
      { type: 'tang-nano-20k', leds: { lit: [], blink: [0, 1, 2, 3, 4, 5] } },
    ])).toEqual(['lit', 'blink']);
  });
});

describe('drawLedLegend', () => {
  test('draws one sample per state, with the same marks as the board and no number', () => {
    const svg = drawLedLegend(['lit', 'blink', 'off'], { x: 0, y: 0 }, look());
    expect(svg).toContain('>LED の表示<');
    for (const word of ['点灯', '点滅', '消灯']) expect(count(svg, `>${word}<`)).toBe(1);
    expect(count(svg, '<circle')).toBe(18);
    expect(count(svg, `fill="${LIT.off}"`)).toBe(1);
    expect(svg).not.toMatch(/>\d</);
  });

  test('writes the words in the language of the figure', () => {
    const svg = drawLedLegend(['lit', 'blink', 'off'], { x: 0, y: 0 }, look('en'));
    for (const word of ['LED state', 'on', 'blinking', 'off']) expect(svg).toContain(`>${word}<`);
  });

  test('keeps the dotted rays inside the dark tile and the tile inside the band', () => {
    const svg = drawLedLegend(['blink'], { x: 0, y: 100 }, look());
    const tile = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!.slice(1).map(Number) as [number, number, number, number];
    const [left, top, width, height] = tile;
    expect(top).toBeGreaterThanOrEqual(100);
    expect(top + height).toBeLessThanOrEqual(100 + ledLegendSize(['blink'], look()).height);
    for (const [, cx, cy, r] of svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) {
      expect(Number(cx) - Number(r)).toBeGreaterThan(left);
      expect(Number(cx) + Number(r)).toBeLessThan(left + width);
      expect(Number(cy) - Number(r)).toBeGreaterThan(top);
      expect(Number(cy) + Number(r)).toBeLessThan(top + height);
    }
  });

  test('takes no room when there is nothing to explain', () => {
    expect(ledLegendSize([], look())).toEqual({ width: 0, height: 0 });
    expect(drawLedLegend([], { x: 0, y: 0 }, look())).toBe('');
  });
});
