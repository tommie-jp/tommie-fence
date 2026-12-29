import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';

/**
 * DIP に `pins:` で書いたピンの名前。**型番の表に無い IC に、書き手が名前を付ける口**。
 * 前は受理だけして黙って捨てていた (`U1.TRIG` は「そのピンはありません」)。
 */

const NAMES = '[GND, TRIG, OUT, RST, CTRL, THRES, DISCH, VCC]';

const chip = (type: string, pins: string, extra: readonly string[] = [], wire = 'U1.TRIG -- b5') => renderBreadboard([
  'board: half',
  'parts:',
  '  U1:',
  `    type: ${type}`,
  '    holes: [e10]',
  `    pins: ${pins}`,
  ...extra.map((line) => `    ${line}`),
  '  R1: resistor a5 a8 10k',
  'wires:',
  `  - ${wire}`,
  '',
].join('\n'));

const texts = (svg: string): string[] => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(([, text]) => text ?? '');
const netOfR1 = ({ netlist }: ReturnType<typeof chip>) => netlist.find((net) => net.refs.includes('R1.1'))?.refs;

describe('dipN の pins:', () => {
  test('wires to a written name or its number and lists it by its name', () => {
    for (const wire of ['U1.TRIG -- b5', 'U1.2 -- b5']) {
      const result = chip('dip8', NAMES, [], wire);

      expect(result.errors, wire).toEqual([]);
      expect(netOfR1(result), wire).toContain('U1.TRIG');
    }
  });

  test('prints both the numbers and the written names', () => {
    const printed = texts(chip('dip8', NAMES).svg);

    for (const text of ['GND', 'TRIG', 'THRES', 'VCC', '1', '8']) expect(printed).toContain(text);
  });

  test('lets the written names win over the table of the model, without the notice about an unknown one', () => {
    expect(netOfR1(chip('dip8', NAMES, ['value: NE555'], 'U1.CTRL -- b5'))).toContain('U1.CTRL');
    expect(chip('dip8', NAMES, ['value: XYZ999']).notices).toEqual([]);
  });

  test('keeps a written name on its own pin when the chip is turned', () => {
    const byNumber = chip('dip8', NAMES, ['turn: r180'], 'U1.2 -- b5');

    expect(byNumber.errors).toEqual([]);
    expect(netOfR1(byNumber)).toContain('U1.TRIG');
  });

  test('also names an adapter board (dip8/sop) and a wide package (dip28/wide)', () => {
    expect(netOfR1(chip('dip8/sop', NAMES))).toContain('U1.TRIG');
    const wide = `[${['VPP', 'TRIG', ...Array.from({ length: 26 }, (_, index) => `P${index}`)].join(', ')}]`;
    const result = renderBreadboard(['board: half', 'parts:', '  U1:', '    type: dip28/wide', '    holes: [d5]', `    pins: ${wide}`, 'wires:', '  - U1.TRIG -- a25', ''].join('\n'));
    expect(result.errors).toEqual([]);
  });

  test('allows NC on several pins, prints them and calls them by their numbers', () => {
    const result = chip('dip8', '[NC, IN-, IN+, VSS, NC, OUT, VDD, NC]', [], 'U1.5 -- b5');

    expect(result.errors).toEqual([]);
    expect(netOfR1(result)).toContain('U1.5');
    // 名前は縁取りと字の 2 回描かれるので、1 つだけの名前 (`VSS`) の数と比べる。
    const count = (name: string): number => texts(result.svg).filter((text) => text === name).length;
    expect(count('NC')).toBe(3 * count('VSS'));
  });

  test('refuses a wrong count, a repeated name and a number on another pin, with the line', () => {
    const cases: readonly (readonly [string, string])[] = [
      ['[GND, TRIG, OUT]', 'pins は 8 本ぶんの名前を書きます (今は 3 本)'],
      ['[GND, GND, A, B, C, D, E, F]', 'ピン名 GND が 2 回出てきます'],
      ['["2", TRIG, A, B, C, D, E, F]', 'ピン 1 に、別のピンの番号 2 は付けられません'],
    ];
    for (const [pins, message] of cases) {
      const [first] = chip('dip8', pins).errors;
      expect(first?.message, pins).toContain(message);
      expect(first?.line, pins).toBe(3);
    }
  });

  test('takes the own number of a pin as a name, for a pin whose role is unknown', () => {
    expect(chip('dip8', '["1", TRIG, "3", A, B, C, D, E]').errors).toEqual([]);
  });
});

describe('ピンの名前が決まっている部品の pins:', () => {
  test('is refused instead of being dropped', () => {
    for (const type of ['relay', 'photocoupler', 'pico', 'button', 'usb-c', 'resistor']) {
      const messages = chip(type, '[A, B]').errors.map((error) => error.message);
      expect(messages.some((message) => message.includes('pins は dipN・sipN・device だけに書けます')), `${type}: ${messages.join(' / ')}`).toBe(true);
    }
  });
});
