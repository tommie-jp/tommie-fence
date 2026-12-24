import { expect, it } from 'vitest';
import { timerNotes } from './timer.ts';

const NETS = [
  { refs: ['U1.VCC', 'U1.RESET', 'R1.1'] }, { refs: ['U1.DISCH', 'R1.2', 'R2.1'] },
  { refs: ['U1.THRES', 'U1.TRIG', 'R2.2', 'C1.+'] }, { refs: ['U1.GND', 'C1.-'] },
];
const source = (r2: string): string => `parts:\n  R1: resistor b5 b9 10k\n  R2: resistor c9 c14 ${r2}\n  C1: capacitor/electrolytic b14(+) b17(-) 10u`;

it('555 の周期を、値から計算して言う', () => {
  expect(timerNotes(source('68k'), NETS)[0]).toContain('周期 約 1 秒 (約 0.99 Hz)');
  expect(timerNotes(source('33k'), NETS)[0]).toContain('約 1.9 Hz');
});

it('値の読めない図と、くり返し発振の形でない図では言わない', () => {
  expect(timerNotes(source(''), NETS)).toEqual([]);
  expect(timerNotes(source('68k'), [NETS[0]!, NETS[1]!, { refs: ['U1.THRES', 'C1.+'] }, NETS[3]!])).toEqual([]);
});
