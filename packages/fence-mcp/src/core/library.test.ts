import { describe, expect, test } from 'vitest';
import { sectionsOf, titleOf } from './library.ts';

const DOC = [
  '# 題',
  '前置き',
  '## 番地',
  '穴の書き方',
  '```perf',
  '# これは YAML の注で、見出しではない',
  'board:',
  '```',
  '### 細かい話',
  '細目',
  '## 配線',
  '線の書き方',
].join('\n');

describe('sectionsOf', () => {
  test('見出しごとに、同じ深さか浅い次の見出しの手前までを節にする', () => {
    const sections = sectionsOf(DOC);

    expect(sections.map(({ level, title }) => `${level} ${title}`)).toEqual(['1 題', '2 番地', '3 細かい話', '2 配線']);
    expect(sections[1]?.text).toContain('### 細かい話');
    expect(sections[1]?.text).not.toContain('## 配線');
    expect(sections[2]?.text).toBe('### 細かい話\n細目');
  });

  test('フェンスの中の # は見出しに数えない', () => {
    expect(sectionsOf(DOC).some(({ title }) => title.includes('YAML'))).toBe(false);
  });

  test('titleOf は 1 つ目の見出し', () => {
    expect(titleOf(DOC)).toBe('題');
    expect(titleOf('見出しの無い文書')).toBe('');
  });
});
