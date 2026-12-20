import { describe, expect, test } from 'vitest';
import { scenesOfCircuit } from '../index.ts';

const fence = (...lines: string[]) => lines.join('\n');

describe('the scene that fence-check reads (52 docs/148)', () => {
  test('two-terminal parts give a body and a lead; wires bend at their corner', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  V1: dc 1,3 1,1 5V',
      '  R1: resistor 1,1 3,1 1k',
      'wires:',
      '  - 3,1 -| 1,3',
    ));
    expect(scene?.approximate).toBe(true);
    expect(scene?.parts.map((part) => part.id)).toEqual(['V1', 'R1']);
    expect(scene?.wires.filter((wire) => wire.lead === true).map((wire) => wire.id)).toEqual(['V1', 'R1']);
    const bent = scene?.wires.find((wire) => wire.id === 'wire(3,1-1,3)');
    expect(bent?.points).toHaveLength(3);
  });

  test('wires to pins of multi-terminal parts are followed to the pin', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  Q1: npn 3,3',
      '  R1: resistor 1,1 3,1 1k',
      'wires:',
      '  - 3,1 -- Q1.C',
    ));
    expect(scene?.skipped).toBe(0);
    expect(scene?.wires.some((wire) => wire.id === 'wire(3,1-Q1.collector)')).toBe(true);
  });

  test('a short has a lead but no body', () => {
    const [scene] = scenesOfCircuit(fence('parts:', '  S1: short 1,1 3,1'));
    expect(scene?.parts).toEqual([]);
    expect(scene?.wires).toHaveLength(1);
  });

  test('no parts, no scene', () => {
    expect(scenesOfCircuit('title: 空\n')).toEqual([]);
  });
});

describe('pin positions come from the drawer (52 docs/148)', () => {
  const source = fence(
    'parts:',
    '  Q1: npn 3,3',
    '  R1: resistor 1,1 3,1 1k',
    'wires:',
    '  - 3,1 -- Q1.C',
  );

  test('pin wires are checked and the part gets a body, with no probe', () => {
    const [scene] = scenesOfCircuit(source);
    expect(scene?.skipped).toBe(0);
    const pin = scene?.wires.find((wire) => wire.id === 'wire(3,1-Q1.collector)')?.points;
    expect(pin).toHaveLength(2);
    expect(pin?.[0]?.y).toBeCloseTo(0, 1);
    const body = scene?.parts.find((part) => part.id === 'Q1');
    expect(body?.rect?.width).toBeGreaterThan(0);
    expect(body?.rect?.height).toBeGreaterThan(0);
    expect(body?.pins).toHaveLength(1);
    expect(body?.pins?.[0]).toEqual(pin?.[1]);
  });

  test('a bent wire to a pin has a corner', () => {
    const bent = fence('parts:', '  Q1: npn 3,3', '  R1: resistor 1,1 2,1 1k', 'wires:', '  - 2,1 -| Q1.C');
    const [scene] = scenesOfCircuit(bent);
    expect(scene?.wires.find((wire) => wire.id === 'wire(2,1-Q1.collector)')?.points).toHaveLength(3);
  });
});
