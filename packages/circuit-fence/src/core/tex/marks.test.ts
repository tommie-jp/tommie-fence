import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { textEm } from '../notes.ts';
import { lookupPartType, partTypeNames } from '../parts.ts';
import { svgTextRows } from '../testing/svgText.ts';
import { deviceBox } from './shapes.ts';

/**
 * 図に出る字は、書き手の字をそのまま字として出す (52 の docs/179・182)。
 *
 * 約束 3 の見張り: **書き手の字が通る道のどれでも、`<` `&` `"` `'` は実体参照に直して SVG に入り、
 * 図の中身 (タグ) としては読まれない**。道を 1 つ増やしたら、ここに足す。
 */

const compile = (...rows: string[]) => compileCircuit(`${[...rows, 'style:', '  stamp: off'].join('\n')}\n`);
const textsOf = (...rows: string[]): string[] => svgTextRows(compile(...rows).svg ?? '');

/** 字の中の `&` は実体参照の形でしか出ない。 */
const RAW_AMPERSAND = /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-f]+;)/i;

/** 書き手の字として通る危ない字。 */
const EVIL = '<script>&"\'';

/** SVG が書き手の字をタグとして含まず、`&` が実体参照になっていること。 */
const expectEscaped = (svg: string | null): void => {
  expect(svg).not.toBeNull();
  expect(svg).not.toContain('<script');
  expect(svg).not.toContain('<b>');
  expect(svg).not.toMatch(RAW_AMPERSAND);
};

describe('日本語の値', () => {
  test('writes a Japanese value and keeps it whole', () => {
    expect(textsOf('parts:', '  V1: vsource 1,1 3,1 電池')).toEqual(expect.arrayContaining(['V1', '電池']));
  });

  test('writes the label, value, current and voltage of a part', () => {
    const rows = textsOf('parts:', '  R1: resistor 1,1 3,1 抵抗 l=負荷 i=電流', '  R2: resistor 1,3 3,3 l=分圧 v=電圧');

    expect(rows).toEqual(expect.arrayContaining(['負荷', '抵抗', '電流', '分圧', '電圧']));
  });

  test('writes the value of a light, with its label and current', () => {
    expect(textsOf('parts:', '  D1: led 1,1 3,1 赤色 l=表示 i=電流'))
      .toEqual(expect.arrayContaining(['表示', '電流', '赤色']));
  });

  test('writes the label of a device and its pin names', () => {
    const rows = textsOf('parts:', '  DUT:', '    type: device', '    at: 2,5', '    label: 発振器', '    pins: [VCC, OUT, GND]');

    expect(rows).toEqual(expect.arrayContaining(['発振器', 'DUT', 'VCC', 'OUT', 'GND']));
  });

  test('writes a label in math as it was written, without TeX', () => {
    const { svg } = compile('parts:', '  R1: resistor 1,1 3,1 抵抗 l=$R_{L}$');

    // 添字は <tspan> に組む。
    expect(svg).toContain('<tspan');
    expect(svgTextRows(svg ?? '')).toEqual(expect.arrayContaining(['RL', '抵抗']));
  });

  test('writes an ascii value with its unit', () => {
    expect(textsOf('parts:', '  R1: resistor 1,1 3,1 10k l=Rload')).toEqual(expect.arrayContaining(['Rload', '10 kΩ']));
  });

  test('draws every kind of part with a Japanese value, a label, a note and a title', () => {
    // どの種類でも図が描け、題と注釈の字が出る。
    for (const type of partTypeNames()) {
      const kind = lookupPartType(type)?.kind;
      const row = kind === 'two-terminal'
        ? `  X1: ${type} 2,2 4,2 日本 l=名前 i=電流`
        : kind === 'one-terminal' ? `  X1: ${type} 2,2` : `  X1: ${type} 4,4 日本`;
      const result = compile('title: 題', 'parts:', row, 'notes:', '  - text 1,8: 注釈');

      // 1 行で書けない種類 (ic) は書き方のエラーで、図は描かない。
      if (result.errors.length > 0) continue;
      expect(result.svg, type).not.toBeNull();
      expect(svgTextRows(result.svg ?? ''), type).toEqual(expect.arrayContaining(['題', '注釈']));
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

describe('< > & " \' を含む字 (約束 3: 書き手の字は実体参照にして図に入れる)', () => {
  // 字が通る道ごとに 1 つずつ。どれも字そのままが図の字として読め、SVG の中身には危ない形が残らない。
  const PATHS: readonly (readonly [string, readonly string[]])[] = [
    ['title', ['title: A' + EVIL, 'parts:', '  R1: resistor 1,1 3,1']],
    ['part value', ['parts:', '  R1: resistor 1,1 3,1 A' + EVIL]],
    ['l= label', ['parts:', '  R1: resistor 1,1 3,1 l=A' + EVIL]],
    ['i= label', ['parts:', '  R1: resistor 1,1 3,1 i=A' + EVIL]],
    ['v= label', ['parts:', '  R1: resistor 1,1 3,1 v=A' + EVIL]],
    ['value of an op amp', ['parts:', '  U1: opamp 5,3 A' + EVIL]],
    ['value of a transistor', ['parts:', '  Q1: npn 5,3 A' + EVIL]],
    ['model of a DIP', ['parts:', '  U1: dip8 5,3 A' + EVIL]],
    ['label of a device', ['parts:', '  M1:', '    type: device', '    at: 5,3', '    label: "A<script>&\\"\'"', '    pins: [A, B]']],
    ['text note', ['parts:', '  R1: resistor 1,1 3,1', 'notes:', '  - text 1,5: \'A<script>&"\'\'\'']],
  ];

  test.each(PATHS)('escapes %s in the figure and keeps the text', (_path, rows) => {
    const result = compile(...rows);

    expect(result.errors).toEqual([]);
    expectEscaped(result.svg);
    expect(svgTextRows(result.svg ?? '').some((row) => row.includes('<script>&"'))).toBe(true);
  });

  test('escapes the fence written out by a source note, and the value that sits in it', () => {
    const result = compile('parts:', '  R1: resistor 1,1 3,1 A<b>&', 'notes:', '  - source 1,5');

    expect(result.errors).toEqual([]);
    expectEscaped(result.svg);
    expect(svgTextRows(result.svg ?? '')).toContain('  R1: resistor 1,1 3,1 A<b>&');
  });

  test('refuses an id and a pin name with those characters, and draws nothing from them', () => {
    const id = compile('parts:', '  R<script>1: resistor 1,1 3,1');
    const pin = compile('parts:', '  M1:', '    type: device', '    at: 5,3', '    pins: [A, B<c]');

    expect(id.errors).not.toEqual([]);
    expect(pin.errors).not.toEqual([]);
    expectEscaped(id.svg ?? '');
    expectEscaped(pin.svg ?? '');
  });

  test('keeps them out of the text of the error that tells about the figure', () => {
    // 図の字ではなく帯の字だが、図と一緒に HTML へ入る道なので、字そのままで返ることだけ確かめる。
    const result = compile('parts:', '  R1: resistr 1,1 3,1 A' + EVIL);

    expect(result.errors).not.toEqual([]);
    expect(result.svg ?? '').not.toContain('<script');
  });
});

describe('値が $…$ の形のとき (値は数式として読まない)', () => {
  test('writes the value as it is, so later parts keep their own text', () => {
    const rows = textsOf(
      'parts:',
      '  R1: resistor 1,1 3,1 $x$',
      '  R2: resistor 1,3 3,3 a<b',
      '  U1: "opamp 5,5 $y$"',
    );

    expect(rows).toEqual(expect.arrayContaining(['R1', '$x$', 'R2', 'a<b', '$y$', 'U1']));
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

  test('writes a value with a kanji outside the BMP as one text', () => {
    expect(textsOf('parts:', '  R1: resistor 1,1 3,1 𠮷田 l=Müller')).toEqual(expect.arrayContaining(['Müller', '𠮷田']));
  });
});
