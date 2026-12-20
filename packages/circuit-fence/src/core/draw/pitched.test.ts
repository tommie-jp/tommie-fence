import { describe, expect, it } from 'vitest';
import type { CapturedMultipole } from './multipoles.generated.ts';
import { scaleToStep } from './pitched.ts';

const BOX: CapturedMultipole = {
  paths: [{ width: 1, fill: 'none', d: [['M', -10, -20], ['L', 10, 20], ['A', 3, 3, 0, 1, 0, 4, -20], ['Z']] }],
  anchors: { 'pin 1': [-12, 10] },
  box: { left: -12.4, right: 10.4, top: -20.4, bottom: 20.4 },
};

describe('scaleToStep', () => {
  it('returns the same shape when the step does not change', () => {
    expect(scaleToStep(BOX, 1)).toBe(BOX);
  });

  it('stretches only the vertical coordinates of points and anchors', () => {
    const scaled = scaleToStep(BOX, 1.5);
    expect(scaled.paths[0]?.d.slice(0, 2)).toEqual([['M', -10, -30], ['L', 10, 30]]);
    expect(scaled.anchors['pin 1']).toEqual([-12, 15]);
  });

  it('keeps arc radii and moves only the arc end point', () => {
    expect(scaleToStep(BOX, 0.5).paths[0]?.d[2]).toEqual(['A', 3, 3, 0, 1, 0, 4, -10]);
  });

  it('stretches the box from the middle of the line, keeping the half line width outside', () => {
    expect(scaleToStep(BOX, 0.5).box).toEqual({ left: -12.4, right: 10.4, top: -10.4, bottom: 10.4 });
  });
});
