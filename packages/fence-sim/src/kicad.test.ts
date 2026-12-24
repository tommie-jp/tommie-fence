import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import { testEngine } from './engines/testing.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

/** 手元の KiCad の記号 (カードの表) で描いた回路を回す。記号は手で書いた物。 */
const engine = await testEngine();
afterAll(() => engine.dispose());

const pin = (number: string, name: string, x: number): string => `(pin passive line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
const R = `(kicad_symbol_lib (symbol "R" (symbol "R_1_1" ${pin('1', '', 0)} ${pin('2', '', 5.08)})))`;
const NPN = `(kicad_symbol_lib (symbol "2N3904" (property "Description" "NPN Transistor") (symbol "2N3904_1_1" ${pin('1', 'E', 0)} ${pin('2', 'B', 5.08)} ${pin('3', 'C', 10.16)})))`;
const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Device/R': { text: R }, 'Transistor_BJT/2N3904': { text: NPN } } };

const value = ({ operating }: SimResult, key: string) => operating.find((row) => row.key === key)?.value;

const DIVIDER = [
  'parts:', '  V1: vsource 1,1 1,5 5', '  U1: kicad 3,3 Device/R', '  R2: resistor 5,1 5,5 1k', '  OUT: port 5,1', '  G1: ground 1,5',
  'wires:', '  - 1,1 -- U1.1', '  - U1.2 -- 5,1', '  - 5,5 -- 1,5', 'spice:', '  U1: r=1k', '',
].join('\n');

describe('手元の KiCad の記号', () => {
  test('抵抗の記号を入れた分圧は、手計算の 2.5 V になる', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'op', cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeCloseTo(2.5, 6);
  });

  test('値の差し替えも、同じ表で読む', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'op', values: { R2: '3k' }, cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeCloseTo(3.75, 6);
  });

  test('KiCad の部品の値は、差し替えずに spice: を書き替えるように言う', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'op', values: { U1: '3k' }, cards }, engine);
    expect(result.problems.join()).toMatch(/U1.*spice:/);
  });

  test('トランジスタは、ピンの名前で結ばれて導通する', async () => {
    const source = [
      'parts:', '  VCC: vcc 5,1 5V', '  R1: resistor 1,3 3,3 10k', '  R2: resistor 5,1 5,2 1k', '  U1: kicad 5,5 Transistor_BJT/2N3904', '  B: vcc 1,3 5V', '  OUT: port 5,2', '  G1: ground 9,9',
      'wires:', '  - 3,3 -- U1.B', '  - 5,2 -- U1.C', '  - U1.E -- 9,9', '',
    ].join('\n');
    const result = await simulate({ source, analysis: 'op', cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeLessThan(0.2);
  });
});
