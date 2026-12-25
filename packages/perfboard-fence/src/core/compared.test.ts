import { describe, expect, it } from 'vitest';
import { comparedPartsOfPerfboard } from './index.ts';

describe('comparedPartsOfPerfboard', () => {
  it('部品の種類と値、基板の外の機器を返す', () => {
    const source = 'board: 5x7cm\nparts:\n  R1: resistor c3 c7 330\n  S1: switch e3 e7\n  V1:\n    type: device\n    at: top\n    pins: ["+", "-"]';
    expect(comparedPartsOfPerfboard(source)).toEqual([{ id: 'R1', type: 'resistor', value: '330' }, { id: 'S1', type: 'switch' }, { id: 'V1', type: 'device' }]);
  });
  it('ボード外の機器は、名札を値として返す', () => {
    const source = 'board: 5x7cm\nparts:\n  V1:\n    type: device\n    at: top\n    label: 電源 5V\n    pins: ["+", "-"]';
    expect(comparedPartsOfPerfboard(source)).toEqual([{ id: 'V1', type: 'device', value: '電源 5V' }]);
  });
});
