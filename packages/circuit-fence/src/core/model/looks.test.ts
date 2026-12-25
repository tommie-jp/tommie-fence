import { describe, expect, test } from 'vitest';
import { looksOfCircuit } from './looks.ts';

describe('looksOfCircuit', () => {
  test('measures the spread of the addresses in centimetres', () => {
    const source = 'parts:\n  V1: vcc 1,1 5V\n  R1: resistor 1,1 1,2 1k\n  G1: ground 4,3\nwires:\n  - 1,2 |- 4,3\nstyle:\n  pitch: 1.5';
    expect(looksOfCircuit(source)).toEqual({
      pitch: 1.5, parts: 3, boxPins: [], width: 4.5, height: 3, grid: false, supplies: [], through: ['R1'], capacitors: [], leds: [],
      kinds: [{ id: 'V1', type: 'vcc', value: '+5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'G1', type: 'ground' }],
    });
  });

  test('counts a single column as one cell wide', () => {
    expect(looksOfCircuit('parts:\n  R1: resistor 1,1 1,3 1k')).toMatchObject({ width: 2, height: 4 });
  });

  test('tells the supplies that are drawn as parts, with their plus and minus', () => {
    const source = 'parts:\n  B1: battery 1,1 1,3 5\n  V2: vsource 3,1 3,3 12V\n  S1: sine 5,1 5,3 1V\nstyle:\n  grid: on';
    expect(looksOfCircuit(source)).toMatchObject({
      grid: true,
      supplies: [{ id: 'B1', value: '5', plus: '1,1', minus: '1,3' }, { id: 'V2', type: 'vsource', value: '12V' }],
    });
  });

  test('tells the big boxes apart, because they take room by themselves', () => {
    expect(looksOfCircuit('parts:\n  U1: ic 5,5 74HC4040\n  U2: ic 12,5 NE555')?.boxPins).toEqual([16]);
  });

  test('has nothing to say about a fence without parts', () => {
    expect(looksOfCircuit('parts: [')).toBeNull();
  });
});
