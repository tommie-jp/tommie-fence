import { describe, expect, test } from 'vitest';
import { swallowedNotes } from './swallowed.ts';

const lines = (source: string): number[] => swallowedNotes(source).map((note) => note.line);

describe('swallowedNotes', () => {
  test('names the word that a title lost, and how to keep it', () => {
    expect(swallowedNotes('parts:\ntitle: LED #1 を光らせる')).toEqual([{
      line: 2,
      message: '#1 から後ろは YAML のコメントになり、読んでいません (字として書くなら値ごと "…" で囲みます。コメントなら # の後ろに空白を入れます)',
    }]);
  });

  test.each([
    ['a part value', '  R3: resistor 1,3 3,3 #5'],
    ['a wire color', '  - a1 -- b2 #ff8800'],
    ['a note', '  - text 1,2: 測定点 #2'],
    ['quotes in the middle of a value, which do not protect it', '  R1: resistor 1,1 3,1 l="入力 #1"'],
    ['a value that ends with a minus pin', '  - 3,3 -- U1.- #赤'],
    ['a tab before the #', 'title: LED\t#1'],
    ['a value inside a flow collection that goes on to the next line', 'wires: [ a1 -- b2 #赤\n  ]'],
  ])('reports %s', (_name, line) => {
    expect(lines(line)).toEqual([1]);
  });

  test.each([
    ['a comment with a space', 'title: LED # 1 個目'],
    ['a decorated comment', 'title: LED #---'],
    ['a line that is all comment', '  #- b3 -- c3\n#R1: resistor 1,1 3,1'],
    ['a key with no value', 'parts: #部品'],
    ['an empty list item', '  - #333'],
    ['a # inside quotes', 'title: "LED #1"\nx: \'a #2\''],
    ['a comment after a closed quote', 'title: "LED" #1'],
    ['a comment after a flow collection', 'unused: [U1.5] #5'],
    ['a flow collection that has just opened, or whose value has ended', 'wires: [ #1\n  a1 -- b2, #2\n  "c1 -- d2" #3\n  ] #4'],
    ['a # with no space before it', 'title: R&D#1'],
    ['a # after a full-width space, which YAML keeps', 'title: 電源　#1'],
    ['a quoted value that goes on to the next line', 'title: "LED\n  no #1"'],
    ['a block scalar', 'title: |\n  LED #1\n\n  LED #2'],
  ])('says nothing about %s', (_name, source) => {
    expect(lines(source)).toEqual([]);
  });

  test('goes on reading after a block scalar ends', () => {
    expect(lines('title: |\n  LED #1\nx: a #2')).toEqual([3]);
  });

  test('cuts a long word short', () => {
    expect(swallowedNotes(`title: a #${'あ'.repeat(500)}`)[0]?.message).toContain(`#${'あ'.repeat(19)}… から`);
  });

  test('stays fast on a long run of spaces', () => {
    const started = Date.now();
    expect(lines(`title: a${' '.repeat(200_000)}#1`)).toEqual([1]);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
