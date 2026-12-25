import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { pinCellsOf } from './pinCells.ts';

const place = (part: string, style = ''): string => ['parts:', `  ${part}`, style].join('\n');
const pinsOf = (source: string) => Object.fromEntries((pinCellsOf(source)[0]?.pins ?? []).map((pin) => [pin.name, pin]));

describe('pinCellsOf', () => {
  test('gives the address, the number and the side of every pin of an IC', () => {
    const [part] = pinCellsOf(place('U1: ic 8,6 NE555'));
    expect(part).toMatchObject({ id: 'U1', type: 'ic', at: '8,6' });
    expect(part?.pins).toHaveLength(8);
    expect(pinsOf(place('U1: ic 8,6 NE555'))).toMatchObject({
      OUT: { number: '3', side: 'right', at: '9.25,6', exact: true },
      TRIG: { number: '2', side: 'left', at: '6.75,6.5', exact: true },
      VCC: { number: '8', side: 'top', at: '8,5.1', exact: true },
    });
  });

  test('matches the addresses written in the KiCad example', () => {
    const pins = pinsOf(place('U1: kicad 5,4 Timer/NE555P'));
    expect([pins.OUT?.at, pins.DISCH?.at, pins.THRES?.at, pins.TRIG?.at]).toEqual(['6,4', '4,3.75', '4,4.25', '4,4.5']);
    expect(pins.OUT?.number).toBe('3');
  });

  test('lists the pins of a side from the top down, whatever their numbers', () => {
    const right = pinCellsOf(place('U1: dip8 5,5 NE555'))[0]?.pins.filter(({ side }) => side === 'right');
    expect(right?.map(({ name }) => name)).toEqual(['VCC', 'DISCH', 'THRES', 'CONT']);
  });

  test('follows the turn and the pitch', () => {
    expect(pinsOf(place('Q1: npn 5,5 2SC1815')).B).toMatchObject({ side: 'left', at: '4.64,5' });
    expect(pinsOf(place('Q1: npn 5,5 mirror 2SC1815')).B).toMatchObject({ side: 'right', at: '5.36,5' });
    expect(pinsOf(place('U1: ic 8,6 NE555', 'style:\n  pitch: 1.2')).OUT?.at).not.toBe('9.25,6');
  });

  test('says when the address is rounded, because four decimals cannot hold it', () => {
    // オペアンプの入力は番地に乗らない。IC のピンは、先の位置 (列) が丸めでも、並べる側の行は乗る。
    expect(pinsOf(place('U1: opamp 5,5'))['+']).toMatchObject({ at: '4.49,5.21', exact: false });
    expect(pinsOf(place('U1: opamp 5,5', 'style:\n  pitch: 1.6'))['+']).toMatchObject({ at: '4.3625,5.2625', exact: false });
    expect(pinsOf(place('U1: ic 8,6 NE555', 'style:\n  pitch: 1.6')).OUT).toMatchObject({ at: '9.4375,6', exact: true });
  });

  test('does not pull a pin above the first row back onto the grid', () => {
    expect(pinsOf(place('U1: ic 5,1 NE555')).VCC?.at).toBe('5,0.1');
  });

  test('ignores a turn that the figure ignores too', () => {
    expect(pinsOf(place('U1: ic 8,6 r90 NE555')).OUT?.at).toBe('9.25,6');
  });

  test('omits the number when the name already is the number', () => {
    expect(pinCellsOf(place('J1: sip4 5,5'))[0]?.pins[0]).toMatchObject({ name: '1', number: null });
  });

  test('skips two-terminal parts, power symbols and unreadable fences', () => {
    expect(pinCellsOf('parts:\n  R1: resistor 1,1 3,1 1k\n  G1: ground 3,1')).toEqual([]);
    expect(pinCellsOf('parts: [')).toEqual([]);
  });

  test.each(['ic 8,6 NE555', 'dip8 8,6 NE555', 'dip8 8,6 r90 NE555', 'kicad 8,6 Timer/NE555P', 'kicad 8,6 r90 mirror Timer/NE555P'])('a straight wire to the pin row or column is not called slanted (%s)', (spelled) => {
    const part = `U1: ${spelled}`;
    const pins = pinCellsOf(place(part))[0]?.pins ?? [];
    expect(pins).toHaveLength(8);
    for (const { name, side, at } of pins) {
      const [col, row] = at.split(',');
      const level = side === 'left' || side === 'right';
      const slanted = (cell: string): boolean => compileCircuit(`${place(part)}\nwires:\n  - U1.${name} -- ${cell}`)
        .notices.some(({ message }) => message.includes('斜めに入ります'));
      expect([name, slanted(level ? `${side === 'left' ? 2 : 14},${row}` : `${col},${side === 'top' ? 1 : 12}`)]).toEqual([name, false]);
      expect([name, slanted(level ? `${side === 'left' ? 2 : 14},11.3` : `13.3,${side === 'top' ? 1 : 12}`)]).toEqual([name, true]);
    }
  });
});
