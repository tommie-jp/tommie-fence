import { describe, expect, test } from 'vitest';
import { describeChars, escapeTex, escapeTexListing, hasUnicode, isAscii, isDrawable, isNoteDrawable, needsTextFont, unusableChars } from './escape.ts';

describe('isDrawable', () => {
  test('accepts the values a schematic is written with', () => {
    expect(isDrawable('10k', 'fence')).toBe(true);
    expect(isDrawable('100n', 'fence')).toBe(true);
    expect(isDrawable('4.7k', 'fence')).toBe(true);
    expect(isDrawable('+5V', 'fence')).toBe(true);
    expect(isDrawable('1/2W', 'fence')).toBe(true);
  });

  test('accepts an empty text', () => {
    expect(isDrawable('', 'fence')).toBe(true);
  });

  test('rejects a character that would let the writer build their own TeX', () => {
    expect(isDrawable('\\draw', 'fence')).toBe(false);
    expect(isDrawable('${x}', 'fence')).toBe(false);
    expect(isDrawable('a^2', 'fence')).toBe(false);
    expect(isDrawable('a&b', 'fence')).toBe(false);
    expect(isDrawable('#1', 'fence')).toBe(false);
    expect(isDrawable('~', 'fence')).toBe(false);
  });

  test('rejects the two characters circuitikz reads as option separators', () => {
    // to[..., l=..., a=...] の中では区切りとして読まれ、波括弧でも守れない。
    expect(isDrawable('1,5k', 'fence')).toBe(false);
    expect(isDrawable('a=b', 'fence')).toBe(false);
  });

  test('rejects text the fence TeX has no font for', () => {
    expect(isDrawable('入力', 'fence')).toBe(false);
    expect(isDrawable('10µF', 'fence')).toBe(false);
  });

  test('accepts japanese and the unit signs when the target is latex', () => {
    // 書き出した .tex はフォントを積める。フェンスで通らない字はここで通す。
    expect(isDrawable('入力', 'latex')).toBe(true);
    expect(isDrawable('電池 9V', 'latex')).toBe(true);
    expect(isDrawable('ひらがなとカタカナ', 'latex')).toBe(true);
    expect(isDrawable('10µF', 'latex')).toBe(true);
    expect(isDrawable('10kΩ', 'latex')).toBe(true);
  });

  test('takes either spelling of the two unit signs that have a look-alike', () => {
    // データシートから貼った値がどちらで来るかは選べない。
    expect(isDrawable('µF', 'latex')).toBe(true); // micro sign
    expect(isDrawable('μF', 'latex')).toBe(true); // greek small mu
    expect(isDrawable('Ω', 'latex')).toBe(true); // greek capital omega
    expect(isDrawable('Ω', 'latex')).toBe(true); // ohm sign
  });

  test('keeps the gate closed on TeX syntax even when the target is latex', () => {
    // 通す字を広げるのは字の話。任意の TeX を書かせないという約束は動かさない。
    expect(isDrawable('\\draw', 'latex')).toBe(false);
    expect(isDrawable('${x}', 'latex')).toBe(false);
    expect(isDrawable('a#b', 'latex')).toBe(false);
    expect(isDrawable('a~b', 'latex')).toBe(false);
    expect(isDrawable('1,5k', 'latex')).toBe(false);
    expect(isDrawable('a=b', 'latex')).toBe(false);
    // 見た目が近くても、通していない字は通さない。
    expect(isDrawable('한글', 'latex')).toBe(false);
    expect(isDrawable('emoji 🙂', 'latex')).toBe(false);
  });
});

describe('isAscii', () => {
  test('tells apart the text a font is missing for', () => {
    expect(isAscii('10k')).toBe(true);
    expect(isAscii('入力')).toBe(false);
    expect(isAscii('10µF')).toBe(false);
  });
});

describe('hasUnicode', () => {
  test('finds the text that needs a font the standard TeX fonts do not have', () => {
    expect(hasUnicode('電池 9V')).toBe(true);
    expect(hasUnicode('10µF')).toBe(true);
    expect(hasUnicode('10k')).toBe(false);
    expect(hasUnicode('')).toBe(false);
  });
});

describe('escapeTex', () => {
  test('leaves an ordinary value alone', () => {
    expect(escapeTex('10k')).toBe('10k');
  });

  test('escapes the characters TeX would read as its own', () => {
    expect(escapeTex('a_b')).toBe('a\\_b');
    expect(escapeTex('50%')).toBe('50\\%');
  });
});

describe('escapeTexListing', () => {
  test('spells out the characters TeX reads as its own notation', () => {
    expect(escapeTexListing('a_b%c&d#e')).toBe('a\\_b\\%c\\&d\\#e');
  });

  // 字下げは書き出しの意味そのもの。TeX は続いた空白を 1 つに詰めてしまう。
  test('keeps the indent TeX would otherwise squeeze out', () => {
    expect(escapeTexListing('  R1: resistor')).toBe('\\ \\ R1:\\ resistor');
  });

  test('leaves the characters a listing needs alone', () => {
    expect(escapeTexListing('- 3,1 -| 4,1 "x" [1]')).toContain('-|');
  });

  // ラベルの数式 (`l=$\dot{E}$`) を書いたフェンスも、そのまま図に書き出したい。
  // 通すのではなく**綴り直す**ので、TeX の記法として読まれることはない (約束 3)。
  test('spells out the math a label carries', () => {
    expect(escapeTexListing('l=$\\dot{E}$')).toBe('l=\\$\\textbackslash{}dot\\{E\\}\\$');
  });

  test('spells out the hat too', () => {
    expect(escapeTexListing('a^b')).toBe('a\\textasciicircum{}b');
  });
});

describe('a comma', () => {
  test('is allowed in a note and a title, not in a value', () => {
    expect(isNoteDrawable('R1, R2')).toBe(true);
    expect(isDrawable('1,5k', 'fence')).toBe(false);
    expect(isDrawable('1,5k', 'latex')).toBe(false);
  });
});

describe('unusableChars / describeChars', () => {
  test('lists each character that is turned down once, in the order it appears', () => {
    expect(unusableChars('a = $x$ =', 'note')).toEqual(['=', '$']);
    expect(unusableChars('10k', 'fence')).toEqual([]);
  });

  test('judges a value by its own kind (a comma is turned down, Japanese only for latex)', () => {
    expect(unusableChars('1,5k', 'fence')).toEqual([',']);
    expect(unusableChars('あ', 'fence')).toEqual(['あ']);
    expect(unusableChars('あ', 'latex')).toEqual([]);
  });

  test('writes the characters in quotes and names the ones you cannot see', () => {
    expect(describeChars(['=', '$'])).toBe('「=」「$」');
    expect(describeChars(['\t', '\u3000'])).toBe('(タブ)(全角の空白)');
  });

  test('stops after a few characters and says how many were left out', () => {
    const many = [...'=$\\^{}#&~'];

    expect(describeChars(many)).toMatch(/ほか 1 字$/);
  });
});

describe('全角の括弧と記号', () => {
  test('accepts the full-width brackets and signs a Japanese caption is written with', () => {
    // 日本語の図でも書きたくなる字 (52 の docs/179)。今までは `電源（9V）` も通らなかった。
    for (const text of ['電源（9V）', '「出力」', '『入力』', '【注】', '〈A〉', '《B》', '〔C〕', '１０ｋΩ', '５〜１２V', '待つ…', '！？：；，．']) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(isNoteDrawable(text), text).toBe(true);
    }
  });

  test('still turns down the full-width space, which a reader cannot see', () => {
    expect(isDrawable('電源　9V', 'latex')).toBe(false);
    expect(isNoteDrawable('電源　9V')).toBe(false);
  });

  test('still turns down Hangul, which the fonts are not sure to have', () => {
    expect(isDrawable('한글', 'latex')).toBe(false);
  });

  test('keeps the full-width signs out of the ascii the fence TeX may hold', () => {
    // 全角の字も TeX には渡さない (目印で描いた図に差し込む)。
    expect(hasUnicode('（')).toBe(true);
    expect(isDrawable('（', 'fence')).toBe(false);
  });
});

describe('日本語の文書でよく使う字 (Claude Desktop での試験から)', () => {
  test('accepts the circled numbers, unit ligatures and signs a Japanese document uses', () => {
    for (const text of [
      '①②⑳', '㈱', '10㎑', '5㎷', '1㏀', '25℃', 'Ⅰ型', '±5%', '2×3', '≦5V', '≈1k', '∞', '√2',
      '→出力', '■', '○', '●', '◎', '★', '※注', 'αβγ', 'Δt', 'λ/4', 'ﾃｽﾄ', '￥100', '“引用”', '— 区切り', '〒', '〇',
      'm²', '10³', 'A<B', 'A>B', 'R&D', '"引用"',
    ]) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(isNoteDrawable(text), text).toBe(true);
    }
  });

  test('still turns down Hangul, emoji and the full-width space', () => {
    for (const text of ['한글', '😀', '　']) expect(isDrawable(text, 'latex'), text).toBe(false);
  });

  test('still turns down the characters TeX reads as its own notation', () => {
    for (const text of ['\\draw', '$x$', '{a}', 'a#b', 'a^b', 'a~b']) expect(isDrawable(text, 'latex'), text).toBe(false);
  });

  test('sends the ascii signs the standard TeX font draws wrong along the font route', () => {
    // `<` `>` は TeX の標準のフォント (OT1) で ¡ ¿ に化け、`&` は TeX の記法の字。
    for (const text of ['A<B', 'A>B', 'R&D', '"A"']) expect(needsTextFont(text), text).toBe(true);
    expect(needsTextFont('10k')).toBe(false);
    expect(needsTextFont('電池')).toBe(true);
  });

  test('spells out the ampersand for the tex it is written into', () => {
    expect(escapeTex('R&D')).toBe('R\\&D');
  });
});
