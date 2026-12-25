import { describe, expect, it } from 'vitest';
import type { LibraryDoc } from './library.ts';
import { findDoc, findSection, mentionsOf } from './sectionSearch.ts';

const doc = (id: string, ...lines: string[]): LibraryDoc => ({ id, title: id, text: lines.join('\n') });
const SYNTAX = doc('syntax',
  '# circuit フェンスの書き方', '', '## 部品 (`parts:`)', '前置き。', '### 2 端子部品 — `ID: 種類 番地 番地`', '| `switch` | スイッチ |', '| `slide-switch` | スライドスイッチ |',
  '## 配線 (`wires:`)', '線を引く。', '## V/div と基準 (`range:` `position:`)', '尺度。', '## 図に残る題の問題', '別の話。', '## 題 (`title:`)', '題を書く。');
const DRAWING = doc('drawing', '# 描く', '### 点検表 (画像を見て)', '- [ ] 値は E24 か');
const DOCS = [SYNTAX, DRAWING];
const title = (wanted: string): string | undefined => findSection(DOCS, wanted)?.section.title;

describe('節を見出しで開く', () => {
  it.each(['配線 (`wires:`)', '## 配線 (`wires:`)', '配線 (wires)', '配線（ｗｉｒｅｓ）', '配線', 'wires', 'wires:', 'wiring'])('「%s」で配線の節を開く', (wanted) => {
    expect(title(wanted)).toBe('配線 (`wires:`)');
  });
  it('空白と英語の違いを受ける', () => {
    expect(title('2端子部品')).toMatch(/^2 端子部品/);
    expect(title('2 terminal parts')).toMatch(/^2 端子部品/);
    expect(title('checklist')).toMatch(/^点検表/);
  });
  it('見出しの中のキーの名前で開く', () => {
    expect(title('position')).toMatch(/^V\/div/);
  });
  it('字を含むだけの見出しより、同じ見出しを先に取る', () => {
    expect(title('caption')).toBe('題 (`title:`)');
  });
  it('無い節は開かない', () => {
    expect(findSection(DOCS, 'autorouter')).toBeNull();
    expect(findSection(DOCS, '`#')).toBeNull();
  });
  it('isSame なら、言い換えでは当てない', () => {
    expect(findSection(DOCS, 'wiring', true)).toBeNull();
  });
});

describe('本文に出てくる所', () => {
  it('書いた言葉そのものの行を、それに入る物の行より先に、いちばん内側の節の名前で返す', () => {
    const [first] = mentionsOf(DOCS, 'switch');
    expect(first?.section.title).toMatch(/^2 端子部品/);
    expect(first?.lines[0]).toContain('`switch`');
  });
  it('出てこなければ空', () => {
    expect(mentionsOf(DOCS, 'gerber export')).toEqual([]);
    expect(mentionsOf(DOCS, '`')).toEqual([]);
  });
});

describe('文書を名前で開く', () => {
  it.each(['syntax', 'SYNTAX', 'syntax.md', 'docs/01-syntax.md', 'reference', '文法'])('「%s」で syntax を開く', (wanted) => {
    expect(findDoc(DOCS, wanted)?.id).toBe('syntax');
  });
  it('無い文書は無い', () => {
    expect(findDoc(DOCS, 'zzz')).toBeUndefined();
  });
});
