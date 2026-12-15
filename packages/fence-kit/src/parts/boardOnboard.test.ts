import { describe, expect, test } from 'vitest';
import { lookupBoardPart } from './boards.ts';
import { drawOnboard, onboardPinNotes, onboardPins, placeOnboard, readOnboardChoice } from './boardOnboard.ts';
import type { ChipInk, ChipPoint } from './chips.ts';

const PITCH = 20;
const INK: ChipInk = { body: '#2a2e35', pin: '#d8d2c2', chipText: '#e8e8e8', plate: '#f2efe6', outside: '#333', halo: '#fff', haloWidth: 2 };

/** 横に置いた 2 列のボードのピンの点。1 番の列は下 (y が大きい)、1 番は左。`spun` で 180° 回す (1 番は右上)。 */
function boardPoints(count: number, rowSpan: number, spun = false): readonly ChipPoint[] {
  const half = count / 2;
  const lower = Array.from({ length: half }, (_, index) => ({ x: index * PITCH, y: rowSpan * PITCH }));
  const upper = Array.from({ length: half }, (_, index) => ({ x: (half - 1 - index) * PITCH, y: 0 }));
  const points = [...lower, ...upper];
  return spun ? points.map(({ x, y }) => ({ x: (half - 1) * PITCH - x, y: rowSpan * PITCH - y })) : points;
}

/** 縦に置いた (perf の) 2 列のボード。1 番は上。 */
function uprightPoints(count: number, rowSpan: number): readonly ChipPoint[] {
  const half = count / 2;
  const left = Array.from({ length: half }, (_, index) => ({ x: 0, y: index * PITCH }));
  const right = Array.from({ length: half }, (_, index) => ({ x: rowSpan * PITCH, y: (half - 1 - index) * PITCH }));
  return [...left, ...right];
}

const TN20K = lookupBoardPart('tang-nano-20k');
const TN9K = lookupBoardPart('tang-nano-9k');

describe('placeOnboard', () => {
  test('draws the front parts by default and leaves the back slot out', () => {
    const placed = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, null);
    expect(placed.map((part) => part.name)).toEqual(['S1', 'S2', 'LED', 'WS2812', 'UPDATE']);
  });

  test('draws only the parts named in onboard=, in the order of the card', () => {
    const placed = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['TF', 'S1']);
    expect(placed.map((part) => part.name)).toEqual(['S1', 'TF']);
    expect(placed.find((part) => part.name === 'TF')?.side).toBe('back');
    expect(placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, [])).toEqual([]);
  });

  test('measures the place like the pads: from pin n/2 back towards pin 1, across towards pin n/2+1', () => {
    // S1 は 20 番 (x = 19 ピッチ) から 1 番の側へ 19.5 ピッチ (1 番の先、基板の端の側)、真ん中 (y = 4 ピッチ) から 1 番の列の側 (下) へ 2.3 ピッチ。
    const [s1] = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['S1']);
    expect(s1?.cells).toEqual([{ x: -10, y: 126 }]);
  });

  test('follows the board when it is turned round (pin 1 at the other end)', () => {
    const [s1] = placeOnboard(boardPoints(40, 8, true), 0, TN20K, PITCH, ['S1']);
    expect(s1?.cells).toEqual([{ x: 19 * PITCH + 10, y: 34 }]);
  });

  test('spreads a row of LEDs around its middle, along or across the rows', () => {
    const [led20] = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['LED']);
    const xs = led20?.cells.map((cell) => cell.x) ?? [];
    expect(xs).toHaveLength(6);
    expect(new Set(led20?.cells.map((cell) => cell.y)).size).toBe(1);
    expect((xs[0] ?? 0) + (xs[5] ?? 0)).toBeCloseTo(2 * (19 - 14.6) * PITCH);

    const [led9] = placeOnboard(boardPoints(48, 9), 0, TN9K, PITCH, ['LED']);
    expect(new Set(led9?.cells.map((cell) => cell.x)).size).toBe(1);
    expect(led9?.cells).toHaveLength(6);
  });

  test('has nothing to place on a board without onboard parts', () => {
    expect(placeOnboard(boardPoints(40, 7), 0, lookupBoardPart('pico2'), PITCH, null)).toEqual([]);
  });
});

describe('drawOnboard', () => {
  test('draws the back slot with a dashed outline and the front parts solid', () => {
    const placed = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['S1', 'TF']);
    const svg = drawOnboard(placed, PITCH, 1, INK, true);
    expect(svg.back).toContain('stroke-dasharray');
    expect(svg.front).not.toContain('stroke-dasharray');
    expect(svg.front).toContain('>S1<');
    expect(svg.back).toContain('TF (裏)');
  });

  test('writes the back mark in the figure language (an English figure has no Japanese)', () => {
    const placed = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['TF']);
    const svg = drawOnboard(placed, PITCH, 1, INK, true, 'en');
    expect(svg.back).toContain('TF (back)');
    expect(svg.back).not.toContain('裏');
  });

  test('numbers the LEDs of the Tang Nano 20K 0 to 5 from the USB side, inside the shapes', () => {
    const placed = placeOnboard(boardPoints(40, 8), 0, TN20K, PITCH, ['LED']);
    const svg = drawOnboard(placed, PITCH, 1, INK, true).front;
    const digits = [...svg.matchAll(/<text x="([\d.]+)"[^>]*>(\d)<\/text>/g)].map((hit) => ({ x: Number(hit[1]), text: hit[2] }));
    expect(digits.map((digit) => digit.text)).toEqual(['0', '1', '2', '3', '4', '5']);
    expect(digits.map((digit) => digit.x)).toEqual(placed[0]?.cells.map((cell) => expect.closeTo(cell.x, 1)));
    expect(svg).toContain('>LED<');
  });

  test('numbers the LEDs of the Tang Nano 9K 0 to 5 from the S1 side (the row of pins 25 to 48)', () => {
    const points = boardPoints(48, 9);
    const [led] = placeOnboard(points, 0, TN9K, PITCH, ['LED']);
    const [s1] = placeOnboard(points, 0, TN9K, PITCH, ['S1']);
    const ys = led?.cells.map((cell) => cell.y) ?? [];
    // 横に置くと 25〜48 番の列が上 (y が小さい)。S1 も上なので、0 番が S1 に近い。
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(Math.abs((ys[0] ?? 0) - (s1?.centre.y ?? 0))).toBeLessThan(Math.abs((ys[5] ?? 0) - (s1?.centre.y ?? 0)));
    const svg = drawOnboard(led === undefined ? [] : [led], PITCH, 1, INK, false).front;
    expect([...svg.matchAll(/>(\d)<\/text>/g)].map((hit) => hit[1])).toEqual(['0', '1', '2', '3', '4', '5']);
  });

  test('keeps the LED numbers on an upright board, and writes none on LEDs without first', () => {
    const upright = drawOnboard(placeOnboard(uprightPoints(40, 8), 0, TN20K, PITCH, ['LED']), PITCH, 1, INK, false).front;
    expect(upright.match(/<text/g)).toHaveLength(6);
    const unnumbered = placeOnboard(uprightPoints(48, 9), 0, TN9K, PITCH, ['LED']).map(({ first: _first, ...part }) => part);
    const plain = drawOnboard(unnumbered, PITCH, 1, INK, false).front;
    expect(plain).not.toContain('<text');
  });

  test('writes the names only on a board laid along x (an upright perf board shows shapes only)', () => {
    const placed = placeOnboard(uprightPoints(40, 8), 0, TN20K, PITCH, ['S1']);
    const svg = drawOnboard(placed, PITCH, 1, INK, false);
    expect(svg.front).toContain('<rect');
    expect(svg.front).not.toContain('>S1<');
  });
});

describe('readOnboardChoice', () => {
  test('reads a list of names, none, and refuses unknown names with the list of names', () => {
    expect(readOnboardChoice('tang-nano-20k', 's1,TF')).toEqual({ ok: true, names: ['S1', 'TF'] });
    expect(readOnboardChoice('tang-nano-20k', 'none')).toEqual({ ok: true, names: [] });
    const bad = readOnboardChoice('tang-nano-20k', 'SD');
    expect(bad).toMatchObject({ ok: false, token: 'SD' });
    expect(bad.ok ? '' : bad.message).toContain('S1 S2 LED WS2812 UPDATE TF none');
  });

  test('refuses onboard= on a board without onboard parts, and none mixed with names', () => {
    expect(readOnboardChoice('pico2', 'LED')).toMatchObject({ ok: false });
    expect(readOnboardChoice('tang-nano-9k', 'none,TF')).toMatchObject({ ok: false });
    expect(readOnboardChoice('tang-nano-9k', 'TF,TF')).toMatchObject({ ok: false });
  });
});

describe('the buttons of the Tang Nano 9K', () => {
  // 回路図の線の名前 (PIN3_…_BUTTON_S1) は古い名前のまま。スイッチの記号は S1 が 4 番、S2 が 3 番につながる
  test('are wired as the switches of the schematic: S1 to IO4 and S2 to IO3', () => {
    const pinsOf = (name: string) => TN9K?.onboard?.find((part) => part.name === name)?.pins;
    expect(pinsOf('S1')).toEqual(['IO4']);
    expect(pinsOf('S2')).toEqual(['IO3']);
  });
});

describe('onboardPins', () => {
  test('lists the header pins that an onboard part also uses', () => {
    expect(onboardPins(TN9K).get('IO36')).toEqual(['TF']);
    expect(onboardPins(TN20K).get('IO79')).toEqual(['WS2812']);
    expect(onboardPins(TN20K).has('IO88')).toBe(false);
  });});

describe('onboardPinNotes', () => {
  test('gives the note of the onboard part for each header pin it uses', () => {
    expect(onboardPins(TN20K).get('IO75')).toEqual(['UPDATE']);
    expect(onboardPinNotes(TN20K).get('IO75')?.[0]).toContain('BOOT');
    expect(onboardPinNotes(TN20K).has('IO79')).toBe(false);
    expect(onboardPinNotes(TN9K).size).toBe(0);
  });
});
