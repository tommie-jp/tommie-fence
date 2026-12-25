import { describe, expect, test } from 'vitest';
import { dropComment } from './comment.ts';

/** 置き換える前の書き方。結果はこれと同じでなければならない。 */
const byRegex = (text: string): string => text.replace(/\s+#.*$/, '');

describe('dropComment (行末の注釈を落とす)', () => {
  test.each([
    'R1: resistor a1 a5 330  # 電流を絞る',
    'title: 図 #1',
    'title: 図#1',
    '# 頭から注釈',
    '  # 字下げした注釈',
    'a #b #c',
    'a\t \u3000#全角の空白の後',
    'a #b\nc #d',
    'a #b\nc',
    'a\n #c',
    'a #b\u2028c',
    'a # b\r',
    '',
    '#',
    ' #',
    'a  ',
  ])('gives what the regular expression gave: %j', (text) => {
    expect(dropComment(text)).toBe(byRegex(text));
  });

  test('agrees with the regular expression on a few thousand made-up lines', () => {
    const letters = ['a', '#', ' ', '\t', '\n', '\u3000', 'あ', '\u2028', '"', '\r'];
    // 決まった種から作る (試験のたびに同じ並び)。
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let round = 0; round < 4000; round += 1) {
      const text = Array.from({ length: next() % 12 }, () => letters[next() % letters.length]).join('');
      expect(dropComment(text), JSON.stringify(text)).toBe(byRegex(text));
    }
  });

  test('stays fast on a long run of spaces that no # follows', () => {
    // 正規表現では、この 1 行に 15 秒かかった。
    const text = `#${' '.repeat(200_000)}x`;
    const started = Date.now();
    expect(dropComment(text)).toBe(text);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
