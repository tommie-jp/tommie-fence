import { describe, expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';

/**
 * 3 ピンのディスクリート (52 の docs/119)。型番が fence-kit の表にあれば、書いた穴の順
 * (印字面を手前に、左から) に表の名前で呼ぶ。
 */

const fence = (...lines: string[]): string => ['board: 20x10', ...lines, ''].join('\n');
const refsOf = (text: string): readonly string[] => renderPerfboard(text).netlist.flatMap((net) => net.refs);

describe('3 ピンのディスクリートのピンの名前', () => {
  test('names the legs of a 2SC1815 E C B from the left', () => {
    expect(refsOf(fence('parts:', '  Q1: transistor c3 c4 c5 2SC1815', 'wires:', '  - c3 -- e3', '  - c4 -- e4', '  - c5 -- e5')))
      .toEqual(expect.arrayContaining(['Q1.E', 'Q1.C', 'Q1.B']));
  });

  test('names a 2N7000 S G D and a BS170 D G S', () => {
    expect(refsOf(fence('parts:', '  Q1: transistor c3 c4 c5 2N7000', '  Q2: transistor c9 c10 c11 BS170', 'wires:', '  - c3 -- e3', '  - c9 -- e9')))
      .toEqual(expect.arrayContaining(['Q1.S', 'Q1.G', 'Q1.D', 'Q2.D', 'Q2.G', 'Q2.S']));
  });

  test('numbers the legs for a model that is not in the table', () => {
    expect(refsOf(fence('parts:', '  Q1: transistor c3 c4 c5 BC547'))).toEqual(expect.arrayContaining(['Q1.1', 'Q1.2', 'Q1.3']));
  });

  test('names the legs of a regulator in the order of its package', () => {
    expect(refsOf(fence('parts:', '  U1: regulator c3 c4 c5 78L05'))).toEqual(expect.arrayContaining(['U1.OUT', 'U1.GND', 'U1.IN']));
  });
});

describe('直付けの SOT-23 のピンの名前', () => {
  const wired = (line: string): string => fence('parts:', line, 'wires:', '  - d5 -- f5', '  - d6 -- f6', '  - c6 -- a6');

  test('names a 2N7002 and a BSS84 by the terminal numbers, in the order the holes are written', () => {
    for (const model of ['2N7002', '2n7002k', 'BSS84']) {
      const nets = renderPerfboard(wired(`  Q1: transistor/sot23 d5 d6 c6 ${model}`)).netlist;
      // 1 番 d5 = G、2 番 d6 = S、3 番 c6 = D。
      expect(nets.map((net) => net.refs), model).toEqual(expect.arrayContaining([['Q1.G'], ['Q1.S'], ['Q1.D']]));
    }
    const text = wired('  Q1: transistor/sot23 d5 d6 c6 2N7002') + '  - Q1.D -- a8\n';
    expect(renderPerfboard(text).errors).toEqual([]);
  });

  test('keeps numbers where the row of the table is not in terminal order', () => {
    // 変換基板は穴の並びが基板ごとに違う。2SC1815 の表は TO-92 の足の順。sot346 は別のパッケージ。
    for (const written of ['sot23-dip d5 d6 d7 2N7002', 'sot23 d5 d6 c6 2SC1815', 'sot346 d5 d6 c6 2N7002', 'sot23 d5 d6 c6 BC847']) {
      expect(refsOf(fence('parts:', `  Q1: transistor/${written}`)), written).toEqual(expect.arrayContaining(['Q1.1', 'Q1.2', 'Q1.3']));
    }
  });

  test('takes the names and the numbers in nets:', () => {
    const errorsWith = (pin: string): readonly unknown[] =>
      renderPerfboard(fence('parts:', '  Q1: transistor/sot23 d5 d6 c6 2N7002', '  R1: resistor/2012 f6 f7 10k', 'wires:', '  - c6 -- f6',
        'nets:', `  OUT: [${pin}, R1.1]`)).errors;
    expect(errorsWith('Q1.D')).toEqual([]);
    expect(errorsWith('Q1.3')).toEqual([]);
    expect(errorsWith('Q1.G')).not.toEqual([]);
  });

  test('takes the names and the numbers in unused:', () => {
    const messages = (refs: string): string => {
      const { errors, notices, erc } = renderPerfboard(fence(
        'parts:', '  Q1: transistor/sot23 d5 d6 c6 2N7002', '  R1: resistor a1 a5', '  R2: resistor b1 b5',
        'wires:', '  - a1 -- b1', '  - a5 -- b5', `unused: [${refs}]`,
      ));
      return [...errors, ...notices, ...erc].map((one) => one.message).join('\n');
    };
    // 1 本足りなければ言われる = 検査が掛かっている。
    expect(messages('Q1.1, Q1.2')).toContain('Q1.D');
    expect(messages('Q1.1, Q1.2, Q1.3')).toBe('');
    expect(messages('Q1.G, Q1.S, Q1.D')).toBe('');
    expect(messages('Q1.4')).toContain('ありません');
  });
});
