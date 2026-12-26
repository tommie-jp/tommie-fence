import { describe, expect, test } from 'vitest';
import { boardPartNames } from 'fence-kit';
import { compileCircuit } from '../index.ts';
import { DEFAULT_PITCH } from '../model/address.ts';
import { lookupPartType } from '../parts.ts';
import { dipchipShape } from './dip.ts';
import { MULTIPOLES } from './multipoles.generated.ts';
import type { CapturedMultipole } from './multipoles.generated.ts';

/** 表に無いボードを組む式が、TeX から取り出した表と同じ形になること (差は丸めの 0.01 pt まで)。 */

const flat = (value: unknown): readonly (string | number)[] =>
  (Array.isArray(value) ? value.flatMap(flat) : [value as string | number]);

const expectClose = (made: readonly (string | number)[], captured: readonly (string | number)[]): void => {
  expect(made).toHaveLength(captured.length);
  made.forEach((value, index) => {
    const want = captured[index];
    if (typeof value === 'number' && typeof want === 'number') expect(Math.abs(value - want)).toBeLessThan(0.01);
    else expect(value).toBe(want);
  });
};

const captured = boardPartNames().flatMap((name): readonly (readonly [string, CapturedMultipole])[] => {
  const found = MULTIPOLES.american[name];
  return found === undefined ? [] : [[name, found]];
});

describe('dipchipShape', () => {
  test('has captured boards to compare with', () => {
    expect(captured.map(([name]) => name)).toEqual(expect.arrayContaining(['pico', 'tang-nano-9k', 'tang-nano-20k']));
  });

  test.each(captured)('makes the same shape as the captured %s', (name, want) => {
    const type = lookupPartType(name)!;
    const made = dipchipShape(type, type.pinLabels?.length ?? 0, DEFAULT_PITCH);

    expectClose(made.paths.flatMap((path) => flat(path.d)), want.paths.flatMap((path) => flat(path.d)));
    for (const [anchor, point] of Object.entries(made.anchors)) {
      if (want.anchors[anchor] !== undefined) expectClose(point, want.anchors[anchor]);
    }
    expectClose(Object.values(made.box), [want.box.left, want.box.right, want.box.top, want.box.bottom]);
  });
});

describe('表に無いボード', () => {
  test.each([['arduino-nano', 'D13'], ['esp32-devkitc', 'IO2'], ['esp32-s3-devkitc-1', 'IO21']] as const)('draws %s and wires a leg by its name', (name, pin) => {
    const result = compileCircuit(['parts:', `  U1: ${name} 5,6`, '  R1: resistor 9,1 11,1 330', 'wires:', `  - U1.${pin} -| 9,1`, ''].join('\n'));

    expect(result.errors).toEqual([]);
    expect(result.svg).not.toBeNull();
    expect(result.netlist.find((net) => net.refs.includes('R1.1'))?.refs).toContain(`U1.${pin}`);
  });
});
