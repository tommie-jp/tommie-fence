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
