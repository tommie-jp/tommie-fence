import { describe, expect, test } from 'vitest';
import { repeatedPinName, writtenPinsProblem } from './writtenPins.ts';

const plain = (text: string): string => text;

describe('repeatedPinName', () => {
  test('finds a name written twice', () => {
    expect(repeatedPinName(['A', 'B', 'A'], 'dip4')).toBe('A');
    expect(repeatedPinName(['A', 'B'], 'dip4')).toBeNull();
  });

  test('lets the spare NC repeat on a two row IC only', () => {
    expect(repeatedPinName(['NC', 'NC'], 'dip8/sop')).toBeNull();
    expect(repeatedPinName(['NC', 'NC'], 'sip4')).toBe('NC');
  });
});

describe('writtenPinsProblem', () => {
  test('wants one name for each pin', () => {
    expect(writtenPinsProblem(['A'], 2, plain)).toContain('2 本ぶん');
    expect(writtenPinsProblem(['A', 'B'], 2, plain)).toBeNull();
  });

  test('takes the own number of a pin, not the number of another', () => {
    expect(writtenPinsProblem(['A', '2'], 2, plain)).toBeNull();
    expect(writtenPinsProblem(['2', 'B'], 2, plain)).toContain('ピン 1');
  });
});
