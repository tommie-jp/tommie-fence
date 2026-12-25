import { describe, expect, test } from 'vitest';
import { isWritable, valueOf } from './readValue.ts';

describe('KiCad の値の字', () => {
  test.each([
    ['750 pf', 'C', '750p'], ['4.7K', 'R', '4.7k'], ['1Meg', 'R', '1M'], ['6k8', 'R', '6.8k'], ['10µF', 'C', '10u'],
    ['+5V', '', '5'], ['100f', 'C', '100'], ['BC547', '', 'BC547'], ['1k ic=0', 'R', '1k'],
  ])('%s (%s) → %s', (text, kind, wanted) => expect(valueOf(text, kind)).toBe(wanted));

  test.each(['', ' ', '~'])('空の値 %j は null', (text) => expect(valueOf(text)).toBeNull());

  test.each([['4.7k', true], ['LM358', true], ['100k 1%', false], ['10k,5%', false], ['#1', false], ['a:', false], ['a=b', false]])(
    '%s を 1 語で書けるか: %s', (text, wanted) => expect(isWritable(text)).toBe(wanted));
});
