import { describe, expect, test } from 'vitest';
import { isWritable, valueOf } from './readValue.ts';

describe('KiCad の値の字', () => {
  test.each([
    ['750 pf', 'C', '750p'], ['4.7K', 'R', '4.7k'], ['1Meg', 'R', '1M'], ['6k8', 'R', '6.8k'], ['10µF', 'C', '10u'],
    ['+5V', '', '5'], ['100f', 'C', '100'], ['BC547', '', 'BC547'], ['1k ic=0', 'R', '1k'],
    ['27e-12', 'C', '27p'], ['1e-07', 'C', '100n'], ['5.1R', 'R', '5.1'], ['0r', 'R', '0'], ['4.7K 1%', 'R', '4.7k 1%'], ['0.1 uF  50V', 'C', '0.1u 50V'], ['SOT 23', '', 'SOT 23'],
  ])('%s (%s) → %s', (text, kind, wanted) => expect(valueOf(text, kind)).toBe(wanted));

  test.each(['', ' ', '~'])('空の値 %j は null', (text) => expect(valueOf(text)).toBeNull());

  test.each([['4.7k', true], ['LM358', true], ['100k 1%', true], ['a: b', false], ['a #b', false], ['10k,5%', false], ['#1', false], ['a:', false], ['a=b', false]])(
    '%s を書けるか: %s', (text, wanted) => expect(isWritable(text)).toBe(wanted));
});
