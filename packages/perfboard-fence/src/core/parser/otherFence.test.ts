import { describe, expect, test } from 'vitest';
import { parsePartLine } from './parts.ts';
import { parseWireLine } from './wires.ts';

const partMessage = (text: string): string => {
  const read = parsePartLine('Q1', text);
  return read.ok ? '' : read.error.message;
};

describe('回路図の書き方をユニバーサル基板に書いたとき', () => {
  test('npn には transistor と書くことを言う', () => {
    expect(partMessage('npn f5 f6 f7 2SC1815')).toContain('transistor');
  });

  test('穴の所の x,y には、穴の番地で書くことを言う', () => {
    expect(partMessage('resistor 5,1 10,1 10k')).toContain('回路図の番地');
  });

  test('知らない種類には、書ける種類を途中で切らずに言う', () => {
    const said = partMessage('foobar b3 b7');
    expect(said).toContain('potentiometer');
    expect(said).toContain('dipN');
    expect(said).not.toContain('など');
  });

  test('折れ線の配線には、-- だけを書くことを言う', () => {
    const read = parseWireLine('c3 -| h7');
    expect(read.ok ? '' : read.error.message).toContain('-- だけ');
  });
});
