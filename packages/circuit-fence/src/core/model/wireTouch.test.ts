import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const notices = (source: string) => compileCircuit(source).notices.filter(({ message }) => /先を通っています|この線の上に見えます/.test(message));
const messages = (source: string): readonly string[] => notices(source).map(({ message }) => message);
const figure = (parts: readonly string[], wires: readonly string[]): string => ['parts:', ...parts.map((line) => `  ${line}`), 'wires:', ...wires.map((line) => `  - ${line}`), ''].join('\n');
// ピンの先は CONT が 5,3、VCC が 5.25,3、OUT が 6,4。
const U1 = 'U1: kicad 5,4 Timer/NE555P';

describe('線が、つながっていないピンの先を通っている', () => {
  test('曲げた線の横の区間が隣のピンの先を通るのを言う (Copilot が描いた 555 の点滅回路)', () => {
    const source = figure([U1, 'V: vcc 2,2 5V', 'C2: capacitor 10,5 10,6.5 10n'], ['2,2 -- 5.25,2 -- U1.VCC', 'U1.CONT -| 10,3 |- 10,5']);
    expect(messages(source)).toEqual([
      'この線は、つながっていない U1 のピン VCC (5.25,3) の先を通っています (図ではつながって見えます。つながないなら線を別の行か列へ回し、つなぐなら配線にピンの名前を書きます)',
    ]);
    expect(notices(source)[0]?.line).toBe(7);
  });

  test('どの配線も指していないピンの先を通っても言う', () => {
    expect(messages(figure([U1, 'A: port 4,3', 'B: port 8,3'], ['4,3 -- 8,3']))[0]).toContain('VCC (5.25,3)、CONT (5,3) の先');
  });

  test('同じネットのピンの先を通るのは、何も言わない', () => {
    expect(messages(figure([U1, 'A: port 8,3'], ['U1.CONT -| 8,3', 'U1.VCC -- 5.25,2 -- 8,2 -- 8,3']))).toEqual([]);
  });

  test('ピンの先から 0.1 離れた線には、何も言わない', () => {
    expect(messages(figure([U1, 'A: port 4,2.9', 'B: port 8,2.9'], ['4,2.9 -- 8,2.9']))).toEqual([]);
  });

  test('KiCad の記号が見せないピン (LM741 の NC) は図に無いので、何も言わない', () => {
    expect(messages(figure(['U1: kicad 5,4 Amplifier_Operational/LM741', 'A: port 5,2', 'B: port 5,3.9'], ['5,2 -- 5,3.9']))).toEqual([]);
  });

  test('ピンの線を十字に横切るだけなら、何も言わない', () => {
    expect(messages(figure([U1, 'A: port 5.25,2', 'B: port 8,2.5'], ['5.25,2 -- U1.VCC', '4,2.5 -- 8,2.5']))).toEqual([]);
  });
});

describe('ピンへ行く線の途中に、ほかの端が乗っている', () => {
  test('配線の端が乗ってもつながらないことを言う', () => {
    const source = figure([U1, 'R3: resistor 7,5 7,7 330', 'R4: resistor 8,4 10,4 1k'], ['U1.OUT -- 8,4', '7,4 -- 7,5']);
    expect(messages(source)).toEqual([
      '7,4 はこの線の上に見えますが、つながりません (つなぐなら、そこを通る番地で配線を分けます。つながないなら離します)',
    ]);
    expect(notices(source)[0]?.line).toBe(6);
  });

  test('部品の端が乗っても言う', () => {
    expect(messages(figure([U1, 'R3: resistor 7,4 7,7 330', 'R4: resistor 8,4 10,4 1k'], ['U1.OUT -- 8,4']))).toHaveLength(1);
  });

  test('その番地で切って書いてあれば、何も言わない', () => {
    expect(messages(figure([U1, 'R3: resistor 7,4 7,7 330', 'R4: resistor 8,4 10,4 1k'], ['U1.OUT -- 7,4 -- 8,4']))).toEqual([]);
  });

  test('番地どうしの線の途中に乗るのは、つながるので何も言わない', () => {
    expect(messages(figure(['A: port 1,1', 'B: port 5,1', 'R1: resistor 3,1 3,3 1k'], ['1,1 -- 5,1']))).toEqual([]);
  });

  test('check: off なら言わない', () => {
    const source = figure([U1, 'R3: resistor 7,4 7,7 330', 'R4: resistor 8,4 10,4 1k'], ['U1.OUT -- 8,4']);
    expect(messages(`${source}style:\n  check: off\n`)).toEqual([]);
  });
});
