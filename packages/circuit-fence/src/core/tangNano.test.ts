import { describe, expect, test } from 'vitest';
import { compileCircuit } from './index.ts';
import { PART_NAMES, PART_PREFIXES, lookupPartType, lookupPin } from './parts.ts';
import { markedText } from './tex/markedText.ts';

/** Tang Nano 9K。ピンの名前は実体配線図の 2 つと同じ表 (fence-kit)。 */
describe('Tang Nano 9K', () => {
  test('is a 48-pin box named by the table of the boards', () => {
    const type = lookupPartType('tang-nano-9k')!;

    expect(PART_NAMES['tang-nano-9k']).toBe('Tang Nano 9K');
    expect(PART_PREFIXES['tang-nano-9k']).toBe('U');
    expect(lookupPin(type, 'IO38')).not.toBeNull();
    expect(lookupPin(type, '3V3')).not.toBeNull();
    expect(lookupPin(type, 'IO1')).toBeNull();
  });

  test('writes the chip name in the box and wires a leg by its name', () => {
    const result = compileCircuit([
      'parts:', '  U1: tang-nano-9k 5,4', '  R1: resistor 9,1 11,1 330', 'wires:', '  - U1.IO25 -| 9,1', '',
    ].join('\n'));

    expect(result.errors).toEqual([]);
    expect(result.tex).toContain('num pins=48');
    expect(markedText({ tex: result.tex ?? '', notes: result.notes })).toContain('«GW1NR');
    expect(result.netlist.find((net) => net.refs.includes('R1.1'))?.refs).toContain('U1.IO25');
  });
});

/** Tang Nano 20K。40 本。スピーカーのパッドはヘッダの外なので回路図の箱の足にはしない。 */
describe('Tang Nano 20K', () => {
  test('is a 40-pin box with the chip name GW2AR', () => {
    const type = lookupPartType('tang-nano-20k')!;
    const result = compileCircuit([
      'parts:', '  U1: tang-nano-20k 5,4', '  R1: resistor 9,1 11,1 330', 'wires:', '  - U1.IO56 -| 9,1', '',
    ].join('\n'));

    expect(PART_NAMES['tang-nano-20k']).toBe('Tang Nano 20K');
    expect(PART_PREFIXES['tang-nano-20k']).toBe('U');
    expect(lookupPin(type, 'GND39')).not.toBeNull();
    expect(result.errors).toEqual([]);
    expect(result.tex).toContain('num pins=40');
    expect(markedText({ tex: result.tex ?? '', notes: result.notes })).toContain('«GW2AR');
  });
});
