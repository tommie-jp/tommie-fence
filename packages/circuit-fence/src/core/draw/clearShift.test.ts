import { describe, expect, test } from 'vitest';
import { clearShift } from './clearShift.ts';

const box = (left: number, bottom: number, right: number, top: number) => ({ left, bottom, right, top });

describe('clearShift', () => {
  test('掛かっていなければ動かさない', () => {
    expect(clearShift(box(0, 0, 10, 5), [box(10, 0, 20, 5)], 1)).toEqual({ x: -0, y: 0 });
  });

  test('左と外側の近いほうへ、1 pt 空けて逃げる', () => {
    expect(clearShift(box(0, 0, 10, 5), [box(8, -20, 9, 20)], 1)).toEqual({ x: -3, y: 0 });
    expect(clearShift(box(0, 0, 10, 5), [box(-20, 3, 20, 4)], -1)).toEqual({ x: 0, y: -3 });
  });

  test('逃げた先にも物があれば、その先まで進む', () => {
    expect(clearShift(box(0, 0, 10, 5), [box(8, -20, 9, 20), box(4, -20, 5, 20)], 1)).toEqual({ x: -7, y: 0 });
  });
});
