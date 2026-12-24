import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { readPinReference } from './pinReference.ts';

describe('ピンの綴り', () => {
  test('最初の点で、部品とピンの名前に分ける', () => {
    expect(readPinReference('U1.OUT')).toEqual({ part: 'U1', pin: 'OUT' });
    expect(readPinReference('U1.5')).toEqual({ part: 'U1', pin: '5' });
  });

  test('点を含むピンの名前 (マイコンの P1.0 など) も読む', () => {
    expect(readPinReference('U1.P1.0')).toEqual({ part: 'U1', pin: 'P1.0' });
    expect(readPinReference('U1.TA0.1/P1.2')).toEqual({ part: 'U1', pin: 'TA0.1/P1.2' });
  });

  test('旧い番地の綴りと、名前の無い綴りは、ピンと読まない', () => {
    expect(readPinReference('a.5_1.5')).toBeNull();
    expect(readPinReference('U1')).toBeNull();
    expect(readPinReference('U1.')).toBeNull();
    expect(readPinReference('.OUT')).toBeNull();
  });
});

describe('点を含むピンの名前を配線に書く', () => {
  test('ネットリストに、その名前で出る', () => {
    const text = '(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (pin input line (at -7.62 0 0) (length 2.54) (name "P1.0") (number "7")))))';
    const { errors, netlist } = compileCircuit(['parts:', '  U1: kicad 5,5 My/X1', '  A: port 2,5', 'wires:', '  - 2,5 -- U1.P1.0', ''].join('\n'), {
      cards: { ...EMPTY_CARD_TABLE, kicad: { 'My/X1': { text } } },
    });
    expect(errors).toEqual([]);
    expect(netlist).toContainEqual({ name: 'A', refs: ['A', 'U1.P1.0'] });
  });

  test('無い名前は、ピンが無いと言う (番地の形の話にしない)', () => {
    const { errors } = compileCircuit(['parts:', '  U1: kicad 5,5 Regulator_Linear/L7805', '  A: port 2,5', 'wires:', '  - 2,5 -- U1.P9.9', ''].join('\n'));
    expect(errors.map(({ message }) => message).join()).toMatch(/P9\.9/);
    expect(errors.map(({ message }) => message).join()).not.toMatch(/番地の形/);
  });
});
