import { describe, expect, test } from 'vitest';
import { parseSexpr } from './sexpr.ts';
import { inKicadUnit, kicadNameParts, kicadPlainName, readKicadSymbol } from './symbol.ts';

// **試験の入力は手で書いた S 式。** KiCad の公式ライブラリの字 (CC-BY-SA 4.0) をここへ写さない。
const BASE = `(kicad_symbol_lib
  (version 20251024)
  (symbol "BASE"
    (pin_names (offset 1.016))
    (property "Reference" "U" (at 0 5 0))
    (property "Value" "BASE" (at 0 -5 0))
    (property "Footprint" "Pkg:DIP-4" (at 0 0 0) (hide yes))
    (symbol "BASE_0_1"
      (rectangle (start -5.08 2.54) (end 5.08 -2.54) (stroke (width 0.254) (type default)) (fill (type background)))
    )
    (symbol "BASE_1_1"
      (pin input line (at -7.62 0 0) (length 2.54) (name "~{EN}" (effects (font (size 1.27 1.27)))) (number "1"))
      (pin output inverted (at 7.62 0 180) (length 2.54) (name "V_{O}") (number "2"))
      (pin power_in line (at 0 5.08 270) (length 2.54) (hide yes) (name "~") (number "3"))
    )
    (symbol "BASE_2_1"
      (arc (start 0 1) (mid 1 0) (end 0 -1) (stroke (width 0) (type default)) (fill (type none)))
      (pin passive line (at 0 -5.08 90) (length 2.54) (name "K" (effects (font (size 0.508 0.508)))) (number "4"))
    )
    (symbol "BASE_1_2"
      (pin input line (at -7.62 0 0) (length 2.54) (name "DEMORGAN") (number "1"))
    )
  )
)`;
const CHILD = `(kicad_symbol_lib (symbol "CHILD" (extends "BASE")
  (property "Value" "CHILD" (at 0 -5 0))
  (property "Description" "a \\"quoted\\" child" (at 0 0 0))))`;
const source = (name: string): string | null => ({ BASE, CHILD })[name] ?? null;

describe('S 式を木にする', () => {
  test('括弧・素の語・引用符の字を読み、行番号を持つ', () => {
    const parsed = parseSexpr('(a "b c"\n  (d 1.5))');
    expect(parsed).toEqual({ ok: true, value: { line: 1, from: 0, to: 19, items: ['a', 'b c', { line: 2, from: 11, to: 18, items: ['d', '1.5'] }] } });
  });

  test.each([
    ['(a (b)', '括弧 ( が閉じていません', 1],
    ['(a))', '閉じ括弧 ) が多すぎます', 1],
    ['(a\n "b)', '引用符 " が閉じていません', 2],
    ['a', 'S 式は 1 つの括弧で始まり、そこで終わります', 1],
  ])('壊れた S 式 %j は行番号つきで断る', (text, error, line) => {
    expect(parseSexpr(text)).toEqual({ ok: false, error, line });
  });

  test('節は、原文のどこからどこまでかを持つ (逐語で切り出せる)', () => {
    const text = '(a\n  (b "x (y)" 1)  (c))';
    const parsed = parseSexpr(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const [, b, c] = parsed.value.items;
    if (typeof b !== 'object' || typeof c !== 'object') throw new Error('節でない');
    expect(text.slice(parsed.value.from, parsed.value.to)).toBe(text);
    expect(text.slice(b.from, b.to)).toBe('(b "x (y)" 1)');
    expect(text.slice(c.from, c.to)).toBe('(c)');
  });

  test('深すぎる括弧は断る (他人のファイルで止まらない)', () => {
    const parsed = parseSexpr('('.repeat(100) + ')'.repeat(100));
    expect(parsed.ok).toBe(false);
  });
});

describe('記号を読む', () => {
  test('ピン・図形・属性・ユニットの数を読み、別の姿 (スタイル 2) は読まない', () => {
    const read = readKicadSymbol('BASE', source);
    if (!read.ok) throw new Error(read.error);
    const symbol = read.value;
    expect(symbol.units).toBe(2);
    expect(symbol.hasAlternate).toBe(true);
    expect(symbol.pins.map((pin) => [pin.number, pin.name, pin.unit, pin.angle, pin.hidden])).toEqual([
      ['1', '~{EN}', 1, 0, false], ['2', 'V_{O}', 1, 180, false], ['3', '', 1, 270, true], ['4', 'K', 2, 90, false],
    ]);
    expect(symbol.pins[1]?.shape).toBe('inverted');
    expect(symbol.pins.map((pin) => pin.nameSize)).toEqual([1.27, 1.27, 1.27, 0.508]);
    expect(symbol.graphics.map((graphic) => [graphic.kind, graphic.unit])).toEqual([['rectangle', 0], ['arc', 2]]);
    expect(symbol.properties).toMatchObject({ Reference: 'U', Value: 'BASE', Footprint: 'Pkg:DIP-4' });
    expect(symbol.pinNameOffset).toBe(1.016);
  });

  test('記号の中の字は、0.1 度の単位の角度と寄せを読む', () => {
    const text = `(kicad_symbol_lib (symbol "T" (symbol "T_1_1"
      (text "UP" (at 1 2 900) (effects (font (size 1 1)) (justify left bottom))) (text "FLAT" (at 0 0 0))
      (pin input line (at 0 0 0) (length 1) (name "A") (number "1")))))`;
    const read = readKicadSymbol('T', () => text);
    if (!read.ok) throw new Error(read.error);
    expect(read.value.graphics).toEqual([
      { kind: 'text', unit: 1, text: 'UP', at: [1, 2], angle: 90, size: 1, align: 'left', valign: 'bottom' },
      { kind: 'text', unit: 1, text: 'FLAT', at: [0, 0], angle: 0, size: 1.27, align: 'center', valign: 'center' },
    ]);
  });

  test('破線・点線の図形に印を付け、実線には付けない', () => {
    const line = (type: string): string => `(polyline (pts (xy 0 0) (xy 1 1)) (stroke (width 0) (type ${type})))`;
    const read = readKicadSymbol('T', () => `(kicad_symbol_lib (symbol "T" (symbol "T_1_1" ${line('default')} ${line('dash')} ${line('dot')} ${PIN})))`);
    if (!read.ok) throw new Error(read.error);
    expect(read.value.graphics.map((graphic) => 'dashed' in graphic)).toEqual([false, true, true]);
  });

  test.each([
    ['', [5, 2], 'center'], ['(justify left top)', [1, 4], 'left'], ['(justify right bottom)', [9, 1], 'right'],
  ])('枠の付いた字 (text_box) を、四角と、余白の内側に寄せた字に分ける %s', (justify, at, align) => {
    const read = readKicadSymbol('T', () => `(kicad_symbol_lib (symbol "T" (symbol "T_1_1"
      (text_box "A\\nB" (at 0 5 0) (size 10 -5 ) (margins 1 1 1 1) (stroke (width 0.2) (type default)) (fill (type none)) (effects (font (size 1 1)) ${justify})) ${PIN})))`);
    if (!read.ok) throw new Error(read.error);
    expect(read.value.graphics).toMatchObject([
      { kind: 'rectangle', from: [0, 5], to: [10, 0] }, { kind: 'text', text: 'A\nB', at: at.map((value, axis) => (axis === 1 && justify === '' ? 2.5 : value)), align },
    ]);
  });

  test.each([['left top', [1, 1]], ['right bottom', [9, 4]], ['left bottom', [9, 1]]])('縦書きの text_box は、字の始まりを下の辺に、字の上を左の辺に寄せる (%s)', (justify, at) => {
    const read = readKicadSymbol('T', () => `(kicad_symbol_lib (symbol "T" (symbol "T_1_1"
      (text_box "A" (at 0 5 90) (size 10 -5) (margins 1 1 1 1) (stroke (width 0) (type default)) (fill (type none)) (effects (font (size 1 1)) (justify ${justify}))) ${PIN})))`);
    if (!read.ok) throw new Error(read.error);
    expect(read.value.graphics[1]).toMatchObject({ kind: 'text', at, angle: 90 });
  });

  const PIN = '(pin input line (at 0 0 0) (length 1) (name "A") (number "1"))';
  test.each([
    ['ピンの数', PIN.repeat(5_001), 'ピンが多すぎます'], ['名前の長さ', PIN.replace('"A"', `"${'~{'.repeat(200)}"`), 'ピンの名前が長すぎます'],
    ['座標', PIN.replace('at 0', 'at 1e308'), '座標が大きすぎます'], ['点の数', `${PIN}(polyline (pts ${'(xy 0 0)'.repeat(20_001)}))`, '図形が多すぎます'],
  ])('桁の外れた記号は断る (%s)', (_what, body, said) => {
    const read = readKicadSymbol('T', () => `(kicad_symbol_lib (symbol "T" (symbol "T_1_1" ${body})))`);
    expect(read.ok ? '' : read.error).toContain(said);
  });

  test('ユニットの番号が大きすぎる記号は断る', () => {
    const read = readKicadSymbol('T', () => `(kicad_symbol_lib (symbol "T" (symbol "T_999999999_1" ${PIN})))`);
    expect(read.ok ? '' : read.error).toContain('ユニットが多すぎます');
  });

  test('ユニット 0 は全ユニットに共通', () => {
    const read = readKicadSymbol('BASE', source);
    if (!read.ok) throw new Error(read.error);
    expect(inKicadUnit(read.value.graphics, 1).map((graphic) => graphic.kind)).toEqual(['rectangle']);
    expect(inKicadUnit(read.value.graphics, 2).map((graphic) => graphic.kind)).toEqual(['rectangle', 'arc']);
    expect(inKicadUnit(read.value.pins, 2).map((pin) => pin.number)).toEqual(['4']);
  });

  test('extends は親のピンと図形を借り、属性は子が勝つ', () => {
    const read = readKicadSymbol('CHILD', source);
    if (!read.ok) throw new Error(read.error);
    expect(read.value.parent).toBe('BASE');
    expect(read.value.pins).toHaveLength(4);
    expect(read.value.properties).toMatchObject({ Value: 'CHILD', Reference: 'U', Description: 'a "quoted" child' });
    expect(read.value.pinNameOffset).toBe(1.016);
  });

  test.each([
    ['NONE', '記号 NONE が見つかりません'],
    ['../BASE', '記号の名前 "../BASE" は読めません (英数字と _ . + - # だけ)'],
    ['ORPHAN', 'ORPHAN の親: 記号 GONE が見つかりません'],
    ['BROKEN', '記号 BROKEN の S 式が読めません (1 行目: 括弧 ( が閉じていません)'],
    ['EMPTY', '記号 EMPTY にピンがありません'],
  ])('読めない記号 %s は理由を返す', (name, error) => {
    const extra: Record<string, string> = {
      ORPHAN: '(kicad_symbol_lib (symbol "ORPHAN" (extends "GONE")))',
      BROKEN: '(kicad_symbol_lib (symbol "BROKEN"',
      EMPTY: '(kicad_symbol_lib (symbol "EMPTY" (symbol "EMPTY_1_1")))',
    };
    expect(readKicadSymbol(name, (wanted) => extra[wanted] ?? source(wanted))).toEqual({ ok: false, error });
  });
});

describe('名前の飾り', () => {
  test('上線と添字を切れ目に分ける', () => {
    expect(kicadNameParts('~{RESET}/PC6')).toEqual([
      { text: 'RESET', over: true, shift: null }, { text: '/PC6', over: false, shift: null },
    ]);
    expect(kicadNameParts('V_{CC}')).toEqual([
      { text: 'V', over: false, shift: null }, { text: 'CC', over: false, shift: 'sub' },
    ]);
  });

  test('飾りを落とした名前', () => {
    expect(kicadPlainName('~{RST}')).toBe('RST');
    expect(kicadPlainName('A{slash}B')).toBe('A/B');
  });
});
