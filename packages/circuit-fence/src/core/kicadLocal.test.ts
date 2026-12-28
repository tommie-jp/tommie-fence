import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from './index.ts';
import { pinCellsOf } from './model/pinCells.ts';
import { svgTextRows } from './testing/svgText.ts';
import { overlaps, textBoxes } from './testing/textBoxes.ts';

/** 手元へ写した KiCad の記号を描く (52 の docs/197 の期 B)。記号は手で書いた物。 */

const pin = (number: string, name: string, y: number): string => `(pin input line (at -7.62 ${y} 0) (length 2.54) (name "${name}") (number "${number}"))`;
const symbol = (...pins: string[]): string =>
  `(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (rectangle (start -5.08 7.62) (end 5.08 -7.62)) ${pins.join(' ')})))`;
const TEXT = symbol(pin('1', '~{RST}', 5.08), pin('2', 'IN', 2.54), pin('3', 'IN', 0), pin('4', '', -2.54));

const compile = (kicad: Record<string, KicadSymbolText>, ...rows: string[]) =>
  compileCircuit([...rows, ''].join('\n'), { cards: { ...EMPTY_CARD_TABLE, kicad } });
const said = (result: ReturnType<typeof compile>): string => [...result.errors, ...result.notices].map((one) => one.message).join('\n');
const ROWS = ['parts:', '  U1: kicad 5,4 My/X1', '  R1: resistor 1,4 3,4 1k', '  R2: resistor 1,6 3,6 1k', 'wires:'];

describe('同じ場所に重なったピン', () => {
  const stacked = symbol(pin('1', 'GND', 5.08), pin('2', 'GND', 5.08), pin('3', 'EP', 5.08), pin('4', 'IN', 0));
  const refsOf = (...wires: string[]): readonly (readonly string[])[] => {
    const result = compile({ 'My/X1': { text: stacked } }, ...ROWS, ...wires.map((wire) => `  - ${wire}`));
    expect(result.errors).toEqual([]);
    return result.netlist.map(({ refs }) => refs).filter((refs) => refs.length > 1);
  };

  test('別々に線を引いても、KiCad と同じく 1 つのネットになる (名前が違っても)', () => {
    expect(refsOf('U1.1 -- 3,4', 'U1.2 -- 3,6').map((refs) => refs.filter((ref) => ref.startsWith('R')))).toEqual([['R1.2', 'R2.2']]);
    expect(refsOf('U1.1 -- 3,4', 'U1.3 -- 3,6')[0]).toEqual(expect.arrayContaining(['R1.2', 'R2.2', 'U1.EP']));
  });

  test('離れたピンはつながず、線の無いピンはネットに出さない', () => {
    expect(refsOf('U1.1 -- 3,4', 'U1.4 -- 3,6')).toHaveLength(2);
    expect(refsOf('U1.4 -- 3,6')).toEqual([['R2.2', 'U1.IN']]);
  });
});

describe('写していない記号 (ライブラリから読んだ物)', () => {
  test('手元の写しとは言わず、ライブラリからと言う。写した記号とは別のお知らせになる', () => {
    const notices = compile({ 'My/X1': { text: TEXT, from: 'library' }, 'My/X2': { text: TEXT.replaceAll('X1', 'X2') } },
      'parts:', '  U1: kicad 5,4 My/X1', '  U2: kicad 12,4 My/X2').notices.map((one) => one.message);
    expect(notices.find((one) => one.startsWith('U1 '))).toContain('My/X1 (KiCad のライブラリから) で描きました');
    expect(notices.find((one) => one.startsWith('U2 '))).toContain('My/X2 (手元の写し) で描きました');
  });

  test('ライブラリからも引けない名前には、写すと描けるとは言わず、探し直すように言う', () => {
    const rows = 'parts:\n  C1: kicad 5,4 Device/CP\n';
    const absent = said(compileCircuit(rows, { cards: { ...EMPTY_CARD_TABLE, kicadAbsent: ['Device/CP'] } }));
    expect(absent).toContain('Device/CP は内蔵にも手元の写しにもありません');
    expect(absent).toContain('探し直します');
    expect(absent).not.toContain('写すと描けます');
    // 引いてみていない (索引が無い) ときは、今までどおり写し方を言う。
    expect(said(compileCircuit(rows))).toContain('写すと描けます');
  });
});

describe('ユニットの多い記号', () => {
  const units = Array.from({ length: 28 }, (_, index) => `(symbol "X1_${index + 1}_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) ${pin(String(index + 1), `IO${index + 1}`, 0)})`);
  const many = { 'My/X1': { text: `(kicad_symbol_lib (symbol "X1" ${units.join(' ')}))` } };

  test('27 個目からのユニットは、2 文字で選ぶ (`U1AA`)', () => {
    const result = compile(many, 'parts:', '  U1Z: kicad 5,4 My/X1', '  U1AA: kicad 12,4 My/X1', '  R1: resistor 7,8 9,8 1k', 'wires:', '  - U1Z.26 -- 7,8', '  - U1AA.27 -- 9,8');
    expect(result.errors).toEqual([]);
    expect(result.netlist.map(({ refs }) => [...refs].sort())).toEqual(expect.arrayContaining([['R1.1', 'U1Z.IO26'], ['R1.2', 'U1AA.IO27']]));
  });

  test('ユニットの数を越える字は、何個目かを添えて断る', () => {
    expect(said(compile(many, 'parts:', '  U1AC: kicad 5,4 My/X1'))).toContain('ユニットは 28 つです (U1AC の AC は 29 つ目)');
  });
});

describe('字の置き場', () => {
  const body = (...more: string[]): string => `(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (rectangle (start -5.08 7.62) (end 5.08 -7.62)) ${more.join(' ')})))`;
  const up = (number: string, name: string, x: number, length = 2.54): string => `(pin input line (at ${x} ${-7.62 - length} 90) (length ${length}) (name "${name}") (number "${number}"))`;
  const svgOf = (text: string, name = 'X1', words = ''): string => compile({ [`My/${name}`]: { text: text.replaceAll('X1', name) } }, 'parts:', `  U1: kicad 5,4 ${words}My/${name}`).svg ?? '';

  test.each(['', 'r90 ', 'r180 ', 'r270 ', 'mirror '])('長い型番を、角に立つピンの番号と線から離す (向き: %s)', (words) => {
    const svg = svgOf(body(up('15', 'A', -5.08), up('16', 'B', -7.62), up('17', 'C', 0)), 'LONG_PART_NAME', words);
    expect(svgTextRows(svg)).toContain('LONG_PART_NAME');
    expect(overlaps(svg)).toEqual([]);
  });

  test('線より長い束ねた番号は、胴の中の名前に掛からない', () => {
    const svg = svgOf(body(up('[1,3,9,12,17]', 'GND', 0)));
    expect(svgTextRows(svg)).toEqual(expect.arrayContaining(['GND', '[1,3,9,12,17]']));
    expect(overlaps(svg)).toEqual([]);
  });

  test('同じ場所に同じ名前で重ねたピンは、番号を並べて 1 度だけ刷る', () => {
    const rows = svgTextRows(svgOf(body(up('2', 'GND', 0), up('3', 'GND', 0))));
    expect(rows).toContain('2,3');
    expect(rows.filter((row) => row === 'GND')).toHaveLength(1);
  });

  test('改行のある字は、行ごとに上から下へ描く', () => {
    const svg = svgOf(body('(text "AB\\n\\nCD" (at 0 0 0) (effects (font (size 1.27 1.27))))', up('1', '', 0)));
    const y = (text: string): number => textBoxes(svg).find((box) => box.text === text)?.top ?? Number.NaN;
    expect(y('CD')).toBeGreaterThan(y('AB') + 5);
  });

  test('ピンの形の飾り (クロック・負論理の旗・論理でないピン・結ばないピン) を描く', () => {
    const shaped = (shape: string, electrical = 'input'): number =>
      svgOf(body(`(pin ${electrical} ${shape} (at -7.62 0 0) (length 2.54) (name "") (number "1"))`)).match(/<path/g)?.length ?? 0;
    const plain = shaped('line');

    expect(['clock', 'input_low', 'output_low', 'clock_low', 'non_logic'].map((shape) => shaped(shape) - plain)).toEqual([1, 1, 1, 2, 2]);
    expect(shaped('line', 'no_connect') - plain).toBe(2);
  });

  test('幅が負の線は描かず、塗りつぶした図形だけを縁なしで残す', () => {
    const framed = (width: string, fill: string): string =>
      svgOf(body(`(rectangle (start 0 0) (end 2 2) (stroke (width ${width}) (type default)) (fill (type ${fill})))`, up('1', '', 0)));
    const paths = (svg: string): number => svg.match(/<path/g)?.length ?? 0;

    expect(paths(framed('0', 'none')) - paths(framed('-25.4', 'none'))).toBe(1);
    expect(paths(framed('0', 'background')) - paths(framed('-25.4', 'background'))).toBe(1);
    expect(framed('-0.0001', 'outline')).toContain('fill="#000" stroke="none"');
  });

  test('破線は破線で、半径の無い円は線の太さの黒丸で、記号の中の字の添字は小さく描く', () => {
    const svg = svgOf(body(
      '(polyline (pts (xy 0 0) (xy 2 2)) (stroke (width 0) (type dash)))', '(circle (center 0 0) (radius 0.0001) (stroke (width 0.508) (type default)))',
      '(text "I_{REF}" (at 0 0 0) (effects (font (size 1.27 1.27))))', up('1', '', 0),
    ));

    expect(svg).toContain('stroke-dasharray');
    expect(Number(/<circle[^>]* r="([\d.]+)" fill="#000"/.exec(svg)?.[1])).toBeGreaterThan(1);
    expect(svgTextRows(svg)).toContain('IREF');
  });

  test('胴から離れた、大きさの無い四角は描かず、名札の置き場にも数えない', () => {
    const plain = svgOf(body(up('1', '', 0)));
    expect(svgTextRows(plain)).toContain('X1');
    expect(svgOf(body('(rectangle (start 7.62 -38.1) (end 7.62 -38.1))', up('1', '', 0)))).toBe(plain);
  });
});

describe('手元の KiCad の記号', () => {
  test('規則で直した呼び名と番号で指せ、読み替えをお知らせで言う', () => {
    const result = compile({ 'My/X1': { text: TEXT } }, ...ROWS, '  - U1.IN3 -- 3,4', '  - U1.RST |- 3,6');

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('U1.IN3');
    expect(result.netlist.find((net) => net.refs.includes('R2.2'))?.refs).toContain('U1.RST');
    expect(said(result)).toContain('U1 は KiCad の記号 My/X1 (手元の写し) で描きました (ピンの名前は KiCad のまま (データシートで未確認)、呼び名の読み替え: 2 番の IN → IN2・3 番の IN → IN3)');
  });

  test('番号がデータシートと違う型番は、お知らせで言う。つながりと名前は変えない', () => {
    const text = symbol(pin('1', 'B2', 5.08), pin('2', 'E', 2.54), pin('3', 'B1', 0)).replaceAll('X1', '2N2646');
    const rows = ROWS.map((row) => row.replace('My/X1', 'Transistor_BJT/2N2646').replace('U1', 'Q1'));
    const result = compile({ 'Transistor_BJT/2N2646': { text } }, ...rows, '  - Q1.E |- 3,4');

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('Q1.E');
    expect(said(result)).toContain('データシートの番号 (1 E・2 B1・3 B2) とは違います');
    expect(said(compile({ 'My/X1': { text: TEXT } }, ...ROWS, '  - U1.1 |- 3,4'))).not.toContain('データシートの番号');
  });

  test('pins.yaml の名前で指せて、図にも刷る', () => {
    const result = compile({ 'My/X1': { text: TEXT, pins: { 2: 'INA' } } }, ...ROWS, '  - U1.INA |- 3,4');

    expect(result.errors).toEqual([]);
    expect(svgTextRows(result.svg ?? '')).toEqual(expect.arrayContaining(['INA', 'IN', 'X1']));
    expect(said(result)).toContain('ピンの名前は 1 本を手元の pins.yaml から、残りは KiCad のまま');
  });

  test('名前の出どころが同じ部品のお知らせは 1 件にまとめ、違う物は分ける', () => {
    const result = compile({ 'My/X1': { text: TEXT } }, 'parts:', '  U1: kicad 5,4 My/X1', '  U2: kicad 5,9 My/X1', '  U3: kicad 12,4 Timer/NE555P');

    const drawn = result.notices.map((one) => one.message).filter((message) => message.includes('で描きました'));
    expect(drawn).toHaveLength(2);
    expect(drawn[0]).toContain('2 個の部品は KiCad の記号 (手元の写し) で描きました');
    expect(drawn[0]).toMatch(/U1 = My\/X1.* \/ U2 = My\/X1/);
    expect(drawn[1]).toContain('U3 は KiCad の記号 Timer/NE555P で描きました');
  });

  test('記号の字が変われば、同じ本文でも描き直す', () => {
    const first = compile({ 'My/X1': { text: TEXT } }, 'parts:', '  U1: kicad 5,4 My/X1');
    const second = compile({ 'My/X1': { text: TEXT.replace('~{RST}', 'NEW') } }, 'parts:', '  U1: kicad 5,4 My/X1');
    expect(svgTextRows(first.svg ?? '')).toContain('RST');
    expect(svgTextRows(second.svg ?? '')).toContain('NEW');
  });

  test.each(['A1', 'a1'])('英字の入った番号 (BGA) を %s で指せ、ネットリストには番号で出る', (written) => {
    const text = symbol(pin('A1', '', 2.54), pin('B2', 'GND', 0), pin('C3', 'GND', -2.54));
    const result = compile({ 'My/X1': { text } }, ...ROWS, `  - U1.${written} -- 3,4`, '  - U1.b2 |- 3,6');

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('U1.A1');
    expect(result.netlist.find((net) => net.refs.includes('R2.2'))?.refs).toContain('U1.B2');
  });

  test.each(['1', '15', '39', '[1,15,38-39]'])('束ねた番号のピンを %s 番で指せ、同じ 1 つのピンになる', (written) => {
    const text = symbol(pin('[1,15,38-39]', '', 2.54), pin('2', 'EN', 0));
    const result = compile({ 'My/X1': { text } }, ...ROWS, `  - U1.${written} -- 3,4`, '  - U1.38 |- 3,6');

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toEqual(expect.arrayContaining(['U1.1', 'R2.2']));
    expect(svgTextRows(result.svg ?? '')).toContain('[1,15,38-39]');
    expect(said(result)).not.toContain('呼び名の読み替え');
  });

  test('束ねた番号のピンの名前を、pins.yaml にどの番号で書いても当たる', () => {
    const text = symbol(pin('[1,15]', 'X', 2.54), pin('2', 'EN', 0));
    const result = compile({ 'My/X1': { text, pins: { 15: 'GND' } } }, ...ROWS, '  - U1.GND -- 3,4');

    expect(result.errors).toEqual([]);
    expect(said(result)).toContain('ピンの名前は 1 本を手元の pins.yaml から、残りは KiCad のまま');
  });

  test('束ねた 1 本に pins.yaml が違う名前を付けていたら、使わない名前を言う', () => {
    const text = symbol(pin('[1,15]', 'X', 2.54), pin('2', 'EN', 0));
    const result = compile({ 'My/X1': { text, pins: { 1: 'A', 15: 'B' } } }, ...ROWS, '  - U1.A -- 3,4');

    expect(said(result)).toContain('[1,15] は 1 本のピンなので、名前は A だけを使います (B は使いません)');
  });

  test('同じ番号が離れて 2 本あれば、名前で別々に指せて、番号がどちらに引くかを言う', () => {
    const text = symbol(pin('6', 'Y4', 2.54), pin('6', '~{P1}', -2.54), pin('2', 'EN', 0));
    const rows = ['parts:', '  U1: kicad 5,4 My/X1', '  R1: resistor 1,3.75 3,3.75 1k', '  R2: resistor 1,4.25 3,4.25 1k', 'wires:'];
    const result = compile({ 'My/X1': { text } }, ...rows, '  - U1.6 -- 3,3.75', '  - U1.P1 -- 3,4.25');

    expect(result.errors).toEqual([]);
    expect(result.notices.map((one) => one.message).filter((message) => message.includes('斜め'))).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('U1.Y4');
    expect(result.netlist.find((net) => net.refs.includes('R2.2'))?.refs).toContain('U1.P1');
    expect(said(result)).toContain('6 番のピンが離れて 2 本あります (KiCad の記号のまま)。番号で書くと Y4 に引きます。もう一方は名前 (P1) で書きます');
    expect(pinCellsOf([...rows.slice(0, 2), ''].join('\n'), { ...EMPTY_CARD_TABLE, kicad: { 'My/X1': { text } } })[0]?.pins.map(({ name, number }) => [name, number]))
      .toEqual([['Y4', '6'], ['EN', '2'], ['P1', '6']]);
  });

  test('同じ番号の片方が隠れたピンなら、番号は見えているほうに引き、何も言わない', () => {
    const hidden = pin('6', 'NC', 2.54).replace('(length 2.54)', '(length 2.54) (hide yes)');
    const result = compile({ 'My/X1': { text: symbol(hidden, pin('6', 'RB3', 0)) } }, ...ROWS, '  - U1.6 -- 3,4');

    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('U1.RB3');
    expect(said(result)).not.toContain('離れて');
  });

  test('同じ番号で同じ場所に重なる 2 本は、名前が違っても 1 つのピン', () => {
    const text = symbol(pin('6', 'A', 2.54), pin('6', 'B', 2.54));
    const result = compile({ 'My/X1': { text } }, ...ROWS, '  - U1.A |- 3,4', '  - U1.B |- 3,6');

    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toEqual(expect.arrayContaining(['U1.A', 'R2.2']));
    expect(said(result)).not.toContain('離れて');
  });

  test('同じ番号のもう一方に名前が無ければ、指せないと言う', () => {
    const result = compile({ 'My/X1': { text: symbol(pin('6', '', 2.54), pin('6', '', 0)) } }, 'parts:', '  U1: kicad 5,4 My/X1');
    expect(said(result)).toContain('番号で書くと先に並ぶほうに引きます。もう一方は指せません');
  });

  test('同じ番号の 2 本に pins.yaml の名前を付けると、番号で指すほうだけに当たる', () => {
    const text = symbol(pin('6', 'Y4', 2.54), pin('6', 'P1', 0));
    const result = compile({ 'My/X1': { text, pins: { 6: 'OUT' } } }, ...ROWS, '  - U1.P1 -- 3,4');

    expect(result.errors).toEqual([]);
    expect(svgTextRows(result.svg ?? '')).toEqual(expect.arrayContaining(['OUT', 'P1']));
  });

  test('番号の飛んだ記号の案内は、無い番号を範囲に入れない', () => {
    const text = symbol(pin('[1,3]', '', 5.08), ...['10', '11', '12', '13'].map((number, index) => pin(number, '', 2.54 - index * 2.54)));
    expect(said(compile({ 'My/X1': { text } }, ...ROWS, '  - U1.zz -- 3,4'))).toContain('(1 / 3 / 10〜13)');
  });

  test('無いピンの案内に、小文字の別名を並べない', () => {
    const text = symbol(pin('A1', 'IN', 2.54), pin('B2', '', 0));
    expect(said(compile({ 'My/X1': { text } }, ...ROWS, '  - U1.Z9 -- 3,4'))).toContain('(IN / A1 / B2)');
  });

  test('無い記号は写すコマンドを、壊れた記号は行を言って断る', () => {
    expect(said(compile({}, 'parts:', '  U1: kicad 5,4 My/X1'))).toContain('part-card vendor-kicad My/X1');
    expect(said(compile({ 'My/X1': { text: TEXT.slice(0, -2) } }, 'parts:', '  U1: kicad 5,4 My/X1'))).toContain('My/X1 を読めません: 記号 X1 の S 式が読めません (1 行目');
  });

  test('内蔵の記号は、手元に同じ参照の写しがあっても変わらない', () => {
    const rows = ['parts:', '  U1: kicad 5,4 Timer/NE555P'];
    expect(compile({ 'Timer/NE555P': { text: TEXT } }, ...rows).svg).toBe(compile({}, ...rows).svg);
  });
});
