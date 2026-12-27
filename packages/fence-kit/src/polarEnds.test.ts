import { expect, test } from 'vitest';
import { twoLeadEnd, twoLeadEndNames } from './polarEnds.ts';

test('1 が先に書いた側、2 が後の側', () => {
  expect([twoLeadEnd('resistor', '1'), twoLeadEnd('resistor', '2')]).toEqual([0, 1]);
});

test('極性のある部品は、極性の名前でも指せる', () => {
  expect([twoLeadEnd('led', 'A'), twoLeadEnd('led/3mm', 'K')]).toEqual([0, 1]);
  expect([twoLeadEnd('battery', '+'), twoLeadEnd('capacitor/electrolytic', '-')]).toEqual([0, 1]);
});

test('極性の無い部品では、極性の名前を通さない', () => {
  expect(twoLeadEnd('resistor', 'A')).toBeNull();
  expect(twoLeadEnd('capacitor/ceramic', '+')).toBeNull();
  expect(twoLeadEnd('resistor', '3')).toBeNull();
});

test('書ける名前を並べる', () => {
  expect(twoLeadEndNames('resistor')).toBe('1 / 2');
  expect(twoLeadEndNames('led')).toBe('1 / 2 / A / K / + / -');
});
