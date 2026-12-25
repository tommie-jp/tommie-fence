import { describe, expect, test } from 'vitest';
import { circuitAt } from './pick.ts';

const ONE = '# 題\n\n```circuit\nparts:\n  R1: resistor 1,1 3,1 1k\n```\n';
const TWO = `${ONE}\n文\n\n${ONE.replace('R1', 'R2')}`;

describe('circuitAt', () => {
  test('カーソルのある回路図を選び、CLI と同じ番号の付いた名前にする', () => {
    const line = TWO.split('\n').findIndex((row) => row.includes('R2'));
    expect(circuitAt(TWO, line, 'amp')).toMatchObject({ stem: 'amp-2', source: expect.stringContaining('R2') });
  });

  test('開き記号と閉じ記号の行も中と数える', () => {
    expect(circuitAt(TWO, 2, 'amp')?.source).toContain('R1');
    expect(circuitAt(TWO, 5, 'amp')?.source).toContain('R1');
    expect(circuitAt(TWO, 6, 'amp')).toBeNull();
  });

  test('空のフェンスのすぐ後ろのフェンスを取り違えない', () => {
    expect(circuitAt('```circuit\n```\n```circuit\nparts:\n```\n', 2, 'd')?.stem).toBe('d-2');
  });

  test('外にあるときは、1 枚だけならそれ、2 枚あれば決めない', () => {
    expect(circuitAt(ONE, 0, 'amp')).toMatchObject({ stem: 'amp', line: 3 });
    expect(circuitAt(TWO, 0, 'amp')).toBeNull();
    expect(circuitAt('文だけ', 0, 'amp')).toBeNull();
  });
});
