import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

const LM358 = 'Amplifier_Operational/LM358';
const said = (parts: readonly string[], more: readonly string[] = []): readonly string[] =>
  compileCircuit(['parts:', ...parts.map((line) => `  ${line}`), '  IN: port 1,1', '  R9: resistor 1,1 3,1 1k', 'wires:', '  - 1,1 -- 1,2', ...more].join('\n'), { erc: true })
    .erc.map(({ message }) => message).filter((message) => message.includes('電源のピン'));

describe('電源のユニットの描き忘れ', () => {
  test('オペアンプの電源のユニットが無ければ、足りない ID とピンの名前を 1 回だけ言う', () => {
    const messages = said([`U1A: kicad 5,3 ${LM358}`, `U1B: kicad 5,6 ${LM358}`]);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('U1C');
    expect(messages[0]).toMatch(/V\+.*V-|V-.*V\+/);
  });

  test('描いてあれば言わない', () => {
    expect(said([`U1A: kicad 5,3 ${LM358}`, `U1C: kicad 5,6 ${LM358}`])).toEqual([]);
  });

  test('IC ごとに見る: 別の番号の IC に電源があっても、無い IC のことは言う', () => {
    expect(said([`U1A: kicad 5,3 ${LM358}`, `U2A: kicad 5,6 ${LM358}`, `U2C: kicad 8,6 ${LM358}`])).toHaveLength(1);
  });

  test('ロジックの電源のユニットも見る', () => {
    expect(said(['U3A: kicad 5,3 74xx/74HC00'])[0]).toContain('U3E');
  });

  test('ユニットの無い記号では言わない', () => {
    expect(said(['U1: kicad 5,3 Timer/NE555P'])).toEqual([]);
  });

  test('spice: に電源の電圧を書いた図は、省いたと示しているので言わない', () => {
    expect(said([`U1A: kicad 5,3 ${LM358}`], ['spice:', '  U1A: vp=5 vn=0'])).toEqual([]);
  });

  test('check: off なら言わない', () => {
    expect(said([`U1A: kicad 5,3 ${LM358}`], ['style:', '  check: off'])).toEqual([]);
  });

  test('わざと省いた図は expect: で承知できる', () => {
    const { erc } = compileCircuit(['parts:', `  U1A: kicad 5,3 ${LM358}`, '  IN: port 1,1', 'wires:', '  - 1,1 -- U1A.IN1+', 'expect:', '  - match: 電源のピン', '    why: 電源は別の図に描いた'].join('\n'), { erc: true });

    expect(erc.find(({ message }) => message.includes('電源のピン'))).toMatchObject({ expected: '電源は別の図に描いた' });
  });
});
