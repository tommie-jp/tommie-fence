import { expect, test } from 'vitest';
import { parsePartLine } from './parts.ts';

test('種類のすぐ後ろの @ は読み飛ばす (ブレッドボードの古い置き方)', () => {
  expect(parsePartLine('U1', 'dip8 @ e6 NE555')).toEqual(parsePartLine('U1', 'dip8 e6 NE555'));
});

test('ほかの所の @ は、穴として読まずに断る', () => {
  expect(parsePartLine('R1', 'resistor c3 @ 10k').ok).toBe(false);
});
