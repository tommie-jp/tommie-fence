import { describe, expect, test } from 'vitest';
import { describeUnknownType } from '../placement/footprints.ts';
import { parseCompactPart, parseWireSpec } from './compact.ts';

const partMessage = (text: string): string => {
  const read = parseCompactPart('R1', text, 3);
  return read.ok ? '' : read.error.message;
};

describe('回路図の書き方をブレッドボードに書いたとき', () => {
  test('npn には transistor と書くことを言う', () => {
    expect(describeUnknownType('npn')).toContain('transistor');
  });

  test('穴の所の x,y には、穴の番地で書くことを言う', () => {
    expect(partMessage('resistor 5,1 10,1 10k')).toContain('回路図の番地');
    expect(partMessage('dip8 @ 5,3 NE555')).toContain('回路図の番地');
    expect(partMessage('resistor a5 a10 10k')).toBe('');
  });

  test('折れ線の配線には、-- だけを書くことを言う', () => {
    const read = parseWireSpec('U1.3 -| a20', 4);
    expect(read.ok ? '' : read.error.message).toContain('-- だけ');
  });
});
