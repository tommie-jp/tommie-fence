import { describe, expect, test } from 'vitest';
import { JIS_X_0213_ACCEPTED, JIS_X_0213_REJECTED, type CodeRange } from './charset.fixture.ts';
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

  test('keeps the fence TeX gate closed on TeX syntax, and the part line syntax out of values', () => {
    // フェンスの TeX にそのまま渡る字の組 (fence) は広げない。任意の TeX を書かせないという約束は動かさない。
    expect(isDrawable('\\draw', 'fence')).toBe(false);
    expect(isDrawable('${x}', 'fence')).toBe(false);
    expect(isDrawable('a#b', 'fence')).toBe(false);
    expect(isDrawable('a~b', 'fence')).toBe(false);
    expect(isDrawable('a&b', 'fence')).toBe(false);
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
    expect(unusableChars('a 한 😀 한', 'note')).toEqual(['한', '😀']);
    expect(unusableChars('a = $x$ =', 'latex')).toEqual(['=']);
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

  test('names every character a reader cannot see, so the quotes never look empty', () => {
    // 以前はソフトハイフンが「」の中にそのまま入り、空に見えた (デスクトップ版からの報告)。
    expect(describeChars(['\u00ad'])).toBe('(ソフトハイフン)');
    expect(describeChars(['\u00a0'])).toBe('(改行しない空白)');
    expect(describeChars(['\u200b'])).toBe('(ゼロ幅の空白)');
    expect(describeChars(['\ufeff'])).toBe('(BOM)');
    // 名前を持たせていない見えない字は、符号位置で言う。
    expect(describeChars(['\u202e'])).toBe('(見えない字 U+202E)');
    expect(describeChars(['\u0007'])).toBe('(見えない字 U+0007)');
    // 見える字は今までどおり。
    expect(describeChars(['한', '😀'])).toBe('「한」「😀」');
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

  test('still turns down Hangul, emoji, Latin the font lacks and kanji outside JIS', () => {
    for (const text of ['한글', '😀', 'Łódź', '𠀀']) expect(isDrawable(text, 'latex'), text).toBe(false);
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

describe('日本語の全文字 (cp932 = Windows の Shift_JIS)', () => {
  /** cp932 の 2 バイトの字の全部。外字 (私用領域) は字が決まっていないので除く。 */
  const cp932Chars = (): string[] => {
    const decoder = new TextDecoder('shift_jis', { fatal: true });
    const chars = new Set<string>();
    for (let high = 0x81; high <= 0xfc; high += 1) {
      // 0xA0〜0xDF は 1 バイトの字 (半角カナ)。2 バイトの頭にならない。半角カナは下の試験で見る。
      if (high >= 0xa0 && high <= 0xdf) continue;
      for (let low = 0x40; low <= 0xfc; low += 1) {
        try {
          const char = decoder.decode(Uint8Array.of(high, low));
          const code = char.codePointAt(0) ?? 0;
          if ([...char].length === 1 && code > 0x7f && !(code >= 0xe000 && code <= 0xf8ff)) chars.add(char);
        } catch {
          // 字の割り当てが無い符号。
        }
      }
    }
    return [...chars];
  };

  test('every cp932 character is accepted in values and notes', () => {
    const chars = cp932Chars();
    expect(chars.length).toBeGreaterThan(7000);
    expect(chars.filter((char) => !isDrawable(char, 'latex')).join('')).toBe('');
    expect(chars.filter((char) => !isNoteDrawable(char)).join('')).toBe('');
  });

  test('accepts the half-width katakana block and the full-width space', () => {
    for (let code = 0xff61; code <= 0xff9f; code += 1) {
      expect(isDrawable(String.fromCodePoint(code), 'latex')).toBe(true);
    }
    expect(isDrawable('電源　9V', 'latex')).toBe(true);
    expect(isNoteDrawable('電源　9V')).toBe(true);
  });

  test('spells the one character the export font lacks as a math sign', () => {
    // Noto Sans CJK JP に ≒ の字形が無い。書き出す .tex では数式の記号に綴り直す。
    expect(escapeTex('≒1k')).toBe('\\circuitnearly{}1k');
    expect(escapeTexListing('≒')).toBe('\\circuitnearly{}');
  });
});

describe('ASCII の記号 ! ? ; @ * \'', () => {
  test('are accepted and drawn with the text font', () => {
    for (const text of ['OK!', 'why?', 'a;b', 'a@b', 'a*b', "it's"]) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(isNoteDrawable(text), text).toBe(true);
      expect(needsTextFont(text), text).toBe(true);
    }
  });

  test('accepts the characters YAML and TeX read as syntax, because the text never reaches TeX unspelled', () => {
    for (const text of ['a#b', 'a[b', 'a]b', 'a{b', 'a}b', 'a\\b', 'a$b', 'a^b', 'a~b', 'a`b', 'a|b', 'a:b']) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(isNoteDrawable(text), text).toBe(true);
      expect(needsTextFont(text), text).toBe(true);
    }
  });

  test('accepts every printable ASCII character in notes', () => {
    for (let code = 0x20; code <= 0x7e; code += 1) {
      expect(isNoteDrawable(String.fromCodePoint(code)), String.fromCodePoint(code)).toBe(true);
    }
  });

  test('keeps , and = out of values, where the part line reads them as its own syntax', () => {
    // `,` は番地 (1,1) と、`=` は札 (l= i= v=) と取り違える。注釈と題では書ける。
    expect(isDrawable('a,b', 'latex')).toBe(false);
    expect(isDrawable('a=b', 'latex')).toBe(false);
    expect(isNoteDrawable('a,b = c')).toBe(true);
  });

  test('spells every TeX syntax character harmlessly for the exported .tex', () => {
    expect(escapeTex('a\\b')).toBe('a\\textbackslash{}b');
    expect(escapeTex('$5 #1 {x} a^b a~b')).toBe('\\$5 \\#1 \\{x\\} a\\textasciicircum{}b a\\textasciitilde{}b');
    // 命令を組み上げられない: 逆斜線は 1 つ残らず綴り直され、波括弧は字になる。
    expect(escapeTex('\\input{/etc/passwd}')).toBe('\\textbackslash{}input\\{/etc/passwd\\}');
  });

  test('does not blame an accepted sign when another character is the problem', () => {
    expect(unusableChars('A<B한', 'latex')).toEqual(['한']);
    expect(unusableChars('OK!한', 'note')).toEqual(['한']);
  });
});

describe('約束 3 の不変条件', () => {
  test('every character a value or note may hold, beyond the plain fence set, takes the text-font route', () => {
    // フェンスの TeX にそのまま渡してよいのは isDrawable(…, 'fence') の字だけ。それ以外の通す字は、
    // 1 つ残らず needsTextFont が真 (目印の道か \circuittext + escapeTex) でなければならない。
    // 例外は `,` と `=` の 2 つだけ。値では通さず (isDrawable が断る)、注釈と題でだけ通る。そこでは
    // `\\node[…] {字}` の波括弧の中に置かれるので、TeX は普通の字として読む (オプションの並びには入らない)。
    const NOTE_ONLY_PLAIN = new Set([',', '=']);
    for (const char of NOTE_ONLY_PLAIN) expect(isDrawable(char, 'latex'), char).toBe(false);

    const leaks: string[] = [];
    for (let code = 0; code <= 0x10ffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const char = String.fromCodePoint(code);
      const accepted = isDrawable(char, 'latex') || isNoteDrawable(char);
      if (accepted && !isDrawable(char, 'fence') && !needsTextFont(char) && !NOTE_ONLY_PLAIN.has(char)) leaks.push(char);
    }
    expect(leaks).toEqual([]);
  });

  test('accepts no control, line-breaking or invisible formatting character', () => {
    for (const code of [0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x7f, 0x85, 0xa0, 0x200b, 0x200e, 0x202e, 0x2028, 0x2029, 0x2066, 0xfeff]) {
      const char = String.fromCodePoint(code);
      expect(isDrawable(char, 'latex'), code.toString(16)).toBe(false);
      expect(isNoteDrawable(char), code.toString(16)).toBe(false);
    }
  });
});

describe('英語と日本語の字 (JIS X 0213 とラテン 1 補助。52 の docs/181)', () => {
  const charsOf = (ranges: readonly CodeRange[]): string[] =>
    ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)));

  test('accepts every JIS X 0213 character the export font has a glyph for', () => {
    const chars = charsOf(JIS_X_0213_ACCEPTED);
    expect(chars.length).toBeGreaterThan(1300);
    expect(chars.filter((char) => !isDrawable(char, 'latex')).join('')).toBe('');
    expect(chars.filter((char) => !isNoteDrawable(char)).join('')).toBe('');
  });

  test('turns down the JIS X 0213 characters the export font lacks, and the combining marks', () => {
    const chars = charsOf(JIS_X_0213_REJECTED);
    expect(chars.length).toBeGreaterThan(200);
    expect(chars.filter((char) => isDrawable(char, 'latex')).join('')).toBe('');
    expect(chars.filter((char) => isNoteDrawable(char)).join('')).toBe('');
  });

  test('accepts the Latin-1 supplement and the euro sign, but not its invisible characters', () => {
    for (let code = 0xa1; code <= 0xff; code += 1) {
      if (code === 0xad) continue;
      expect(isDrawable(String.fromCodePoint(code), 'latex'), code.toString(16)).toBe(true);
    }
    for (const text of ['Müller', 'café', 'N·m', '©2026', '£5', '€5', '½', 'Tōkyō']) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(needsTextFont(text), text).toBe(true);
    }
    expect(isDrawable('\u00a0', 'latex')).toBe(false);
    expect(isDrawable('\u00ad', 'latex')).toBe(false);
  });

  test('accepts the JIS X 0213 kanji outside the BMP, one character each', () => {
    for (const text of ['𠮷田', '𠮟る', '𩸽']) {
      expect(isDrawable(text, 'latex'), text).toBe(true);
      expect(isNoteDrawable(text), text).toBe(true);
    }
    expect(unusableChars('𠮷한', 'latex')).toEqual(['한']);
    expect(escapeTex('𠮷田')).toBe('𠮷田');
  });
});
