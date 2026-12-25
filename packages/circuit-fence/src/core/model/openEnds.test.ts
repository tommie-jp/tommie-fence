import { describe, expect, test } from 'vitest';
import { openEndsOf } from './openEnds.ts';

const fence = (parts: readonly string[], wires: readonly string[], rest = ''): string =>
  ['parts:', ...parts.map((part) => `  ${part}`), 'wires:', ...wires.map((wire) => `  - ${wire}`), rest].join('\n');
const PARTS = ['IN: port 1,1', 'R1: resistor 2,1 4,1 1k', 'C1: capacitor 4,1 4,3 1u', 'G1: ground 4,3'];
const NONE = { ends: [], symbols: [] };

describe('openEndsOf', () => {
  test('finds nothing when every end meets a part', () => {
    expect(openEndsOf(fence(PARTS, ['1,1 -- 2,1']))).toEqual(NONE);
  });

  test('names the wire and the cell where it ends in the open', () => {
    expect(openEndsOf(fence(PARTS, ['1,1 -- 2,1', '4,1 -- 6,1']))).toEqual({ ends: [{ wire: '4,1 -- 6,1', at: '6,1' }], symbols: [] });
  });

  test('names a one-terminal symbol that meets nothing', () => {
    expect(openEndsOf(fence([...PARTS, 'OUT: port 7,1'], ['1,1 -- 2,1']))).toEqual({ ends: [], symbols: [{ id: 'OUT', type: 'port', at: '7,1' }] });
  });

  test('names a port left alone even when another port of the same name is wired', () => {
    expect(openEndsOf(fence([...PARTS, 'IN: port 7,1'], ['1,1 -- 2,1']))).toEqual({ ends: [], symbols: [{ id: 'IN', type: 'port', at: '7,1' }] });
  });

  test('names a lone port in a drawing whose parts join only by sharing cells', () => {
    const joined = 'parts:\n  R1: resistor 1,1 3,1 1k\n  C1: capacitor 3,1 3,3 1u';
    expect(openEndsOf(`${joined}\n  OUT: port 5,1`).symbols).toEqual([{ id: 'OUT', type: 'port', at: '5,1' }]);
    expect(openEndsOf(`${joined}\n  OUT: port 3,1\n  G1: ground 5,3`)).toEqual(NONE);
    expect(openEndsOf(`${joined}\n  OUT: port 5,1\npoints:\n  out: 5,1`)).toEqual(NONE);
  });

  test('accepts a symbol on the corner of a bent wire', () => {
    const parts = ['V1: battery 1,1 1,5 5V', 'R1: resistor 1,1 3,1 1k', 'OUT: port 5,1', 'R2: resistor 5,3 5,5 1k', 'G1: ground 1,7', 'R3: resistor 1,5 3,5 1k'];
    expect(openEndsOf(fence(parts, ['3,1 -| 5,3', '1,5 |- 5,7', '5,7 -- 5,5']))).toEqual(NONE);
  });

  test('stays quiet about samples of symbols that share a net only by name', () => {
    expect(openEndsOf('parts:\n  G1: ground 1,1\n  G2: ground 3,1\n  IN: port 5,1')).toEqual(NONE);
    expect(openEndsOf('parts:\n  VCC: vcc 1,1 5V\n  VDD: vcc 3,1 5V\n  IN: port 5,1')).toEqual(NONE);
  });

  test('accepts an end on the middle of another wire', () => {
    expect(openEndsOf(fence([...PARTS, 'OUT: port 7,1', 'R2: resistor 5,2 5,3 1k', 'G2: ground 5,3'], ['1,1 -- 2,1', '4,1 -- 7,1', '5,1 -- 5,2']))).toEqual(NONE);
  });

  test('stays quiet where the author named the cell or wrote beside it', () => {
    const wires = ['1,1 -- 2,1', '4,1 -- 6,1'];
    expect(openEndsOf(fence(PARTS, wires, 'points:\n  open: 6,1'))).toEqual(NONE);
    expect(openEndsOf(fence(PARTS, wires, 'notes:\n  - text 6.2,1: open'))).toEqual(NONE);
  });

  test('stays quiet about samples of symbols, drawings without wires, and check: off', () => {
    expect(openEndsOf(fence(['Q1: npn 3,3'], ['1,3 -- Q1.B', '3,1 -- Q1.C', 'Q1.E -- 3,5']))).toEqual(NONE);
    expect(openEndsOf('parts:\n  P1: port 1,1')).toEqual(NONE);
    expect(openEndsOf(fence(PARTS, ['1,1 -- 2,1', '4,1 -- 6,1'], 'style:\n  check: off'))).toEqual(NONE);
  });
});
