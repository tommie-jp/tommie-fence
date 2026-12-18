import { describe, expect, test } from 'vitest';
import { invisibleCharName, invisibleNotes } from './invisible.ts';

describe('invisibleCharName', () => {
  test('names the characters a reader cannot see', () => {
    expect(invisibleCharName('\u00a0')).toBe('改行しない空白');
    expect(invisibleCharName('\u00ad')).toBe('ソフトハイフン');
    expect(invisibleCharName('\u200b')).toBe('ゼロ幅の空白');
    expect(invisibleCharName('\ufeff')).toBe('BOM');
    expect(invisibleCharName('\t')).toBe('タブ');
    expect(invisibleCharName('\u3000')).toBe('全角の空白');
  });

  test('names the rest by code point', () => {
    expect(invisibleCharName('\u202e')).toBe('見えない字 U+202E');
    expect(invisibleCharName('\u0007')).toBe('見えない字 U+0007');
    expect(invisibleCharName('\u2009')).toBe('見えない字 U+2009');
  });

  test('says nothing for a character that can be seen', () => {
    for (const char of ['a', 'あ', '한', '😀', 'Ł', '𠮷', '\u0301']) expect(invisibleCharName(char), char).toBeNull();
  });
});

describe('invisibleNotes', () => {
  const notes = (source: string) => invisibleNotes(source);

  test('reports a soft hyphen and a no-break space with the line they are on', () => {
    expect(notes('title: "a\u00a0b"\nparts:\n  R1: resistor a\u00adb\n')).toEqual([
      { line: 1, message: '見えない字があります: (改行しない空白) (図には出ないか、空白に見えます。要らなければ消します)' },
      { line: 3, message: '見えない字があります: (ソフトハイフン) (図には出ないか、空白に見えます。要らなければ消します)' },
    ]);
  });

  test('lists each character of a line once, in the order it appears', () => {
    expect(notes('title: a\u200bb\u00a0c\u200bd')[0]?.message).toContain('(ゼロ幅の空白)(改行しない空白)');
  });

  test('says nothing about the spaces a writer types on purpose', () => {
    // 半角の空白・タブ・改行と、全角の空白 (IME でふつうに打つ。見た目も空白)。
    expect(notes('title: 電源　基板\n\tparts: a b\r\n')).toEqual([]);
  });

  test('says nothing about the joiners inside an emoji or a script that needs them', () => {
    // 絵文字のつなぎ (ZWJ) と、ペルシャ語などの非接合子 (ZWNJ) は、字の形を決める働きがある。
    expect(notes('title: 👨\u200d👩\u200d👧 می\u200cخواهم')).toEqual([]);
  });

  test('says nothing about a figure with no such character', () => {
    expect(notes('title: Łódź é 한 😀 𪜈\nparts:\n  R1: resistor 10k\n')).toEqual([]);
  });

  test('reports the characters that reorder a line', () => {
    expect(notes('title: a\u202eb')[0]?.message).toContain('(見えない字 U+202E)');
  });
});
