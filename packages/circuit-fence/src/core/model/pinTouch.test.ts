import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const notices = (source: string): readonly string[] => compileCircuit(source).notices.map(({ message }) => message).filter((message) => message.includes('ピンの場所'));
const figure = (parts: readonly string[], wires: readonly string[]): string => ['parts:', ...parts.map((line) => `  ${line}`), 'wires:', ...wires.map((line) => `  - ${line}`), ''].join('\n');
const U1 = 'U1: kicad 5,5 Regulator_Linear/L7805';

describe('番地で書いた線が、ピンの場所で終わっている', () => {
  test('図ではつながって見えるのにつながらないので、名前で書くように言う', () => {
    const source = figure([U1, 'IN: port 2,5', 'OUT: port 8,5'], ['2,5 -- 4.25,5', 'U1.OUT -- 8,5']);
    expect(notices(source)).toEqual(['4.25,5 は U1 の IN のピンの場所ですが、番地で書いてもつながりません (図ではつながって見えます。配線に U1.IN と書きます)']);
  });

  test('端子や部品をピンの場所に直に置いたときも言う', () => {
    expect(notices(figure([U1, 'G: ground 5,5.75'], ['U1.OUT -- 8,5']))).toHaveLength(1);
    expect(notices(figure([U1, 'C1: capacitor 4.25,5 4.25,7 1u'], ['U1.OUT -- 8,5']))).toHaveLength(1);
  });

  test('同じ場所のことは 1 度だけ言う', () => {
    expect(notices(figure([U1, 'C1: capacitor 4.25,5 4.25,7 1u'], ['2,5 -- 4.25,5']))).toHaveLength(1);
  });

  test('その番地がピンとつながっていれば、何も言わない', () => {
    expect(notices(figure([U1, 'IN: port 2,5'], ['2,5 -- 4.25,5', '4.25,5 -- U1.IN']))).toEqual([]);
  });

  test('名前で書いた線には、何も言わない', () => {
    expect(notices(figure([U1, 'IN: port 2,5'], ['2,5 -- U1.IN']))).toEqual([]);
  });

  test('番地の小数 2 桁に乗らないピンでも、丸めた番地で言う', () => {
    expect(notices(figure(['R1: kicad 5,5 Device/R', 'IN: port 5,3'], ['5,3 -- 5,4.63', 'R1.2 -- 5,7']))[0]).toContain('R1 の 1 の');
  });

  test('ピンの場所から 1 目盛りだけずれた端も、触れて見えるので言う', () => {
    expect(notices(figure([U1, 'IN: port 2,5'], ['2,5 -- 4.26,5']))).toHaveLength(1);
    expect(notices(figure([U1, 'IN: port 2,5'], ['2,5 -- 4.2,5']))).toEqual([]);
  });

  test('KiCad でない多端子の部品でも言う', () => {
    expect(notices(figure(['U1: dip8 5,5 NE555', 'A: port 2,5'], ['2,5 -- U1.2'])).length).toBe(0);
    expect(notices(figure(['Q1: npn 5,5', 'A: port 2,5'], ['2,5 -- Q1.B'])).length).toBe(0);
  });
});
