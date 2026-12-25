import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

/** 電源のピンを見せない古い 74 系の記号 (KiCad 4 の頃の形)。どのユニットにも同じ電源のピンが付く。 */
const pin = (kind: string, number: string, name: string, x: number, y: number, more = ''): string =>
  `(pin ${kind} line (at ${x} ${y} ${x < 0 ? 0 : 180}) (length 2.54) ${more} (name "${name}") (number "${number}"))`;
const POWER = `(symbol "OLD_0_0" ${pin('power_in', '14', 'VCC', -2.54, 5.08, '(hide yes)')} ${pin('power_in', '7', 'GND', -2.54, -5.08, '(hide yes)')})`;
const gate = (unit: number): string => `(symbol "OLD_${unit}_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) ${pin('input', String(unit * 3 - 2), 'A', -7.62, 0)} ${pin('output', String(unit * 3), 'Y', 7.62, 0)})`;
const library = (...units: readonly string[]): string => `(kicad_symbol_lib (symbol "OLD" ${units.join(' ')}))`;
const OLD = library(POWER, gate(1), gate(2));

const said = (rows: readonly string[], text = OLD) => {
  const { errors, erc } = compileCircuit([...rows, ''].join('\n'), { erc: true, cards: { ...EMPTY_CARD_TABLE, kicad: { 'My/OLD': { text } } } });
  expect(errors).toEqual([]);
  return erc.filter(({ message }) => message.includes('隠れた電源のピン'));
};
const PARTS = ['parts:', '  U1A: kicad 6,5 My/OLD', '  VCC: vcc 3,2 5V', '  G1: ground 3,8', '  IN: port 2,5'];

describe('隠れた電源のピン', () => {
  test('つながっていなければ、IC ごとに 1 回、ピンの名前と引き方を言う', () => {
    const messages = said([...PARTS, '  U1B: kicad 12,5 My/OLD', 'wires:', '  - 2,5 -- U1A.A']);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toContain('U1 ');
    expect(messages[0]?.message).toContain('VCC、GND');
    expect(messages[0]?.message).toContain('U1A.VCC');
    expect(messages[0]?.line).toBe(2);
  });

  test('どれか 1 つのユニットで線を引けば言わない', () => {
    expect(said([...PARTS, '  U1B: kicad 12,5 My/OLD', 'wires:', '  - 3,2 -- U1A.VCC', '  - 3,8 -- U1B.GND'])).toEqual([]);
  });

  test('片方だけ引いたら、残りだけを言う', () => {
    const [only] = said([...PARTS, 'wires:', '  - 3,2 -- U1A.VCC']);

    expect(only?.message).toContain('(GND)');
  });

  test('見えているピンと同じ場所に重ねた物は、見えるピンが受け持つので言わない', () => {
    const stacked = library(`(symbol "OLD_1_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) ${pin('power_in', '1', 'GND', -7.62, 0)} ${pin('power_in', '2', 'GND', -7.62, 0, '(hide yes)')})`);

    expect(said(['parts:', '  U1: kicad 6,5 My/OLD', '  G1: ground 3,8', 'wires:', '  - 3,8 -- 3,5'], stacked)).toEqual([]);
  });

  test('隠れていても、電源でないピンのことは言わない', () => {
    const other = library(`(symbol "OLD_1_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) ${pin('no_connect', '1', 'NC', -7.62, 0, '(hide yes)')})`);

    expect(said(['parts:', '  U1: kicad 6,5 My/OLD', '  G1: ground 3,8', 'wires:', '  - 3,8 -- 3,5'], other)).toEqual([]);
  });

  test('わざと省いた図は expect: で承知できる', () => {
    const [only] = said([...PARTS, 'wires:', '  - 2,5 -- U1A.A', 'expect:', '  - match: 隠れた電源のピン', '    why: 電源は本文に書いた']);

    expect(only).toMatchObject({ expected: '電源は本文に書いた' });
  });
});
