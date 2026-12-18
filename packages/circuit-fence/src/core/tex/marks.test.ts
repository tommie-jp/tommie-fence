import { describe, expect, test } from 'vitest';
import { buildCircuit } from '../model/circuit.ts';
import { parseFence } from '../parser/parseFence.ts';
import { NOTE_INK, NOTE_MARK_TEXT, textEm } from '../notes.ts';
import { lookupPartType, partTypeNames } from '../parts.ts';
import { generateTex } from './generate.ts';
import { advanceEm } from './figureText.ts';
import { markWidths, markedText } from './markedText.ts';
import { TEXT_PT } from './marks.ts';
import { deviceBox } from './shapes.ts';

/**
 * フェンスの TeX に出る字は全部目印 (52 の docs/179・182)。
 *
 * フェンスの TeX (WASM) には図の字を組ませない。TeX には字の幅ぶんの目印だけを描かせ、
 * 描き上がった SVG で目印を字に差し替える。差し替えは**目印の出てくる順**で当たるので、
 * TeX に書いた目印の並びと、差し込む字 (`notes`) の並びが揃っていることを見る。
 */

const generate = (...rows: string[]) => {
  const { doc } = parseFence(`${rows.join('\n')}\n`);
  if (doc === null) throw new Error('YAML を読めませんでした');
  return generateTex(buildCircuit(doc).circuit, { style: { ...doc.style, stamp: false } });
};

/** 差し込む字の目印の幅 (pt)。字送りの表から出す。 */
const widthOf = (text: string): number => Math.round(advanceEm(text) * TEXT_PT.normal * 1000) / 1000;

/** TeX に書いた目印の数 (値・ピンの名前・注釈・題のどれも同じ 1 文字)。 */
const markCount = (tex: string): number => tex.split(`{${NOTE_MARK_TEXT}}`).length - 1;

const textsOf = (notes: readonly { readonly text: string }[]): string[] => notes.map((note) => note.text);

describe('日本語の値', () => {
  test('keeps the Japanese out of the fence TeX and leaves a mark as wide as the text', () => {
    const { tex, notes } = generate('parts:', '  V1: vsource 1,1 3,1 電池');

    expect(tex).not.toContain('電池');
    expect(tex).not.toContain('circuittext');
    // ID (V1。添字は 0.8 倍) の目印が先、値 (電池) が後。幅は字送りの表から出した幅 (全角は 1 em)。
    expect(markWidths(tex ?? '')).toEqual([Math.round((widthOf('V') + 0.8 * widthOf('1')) * 100) / 100, widthOf('電池')]);
    expect(widthOf('電池')).toBe(20);
    expect(notes.at(-1)).toEqual(
      { text: '電池', markup: '電池', color: NOTE_INK, mono: false, bold: false, align: 'center', rotate: 0 },
    );
  });

  test('colours the mark itself, so the mark is found without a colour defined in the preamble', () => {
    const { tex } = generate('parts:', '  R1: resistor 1,1 3,1 抵抗');

    expect(tex).toContain('\\textcolor[HTML]{FE00FE}{X}');
  });

  test('marks an ascii value too, and fills in the value with its unit', () => {
    const { tex, notes } = generate('parts:', '  R1: resistor 1,1 3,1 10k l=Rload');

    expect(tex).not.toContain('Rload');
    expect(tex).not.toContain('10k');
    expect(markedText({ tex, notes })).toContain('l_=«Rload», a^=«10 kΩ»');
    expect(textsOf(notes)).toEqual(['Rload', '10 kΩ']);
  });

  test('marks the label, value, current and voltage in the order circuitikz draws them', () => {
    // `l_` → `a^` → `i` → `v` (drawTwoTerminal がオプションに積む順。実機で確かめた順)。
    const { tex, notes } = generate(
      'parts:',
      '  R1: resistor 1,1 3,1 抵抗 l=負荷 i=電流',
      '  R2: resistor 1,3 3,3 l=分圧 v=電圧',
    );

    expect(textsOf(notes)).toEqual(['負荷', '抵抗', '電流', '分圧', '電圧']);
    expect(markWidths(tex ?? '')).toEqual(textsOf(notes).map(widthOf));
  });

  test('marks the value of a light last, because it is a node drawn after the symbol', () => {
    // 光の矢のある記号は、値を `a^` でなく矢の先の外の別ノードに置く (`lightValueNode`)。
    const { tex, notes } = generate('parts:', '  D1: led 1,1 3,1 赤色 l=表示 i=電流');

    expect(textsOf(notes)).toEqual(['表示', '電流', '赤色']);
    expect(markWidths(tex ?? '')).toEqual(textsOf(notes).map(widthOf));
  });

  test('marks the label of a device before its pin names', () => {
    const { tex, notes } = generate(
      'parts:', '  DUT:', '    type: device', '    at: 2,5', '    label: 発振器', '    pins: [VCC, OUT, GND]',
    );

    // 機器の名前 (DUT) は ID の目印として先に来るが、ラベルがピンの名前より前なのは変わらない。
    expect(textsOf(notes)).toEqual(['発振器', 'DUT', 'VCC', 'OUT', 'GND']);
    expect(markCount(tex ?? '')).toBe(notes.length);
  });

  test('marks a label in math too, so TeX sets none of it', () => {
    const { tex, notes } = generate('parts:', '  R1: resistor 1,1 3,1 抵抗 l=$R_{L}$');

    expect(textsOf(notes)).toEqual(['RL', '抵抗']);
    expect(notes[0]?.markup).toContain('<tspan');
    expect(tex).not.toContain('R_{L}');
  });

  test('marks as many places as it fills, for every kind of part', () => {
    // 1 つでも食い違うと、それより後の字が全部ずれて入る。種類を総当たりで見る。
    for (const type of partTypeNames()) {
      const kind = lookupPartType(type)?.kind;
      const row = kind === 'two-terminal'
        ? `  X1: ${type} 2,2 4,2 日本 l=名前 i=電流`
        : kind === 'one-terminal' ? `  X1: ${type} 2,2` : `  X1: ${type} 4,4 日本`;
      const { tex, notes } = generate('title: 題', 'parts:', row, 'notes:', '  - text 1,8: 注釈');

      expect(markCount(tex ?? ''), type).toBe(notes.length);
      expect(notes.at(-1)?.text, type).toBe('題');
    }
  });
});

describe('機器の箱の幅', () => {
  test('keeps the width of a box labelled in ascii', () => {
    // 今ある図を 1 ドットも変えない (形の名前に幅が載るので、変われば名前も変わる)。
    expect(deviceBox(['VCC', 'OUT', 'GND'], 'HC-SR04')).toEqual({ pins: 3, halfWidth: 1.2, nameArea: 0.7 });
  });

  test('widens the box for a label in Japanese, which is about twice as wide per character', () => {
    const japanese = deviceBox(['VCC', 'OUT', 'GND'], 'クラップ発振器');
    const ascii = deviceBox(['VCC', 'OUT', 'GND'], 'ABCDEFG');

    // 全角 7 字は \scriptsize で 1 字 0.26 cm ほど。ピンの名前の列の右に収まる幅を取る。
    expect(japanese.halfWidth * 2 - japanese.nameArea).toBeGreaterThanOrEqual(7 * 0.26);
    expect(japanese.halfWidth).toBeGreaterThan(ascii.halfWidth);
  });
});

describe('トランジスタの型番の置き場', () => {
  test('moves a Japanese value of three characters off the stem, as it does a long part number', () => {
    // 全角 3 字は半角 6 字ぶんの幅。記号の下の真ん中に置くと、下へ出る線に掛かる。
    const { tex } = generate('parts:', '  Q1: npn 3,3 増幅器');

    expect(tex).toContain('anchor=north east] at (part-Q1.south -| part-Q1.emitter)');
  });
});

describe('TeX の標準のフォントで化ける ASCII の字', () => {
  test('keeps < > & " out of the fence TeX and fills them in on the SVG', () => {
    const { tex, notes } = generate('parts:', '  R1: resistor 1,1 3,1 A&B l=X<Y');

    expect(tex).not.toContain('A&B');
    expect(tex).not.toContain('X<Y');
    expect(textsOf(notes)).toEqual(['X<Y', 'A&B']);
  });

  test('sets them in the loaded font in the tex it writes out, with the ampersand spelled out', () => {
    const { doc } = parseFence('parts:\n  R1: resistor 1,1 3,1 A&B\n');
    const { tex } = generateTex(buildCircuit(doc).circuit, { style: { ...doc.style, stamp: false }, target: 'latex' });

    expect(tex).toContain('\\circuittext{A\\&B}');
    expect(tex).toContain('\\usepackage{fontspec}');
  });
});

describe('TeX の記法の字 (約束 3: 書き手の字から任意の TeX を作らせない)', () => {
  const BACKSLASH = String.fromCodePoint(92);
  const EVIL = `}${BACKSLASH}input{x}`;
  const rows = [
    `title: 題 ${EVIL}`,
    'parts:',
    `  R1: resistor 1,1 3,1 ${EVIL} l=${BACKSLASH}evil{y} i=$5#1`,
    '  R2: resistor 1,3 3,3 v=a^b~c',
    `  Q1: npn 5,2 ${EVIL}`,
    '  DUT:',
    '    type: device',
    '    at: 8,2',
    `    label: "${BACKSLASH}${BACKSLASH}input{z}"`,
    '    pins: [VCC, GND]',
    'notes:',
    `  - text 1,5: '${EVIL} $x$ #1 a^b a~b [k]'`,
  ];

  test('accepts them, and hands none of them to the fence TeX', () => {
    const { doc, errors: parseErrors } = parseFence(`${rows.join('\n')}\n`);
    const built = buildCircuit(doc!);
    const { tex, notes } = generateTex(built.circuit, { style: { ...doc!.style, stamp: false } });

    expect(parseErrors).toEqual([]);
    expect(built.errors).toEqual([]);
    // 書き手の字は 1 つも TeX に入らない (目印の X だけが入る)。
    for (const raw of ['input', 'evil', '$5', '#1', 'a^b', '~c', '$x$', '[k]']) expect(tex, raw).not.toContain(raw);
    // 字は SVG に差し込む側に、書かれたとおりにある。
    expect(textsOf(notes)).toEqual(expect.arrayContaining([EVIL, `${BACKSLASH}evil{y}`, '$5#1', 'a^b~c', `${BACKSLASH}input{z}`]));
  });

  test('spells every one of them out in the tex it writes out', () => {
    const { doc } = parseFence(`${rows.join('\n')}\n`);
    const { tex } = generateTex(buildCircuit(doc!).circuit, { style: { ...doc!.style, stamp: false }, target: 'latex' });

    // 命令として読まれる形が 1 つも残らない: 逆斜線は綴り直され、波括弧は字になる。
    expect(tex).not.toContain(`${BACKSLASH}input`);
    expect(tex).not.toContain(`${BACKSLASH}evil`);
    expect(tex).toContain(`${BACKSLASH}circuittext{${BACKSLASH}}${BACKSLASH}textbackslash{}input${BACKSLASH}{x${BACKSLASH}}}`);
    expect(tex).toContain(`${BACKSLASH}textbackslash{}evil${BACKSLASH}{y${BACKSLASH}}`);
    expect(tex).toContain(`${BACKSLASH}$5${BACKSLASH}#1`);
    expect(tex).toContain(`a${BACKSLASH}textasciicircum{}b${BACKSLASH}textasciitilde{}c`);
  });
});

describe('値が $…$ の形のとき (値は数式として読まない)', () => {
  test('writes one mark per text it fills in, so later parts keep their own text', () => {
    const { tex, notes } = generate(
      'parts:',
      '  R1: resistor 1,1 3,1 $x$',
      '  R2: resistor 1,3 3,3 a<b',
      '  U1: "opamp 5,5 $y$"',
    );

    // 部品の ID (R1 R2 U1) も目印。値の `$x$` は数式でなく書かれたままの字。
    expect(textsOf(notes)).toEqual(['R1', '$x$', 'R2', 'a<b', '$y$', 'U1']);
    expect(markCount(tex)).toBe(notes.length);
  });
});

describe('字の幅の見積もり (52 の docs/181)', () => {
  test('counts a kanji outside the BMP as one full-width character', () => {
    expect(textEm('𠮷田')).toBeCloseTo(textEm('吉田'));
    expect(textEm('𠮷')).toBeCloseTo(textEm('吉'));
  });

  test('counts accented and macron Latin letters as half-width', () => {
    expect(textEm('Tōkyō')).toBeCloseTo(textEm('Tokyo'));
    expect(textEm('Müller')).toBeCloseTo(textEm('Muller'));
    // ギリシャ文字とキリル文字は今までどおり広めに取る (箱が広いぶんには字が重ならない)。
    expect(textEm('α')).toBeCloseTo(textEm('あ'));
  });

  test('fills a value with a kanji outside the BMP in as one text', () => {
    const { tex, notes } = generate('parts:', '  R1: resistor 1,1 3,1 𠮷田 l=Müller');

    expect(tex).not.toContain('𠮷');
    expect(tex).not.toContain('Müller');
    expect(textsOf(notes)).toEqual(['Müller', '𠮷田']);
  });
});
