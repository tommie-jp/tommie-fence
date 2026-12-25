import { describe, expect, it } from 'vitest';
import { comparedPartsOfBreadboard } from './index.ts';

describe('comparedPartsOfBreadboard', () => {
  it('部品の種類 (姿つき) と値を返す', () => {
    const source = 'parts:\n  R1: resistor a5 a10 330\n  C1: capacitor/electrolytic b2 b4 10u\n  Q1: transistor c12 c13 c14 2SC1815';
    expect(comparedPartsOfBreadboard(source)).toEqual([
      { id: 'R1', type: 'resistor', value: '330' }, { id: 'C1', type: 'capacitor/electrolytic', value: '10u' }, { id: 'Q1', type: 'transistor', value: '2SC1815' },
    ]);
  });
  it('ボード外の機器は、名札を値として返す', () => {
    const source = 'parts:\n  U1:\n    type: device\n    at: top\n    label: Pico 2\n    pins: [GP1, GND]\n  PS:\n    type: device\n    at: top\n    pins: ["+", "-"]';
    expect(comparedPartsOfBreadboard(source)).toEqual([{ id: 'U1', type: 'device', value: 'Pico 2' }, { id: 'PS', type: 'device' }]);
  });
  it('複数の枚は続けて返し、値の無い部品には付けない', () => {
    const source = 'sheets:\n  - name: a\n    parts:\n      S1: switch a5 a9\n  - name: b\n    parts:\n      R2: resistor a5 a10 1k';
    expect(comparedPartsOfBreadboard(source)).toEqual([{ id: 'S1', type: 'switch' }, { id: 'R2', type: 'resistor', value: '1k' }]);
  });
});
