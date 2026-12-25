import { describe, expect, test } from 'vitest';
import { applyRewrite } from './edit/shared.ts';
import { setField } from './edit/field.ts';
import { insertPart } from './edit/insert.ts';
import { compileCircuit } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { replaceValues } from './spice/replaceValues.ts';
import { svgTextRows } from './testing/svgText.ts';
import { spellPart } from './write/spellPart.ts';

/** 空白のある値 (`"100k 1%"`)。部品の行の中で引用符で囲む。KiCad の図の値を、そのまま書けるようにする。 */
const fence = (part: string): string => `parts:\n  ${part}\n`;
const compile = (part: string) => compileCircuit(fence(part));
const messages = (part: string): string => compile(part).errors.map(({ message }) => message).join('\n');
const drawn = (part: string): string[] => svgTextRows(compile(part).svg ?? '');
const first = (source: string) => parseFence(source).doc.parts[0]!;

describe('空白のある値の読み方', () => {
  test('引用符の中を 1 つの値と読み、囲みは図に出さない', () => {
    expect(messages('R1: resistor 1,1 3,1 "100k 1%"')).toBe('');
    expect(first(fence('R1: resistor 1,1 3,1 "100k 1%" l=R1'))).toMatchObject({ value: '100k 1%', label: 'R1' });
    expect(drawn('R1: resistor 1,1 3,1 "100k 1%"')).toContain('100 kΩ 1%');
  });

  test('多端子の部品・KiCad の記号・l= の字でも書ける', () => {
    expect(first(fence('Q1: npn 2,2 "BC547 B"'))).toMatchObject({ value: 'BC547 B' });
    expect(first(fence('R1: kicad 5,3 Device/R "100k 1%"'))).toMatchObject({ kicadValue: '100k 1%' });
    expect(messages('R1: kicad 5,3 Device/R "100k 1%"')).toBe('');
    expect(first(fence('R1: resistor 1,1 3,1 10k l="入力 1"'))).toMatchObject({ value: '10k', label: '入力 1' });
  });

  test('続いた空白は 1 つに詰め、空白の無い字を囲んでも同じ値になる', () => {
    expect(first(fence('R1: resistor 1,1 3,1 " 100k   1% "'))).toMatchObject({ value: '100k 1%' });
    expect(first(fence('R1: resistor 1,1 3,1 "10k"'))).toMatchObject({ value: '10k' });
    expect(first(fence('D1: diode 1,1 3,1 3.5"'))).toMatchObject({ value: '3.5"' });
  });

  test.each([
    ['R1: resistor 1,1 3,1 "100k 1%', '閉じていません'],
    ['R1: resistor 1,1 3,1 "100k 1%"x', '字が続いています'],
    ['R1: resistor 1,1 3,1 ""', '空です'],
    ['R1: resistor 1,1 3,1 "l=a b"', '= は書けません'],
    ['R1: resistor 1,1 3,1 100k 1%', '"100k 1%" のように引用符で囲みます'],
    ['R1: kicad 5,3 Device/R 100k 1%', '"100k 1%" のように引用符で囲みます'],
    ['R1: resistor 1,1 3,1 "1,000 1%"', ', は書けません'],
    ['R1: resistor 1,1 3,1 "1234567890 1234567890 12345"', '長すぎます'],
  ])('%s を、直し方を言って断る', (part, expected) => {
    expect(messages(part)).toContain(expected);
  });
});

describe('空白のある値の数', () => {
  test('頭の数に種類の単位を補い、残りはそのまま添える', () => {
    expect(drawn('C1: capacitor 1,1 3,1 "0.1 uF 50V"')).toContain('0.1 µF 50V');
    expect(drawn('R1: resistor 1,1 3,1 "4k7 1%"')).toContain('4.7 kΩ 1%');
    expect(drawn('R1: resistor 1,1 3,1 "100 ±1%"')).toContain('100 Ω ±1%');
  });

  test('数の後ろが定格でなければ、書いたとおりに出す', () => {
    expect(drawn('B1: battery 1,1 1,3 "3 x AA"')).toContain('3 x AA');
    expect(drawn('B1: battery 1,1 1,3 "3 AA"')).toContain('3 AA');
    expect(drawn('V1: vsource 1,1 1,3 "5 VDC"')).toContain('5 VDC');
  });

  test('単位の無い容量と大きい K は、空白のある値でも断る', () => {
    expect(messages('C1: capacitor 1,1 3,1 "47 50V"')).toContain('接頭辞がありません');
    expect(messages('R1: resistor 1,1 3,1 "100K 1%"')).toContain('小文字の k');
  });

  test('計算は頭の数で回す', () => {
    const source = 'parts:\n  V1: vsource 1,1 1,3 5\n  R1: resistor 1,1 3,1 "100k 1%"\n  C1: capacitor 3,1 3,3 "10 uF 25V"\n  G: ground 1,3\nwires:\n  - 1,3 -- 3,3\nspice:\n  analysis: op\n';
    const deck = compileCircuit(source, { spice: true }).spice?.deck ?? '';
    expect(deck).toMatch(/^R1 .* 100000$/m);
    expect(deck).toMatch(/^C1 .* 0\.00001$/m);
  });
});

describe('空白のある値の書き戻し', () => {
  test.each([
    'R1: resistor 1,1 3,1 "100k 1%" l="入力 1"',
    'Q1: npn 2,2 r90 "BC547 B"',
    'R1: kicad 5,3 r90 Device/R "100k 1%"',
  ])('%s を同じ字に組み直す', (line) => {
    expect(spellPart(first(fence(line)))).toBe(line);
  });

  test('欄から書いた空白のある値を囲み、行の残りには触らない', () => {
    const source = 'parts:\n  R1:  resistor 1,1 3,1 10k  # 主抵抗\n';
    const result = setField(source, 'R1', 'value', '100k 1%');
    expect(result.ok && applyRewrite(source, result.value)).toBe('parts:\n  R1:  resistor 1,1 3,1 "100k 1%"  # 主抵抗\n');
  });

  test('空白のある値を、欄から空白の無い値に戻せる', () => {
    const source = 'parts:\n  R1: resistor 1,1 3,1 "100k 1%" l=A\n';
    const result = setField(source, 'R1', 'value', '10k');
    expect(result.ok && applyRewrite(source, result.value)).toBe('parts:\n  R1: resistor 1,1 3,1 10k l=A\n');
  });

  test('囲んでも書けない字は断る', () => {
    const source = fence('R1: resistor 1,1 3,1 10k');
    for (const text of ['a\u00a0b', 'a\nb', '3.5" TFT', '"a', ' 10k']) expect(setField(source, 'R1', 'value', text).ok).toBe(false);
  });

  test('空白のある値で部品を置く', () => {
    const result = insertPart('parts:\n', { id: 'R1', type: 'resistor', at: [{ row: 0, col: 0 }, { row: 0, col: 2 }], value: '100k 1%' });
    expect(result.ok && result.value.lines.map((line) => ('text' in line ? line.text : '')).join('\n')).toContain('R1: resistor 1,1 3,1 "100k 1%"');
  });

  test('値を振る計算で、囲んだ値を差し替える', () => {
    const source = fence('R1: resistor 1,1 3,1 "100k  1%" l=A');
    expect(replaceValues(source, { R1: '47k' })).toEqual({ source: fence('R1: resistor 1,1 3,1 47k l=A'), errors: [] });
    expect(replaceValues(fence('R1: resistor 1,1 3,1 10k'), { R1: '47k 1%' }).source).toBe(fence('R1: resistor 1,1 3,1 "47k 1%"'));
  });
});
