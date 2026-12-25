import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const said = (parts: readonly string[], wires: readonly string[], more: readonly string[] = []): readonly string[] =>
  compileCircuit(['parts:', ...parts.map((line) => `  ${line}`), 'wires:', ...wires.map((line) => `  - ${line}`), ...more].join('\n'), { erc: true })
    .erc.map(({ message }) => message).filter((message) => message.includes('どちらも出力'));
const AMPS = ['U1A: kicad 5,3 Amplifier_Operational/LM358', 'U1B: kicad 10,3 Amplifier_Operational/LM358', 'R1: resistor 12,3 14,3 1k'];

describe('出力どうしの衝突', () => {
  test('2 つの出力が同じネットに来ていれば、両方のピンを 1 回だけ言う', () => {
    const messages = said(AMPS, ['U1A.1 -- 7,3', '7,3 -- U1B.7', 'U1B.7 -- 12,3']);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('U1A.OUT1 と U1B.OUT2');
  });

  test('抵抗を挟めば言わない。入力に来るだけの出力も言わない', () => {
    expect(said(AMPS, ['U1A.1 -- 12,3', '14,3 -- U1B.7', 'U1A.1 -- U1A.2'])).toEqual([]);
  });

  test('電源を出すピン (レギュレーターの出力) も出力に数える', () => {
    expect(said(['U1: kicad 5,3 Regulator_Linear/L7805', 'U2: kicad 5,8 Regulator_Linear/L7805'], ['U1.3 -- U2.3'])).toHaveLength(1);
  });

  test('3 つ以上でも 1 つのネットには 1 回だけ', () => {
    const three = [...AMPS, 'U2A: kicad 5,8 Amplifier_Operational/LM358'];
    expect(said(three, ['U1A.1 -- U1B.7', 'U1B.7 -- U2A.1'])).toHaveLength(1);
  });

  test('ピンの種類の分からない箱では言わない。check: off でも言わない', () => {
    expect(said(['U1: dip8 5,3 NE555', 'U2: dip8 9,3 NE555'], ['U1.3 -- U2.3'])).toEqual([]);
    expect(said(AMPS, ['U1A.1 -- U1B.7'], ['style:', '  check: off'])).toEqual([]);
  });
});

describe('KiCad が「つながない」とするピン', () => {
  const erc = (pins: readonly number[]): string => compileCircuit(
    `parts:\n  U1: kicad 5,3 Amplifier_Operational/LM741\n  IN: port 1,1\nwires:\n${pins.map((pin) => `  - 1,1 -- U1.${pin}`).join('\n')}`, { erc: true },
  ).erc.map(({ message }) => message).join('\n');

  test('空いていても言わない', () => {
    expect(erc([1, 2, 3, 4, 5, 6, 7])).not.toContain('をどの配線も指していません');
  });

  test('ほかのピンが空いていれば、そちらだけを言う', () => {
    expect(erc([1, 2, 3, 4, 5, 7])).toMatch(/U1 のピン OUT をどの配線も指していません/);
  });
});
