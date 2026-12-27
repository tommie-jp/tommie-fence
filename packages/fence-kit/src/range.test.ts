import { expect, test } from 'vitest';
import { splitRange } from './range.ts';

test('範囲は .. で割り、- も古い綴りとして読む', () => {
  expect(splitRange('1M..300M')).toEqual(['1M', '300M']);
  expect(splitRange('1M-300M')).toEqual(['1M', '300M']);
  expect(splitRange('0..2.5kHz')).toEqual(['0', '2.5kHz']);
});

test('区切りが無い・多いときは 2 つにならない', () => {
  expect(splitRange('300M')).toHaveLength(1);
  expect(splitRange('1M..2M..3M')).toHaveLength(3);
});
