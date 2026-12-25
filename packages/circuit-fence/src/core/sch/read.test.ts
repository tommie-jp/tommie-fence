import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { readKicadSchematic } from './read.ts';
import { readSheet, SHEET_LIMITS } from './readSheet.ts';
import { toDraft } from './toDraft.ts';

// **試験の図面は手で書いた S 式。** KiCad の公式ライブラリの字 (CC-BY-SA 4.0) をここへ写さない。
const pin = (number: number, y: number, kind = 'passive'): string =>
  `(pin ${kind} line (at 0 ${y} ${y > 0 ? 270 : 90}) (length 1.27) (name "~") (number "${number}"))`;
const LIBRARY = `(symbol "Mine:R2" (property "Reference" "R" (at 0 0 0)) (property "Value" "R2" (at 0 0 0))
  (symbol "R2_0_1" (rectangle (start -1 2.54) (end 1 -2.54)))
  (symbol "R2_1_1" ${pin(1, 3.81)} ${pin(2, -3.81)} ${pin(3, -5.08, 'no_connect')} ${pin(4, -5.08, 'no_connect')}))
(symbol "Mine:Two" (property "Reference" "U" (at 0 0 0)) (property "Value" "Two" (at 0 0 0))
  (symbol "Two_1_1" ${pin(1, 3.81)}) (symbol "Two_2_1" ${pin(2, 3.81)}))
(symbol "power:GND" (power) (property "Reference" "#PWR" (at 0 0 0)) (property "Value" "GND" (at 0 0 0))
  (symbol "GND_1_1" (pin power_in line (at 0 0 270) (length 0) (name "GND") (number "1"))))
(symbol "power:VBUS" (power) (property "Reference" "#PWR" (at 0 0 0)) (property "Value" "VBUS" (at 0 0 0))
  (symbol "VBUS_1_1" (pin power_in line (at 0 0 90) (length 0) (name "VBUS") (number "1"))))`;
const property = (name: string, value: string): string => `(property "${name}" "${value}" (at 0 0 0))`;
const part = (id: string, ref: string, value: string, x: number, y: number, more = ''): string =>
  `(symbol (lib_id "${id}") (at ${x} ${y} 0) (unit 1) ${property('Reference', ref)} ${property('Value', value)} ${more})`;
const wire = (...spots: readonly number[]): string => `(wire (pts (xy ${spots[0]} ${spots[1]}) (xy ${spots[2]} ${spots[3]})))`;
const dot = (x: number, y: number): string => `(junction (at ${x} ${y}))`;
const sheet = (body: string, version = 20250114, library = LIBRARY): string => `(kicad_sch (version ${version})\n(lib_symbols ${library})\n${body})`;

const sourceOf = (body: string, version?: number): string => {
  const { source, errors } = readKicadSchematic(sheet(body, version));
  if (source === null) throw new Error(errors[0]?.message);
  return source;
};
const wiresOf = (body: string): readonly string[] =>
  (sourceOf(body).split('wires:\n')[1] ?? '').split('style:')[0]?.trim().split('\n').map((line) => line.trim().replace('- ', '')) ?? [];
const THREE = [10.16, 20.32, 30.48].map((x, index) => part('Mine:R2', `R${index + 1}`, '1k', x, 20.32)).join(' ');

describe('KiCad の線をフェンスの線にする', () => {
  test('線の途中に乗っただけのピンは、丸が無ければつながない', () => {
    expect(wiresOf(`${THREE} ${wire(10.16, 16.51, 30.48, 16.51)}`)).toEqual(['R1.1 -- R3.1']);
  });

  test('丸があればつなぐ', () => {
    expect(wiresOf(`${THREE} ${wire(10.16, 16.51, 30.48, 16.51)} ${dot(20.32, 16.51)}`)).toEqual(['R1.1 -- R2.1', 'R2.1 -- R3.1']);
  });

  test('曲がる線は 1 行にまとめ、まっすぐな途中の点は書かない', () => {
    expect(wiresOf(`${THREE} ${wire(10.16, 16.51, 10.16, 10.16)} ${wire(10.16, 10.16, 15.24, 10.16)} ${wire(15.24, 10.16, 30.48, 10.16)} ${wire(30.48, 10.16, 30.48, 16.51)}`))
      .toEqual(['R1.1 -- 3,3 -- 7,3 -- R3.1']);
  });

  test('同じ場所に重ねた「つながない」端子は、互いにつながない', () => {
    expect(sourceOf(part('Mine:R2', 'R1', '1k', 10.16, 20.32))).not.toContain('R1.3 -- R1.4');
  });

  test('「つながない印」の付いたピンは unused: に書く。ピンの上に無い印は言う', () => {
    const mark = (x: number, y: number): string => `(no_connect (at ${x} ${y}))`;
    const { source, notices } = readKicadSchematic(sheet(`${THREE} ${mark(10.16, 24.13)} ${mark(20.32, 25.4)} ${mark(1, 1)}`));
    // R2 の 3 番と 4 番は同じ場所なので、1 本だけ書く。
    expect(source).toMatch(/^unused: \[R1\.2, R2\.4\]$/m);
    expect(notices.map(({ message }) => message)).toContain('ピンの上に無い「つながない印」は写しません (1 個)');
    expect(compileCircuit(source ?? '', { cards: { ...EMPTY_CARD_TABLE, kicad: readKicadSchematic(sheet(THREE)).symbols } }).errors).toEqual([]);
  });

  test.each([
    ['T 字', `${wire(40, 46.19, 50, 46.19)} ${wire(50, 46.19, 60, 46.19)}`, 1],
    ['配線がピンの線に重なる', `${wire(40, 46.19, 50, 46.19)} ${wire(50, 46.19, 50, 47)}`, 0],
    ['黒丸に隠れるはみ出し', `${wire(40, 46.19, 50, 46.19)} ${wire(50, 46.19, 50.35, 46.19)}`, 0],
  ])('分かれ目は、見える向きが 3 つ以上の所だけ: %s', (_name, wires, count) => {
    const read = readSheet(sheet(`${part('Mine:R2', 'R1', 'x', 50, 50)} ${wires} ${dot(50, 46.19)}`));
    if (!read.ok) throw new Error(read.error.message);
    const made = toDraft(read.value);
    if (!made.ok) throw new Error(made.error.message);
    expect(made.value.draft.branches).toHaveLength(count);
  });
});

describe('部品と電源の印と名札', () => {
  test('同じ場所に 2 つある GND の印は 1 つだけ書き、そう言う', () => {
    const body = `${THREE} ${part('power:GND', '#PWR1', 'GND', 10.16, 24.13)} ${part('power:GND', '#PWR2', 'GND', 10.16, 24.13)}`;
    expect(sourceOf(body).match(/: ground /g)).toHaveLength(1);
    expect(readKicadSchematic(sheet(body)).notices.map(({ message }) => message).join()).toContain('同じ場所に 2 つ');
  });

  test('古い版の電源の印は、値ではなくピンの名前で読む', () => {
    const body = `${THREE} ${part('power:VBUS', '#PWR1', '+5V', 10.16, 16.51)}`;
    expect(sourceOf(body, 20211123)).toMatch(/VBUS: vcc/);
    expect(sourceOf(body)).toMatch(/P5V: vcc \S+ 5V/);
  });

  test('2 つ目のユニットは、ID の末尾の大文字になる', () => {
    expect(sourceOf(part('Mine:Two', 'U1', 'Two', 10.16, 20.32).replace('(unit 1)', '(unit 2)'))).toMatch(/U1B: kicad 3,3 Mine\/Two/);
  });

  test('名札は port になり、部品と同じ名前なら番号を付ける', () => {
    const source = sourceOf(`${THREE} (label "R1" (at 10.16 16.51 0)) (global_label "~{OUT}" (at 20.32 16.51 0))`);
    expect(source).toMatch(/R1_2: port/);
    expect(source).toMatch(/OUT: port/);
  });

  test('名前の違う形の記号を、同じ名前で上書きしない', () => {
    const other = LIBRARY.replace('Mine:R2', 'R2_1').replaceAll('R2_0_1', 'R2_1_0_1').replaceAll('R2_1_1"', 'R2_1_1_1"').replace('3.81', '5.08');
    const body = `${part('Mine:R2', 'R1', '1k', 10.16, 20.32)} ${part('Mine:R2', 'R2', 'R2', 20.32, 20.32, '(lib_name "R2_1")')}`;
    const { source, symbols } = readKicadSchematic(sheet(body, 20250114, `${LIBRARY} ${other.slice(0, other.indexOf('(symbol "Mine:Two"'))}`));
    expect(Object.keys(symbols)).toEqual(['Mine/R2', 'Mine/R2_2']);
    // 付けた番号は、図に出る型番にはしない。
    expect(source).toMatch(/R2: kicad \S+ Mine\/R2_2 R2\n/);
  });
});

describe('値', () => {
  test('空の値は黙って省く', () => {
    expect(sourceOf(part('Mine:R2', 'R1', ' ', 10.16, 20.32))).toMatch(/R1: kicad \S+ Mine\/R2\n/);
    expect(readKicadSchematic(sheet(part('Mine:R2', 'R1', '~', 10.16, 20.32))).notices).toEqual([]);
  });

  test('変数は、同じ部品の欄の中身に開く', () => {
    expect(sourceOf(part('Mine:R2', 'R1', '${SIM.PARAMS}', 10.16, 20.32, property('Sim.Params', 'r=4k7')))).toMatch(/Mine\/R2 4\.7k\n/);
  });

  test('空白のある値は、引用符で囲んで写す', () => {
    const body = sheet(part('Mine:R2', 'R1', '100k  1%', 10.16, 20.32));
    const { source, symbols } = readKicadSchematic(body);
    expect(source).toMatch(/Mine\/R2 "100k 1%"\n/);
    expect(compileCircuit(source ?? '', { cards: { ...EMPTY_CARD_TABLE, kicad: symbols } }).errors).toEqual([]);
  });

  test('書けない値は省いて言う', () => {
    const { source, notices } = readKicadSchematic(sheet(part('Mine:R2', 'R1', '100k,1%', 10.16, 20.32)));
    expect(source).not.toContain('100k');
    expect(notices[0]?.message).toContain('R1 の値 100k,1%');
  });
});

describe('読んだ物は、そのまま描ける', () => {
  test('フェンスとして読め、つながりが同じ', () => {
    const { source, symbols } = readKicadSchematic(sheet(`${THREE} ${wire(10.16, 16.51, 20.32, 16.51)}`), { title: '試し: 1' });
    const { errors, netlist } = compileCircuit(source ?? '', { cards: { ...EMPTY_CARD_TABLE, kicad: symbols } });
    expect(errors).toEqual([]);
    expect(netlist.map(({ refs }) => refs)).toContainEqual(['R1.1', 'R2.1']);
  });
});

describe('読めない物は、理由を言って断る', () => {
  test.each([
    ['EESchema Schematic File Version 4', 'KiCad 5 まで'],
    ['(kicad_pcb (version 1))', '.kicad_sch'],
    ['(kicad_sch (version 1)', '閉じていません'],
    [sheet(''), '写せる部品がありません'],
    [sheet(`(junction (at 0 0))`.repeat(SHEET_LIMITS.junctions + 1)), '多すぎます'],
  ])('%#', (text, message) => {
    const { source, errors } = readKicadSchematic(text);
    expect(source).toBeNull();
    expect(errors[0]?.message).toContain(message);
  });

  test('写さない物は数を言う', () => {
    const { notices } = readKicadSchematic(sheet(`${THREE} (sheet (at 0 0)) (text "a" (at 0 0 0)) (text "b" (at 0 0 0))`));
    expect(notices.map(({ message }) => message)).toEqual(['子のシートは写しません (1 個)', '注釈の字は写しません (2 個)']);
  });

  test('ファイルに無い記号は、部品の名前を言う', () => {
    expect(readKicadSchematic(sheet(`${THREE} ${part('Mine:None', 'U9', 'x', 40, 20)}`)).notices[0]?.message).toContain('部品 U9 の記号 Mine:None を読めない');
  });
});

describe('他人の書いたファイル', () => {
  const EVIL = 'x\\n```\\n\\n<img src=x>\\n\\n```circuit';
  const linesOf = (body: string, library?: string): readonly string[] =>
    (readKicadSchematic(sheet(body, 20250114, library)).source ?? '').split('\n');

  test.each([
    ['部品の名前', part('Mine:R2', EVIL, '1k', 10.16, 20.32), LIBRARY],
    ['値', part('Mine:R2', 'R1', EVIL, 10.16, 20.32), LIBRARY],
    ['名札', `${THREE} (label "${EVIL}" (at 10.16 16.51 0))`, LIBRARY],
    ['ピンの番号', `${THREE} ${wire(10.16, 16.51, 30.48, 16.51)}`, LIBRARY.replace('(number "1")', `(number "${EVIL}")`)],
    ['計算の欄', part('Simulation_SPICE:VSIN', 'V1', '1', 10.16, 20.32, property('Sim.Params', `ac=\\"${EVIL}\\" f=1k`)), LIBRARY.replaceAll('Mine:R2', 'Simulation_SPICE:VSIN').replaceAll('"R2_', '"VSIN_')],
  ])('%s に改行とフェンスの印があっても、フェンスの外へ書けない', (_name, body, library) => {
    const lines = linesOf(body, library);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.filter((line) => /^\s*(```|<)/.test(line))).toEqual([]);
    expect(lines.filter((line) => /^\S/.test(line) && !/^(parts|wires|spice|style):$/.test(line)).filter(Boolean)).toEqual([]);
  });

  test.each(['constructor', '__proto__', 'toString'])('部品の名前が %s でも落ちない', (name) => {
    expect(sourceOf(part('Mine:R2', name, '1k', 10.16, 20.32))).toContain(`${name}: kicad`);
  });

  test('ライブラリの名前の # で、行の残りが注釈にならない', () => {
    expect(sourceOf(part('#x:R2', 'R1', '1k', 10.16, 20.32)
      .replace('(unit 1)', '(unit 1) (lib_name "Mine:R2")'))).toContain('_x/R2 1k');
  });

  const many = (count: number, make: (index: number) => string): string => Array.from({ length: count }, (_, index) => make(index)).join('\n');
  const pins = (count: number): string => many(count, (index) => pin(index + 1, 3.81));
  test.each([
    ['重ねた長い線と丸', many(4000, (index) => wire(0, 0, 9000 + index, 0)) + many(4900, (index) => dot(index + 1, 0)), LIBRARY],
    ['上限まで重ねた同じ線と丸', many(10_000, () => wire(0, 0, 9000, 0)) + many(5000, (index) => dot(index + 1, 0)), LIBRARY],
    ['長い線の上の名札とつながない印', many(4000, (index) => wire(0, 0, 9000 + index, 0)) + many(2000, (index) => `(label "A${index}" (at ${index + 1} 0 0)) (no_connect (at ${index + 1} 0))`), LIBRARY],
    ['ピンの多い記号をたくさん', many(1900, (index) => part('Mine:R2', `R${index}`, '1', index, 0)), LIBRARY.replace(pin(1, 3.81), pins(4000))],
    ['読めない電源の印のピン', many(1900, (index) => part('power:GND', `#P${index}`, 'GND', index, 0)), LIBRARY.replace('(pin power_in', `(pin) ${pins(9000)} (pin power_in`)],
    ['数の長い値', part('Mine:R2', 'R1', `${'1'.repeat(400_000)}x`, 10.16, 20.32), LIBRARY],
    ['変数の開き', part('Mine:R2', 'R1', '${'.repeat(300_000), 10.16, 20.32), LIBRARY],
    ['空白の長い値', part('Mine:R2', 'R1', `1${' '.repeat(400_000)}x`, 10.16, 20.32), LIBRARY],
  ])('%s でも、すぐに終わる', (_name, body, library) => {
    const start = performance.now();
    readKicadSchematic(sheet(body, 20250114, library));
    expect(performance.now() - start).toBeLessThan(4_000);
  });

  test('線が細かく切れすぎる図面は、つながりを数える前に断る', () => {
    const body = many(300, (index) => wire(0, 0, 900 + index, 0)) + many(300, (index) => dot(index + 1, 0));
    expect(readKicadSchematic(sheet(body, 20250114, LIBRARY)).errors[0]?.message).toContain('細かく切れすぎます (50000 本まで)');
  });
});
