import { EMPTY_CARD_TABLE, parseSexpr } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { readKicadSchematic } from './read.ts';
import { pin, symbol } from './sheetText.testkit.ts';
import { writeKicadSchematic } from './write.ts';

const fence = (parts: readonly string[], wires: readonly string[] = [], more = ''): string =>
  `title: 試し\nparts:\n${parts.map((one) => `  ${one}\n`).join('')}${wires.length === 0 ? '' : `wires:\n${wires.map((one) => `  - ${one}\n`).join('')}`}${more}style:\n  pitch: 0.79\n`;
const TWO = ['R1: kicad 5,5 Device/R 10k', 'C1: kicad 9,5 r90 Device/C 100n', 'G1: ground 5,8', 'VCC: vcc 5,2 5V', 'out: port 9,2'];
const WIRES = ['R1.2 -- 5,8', 'R1.1 -- 5,2', 'C1.1 -- 9,2', 'C1.2 -- R1.2'];
const textOf = (source: string): string => {
  const { text, errors } = writeKicadSchematic(source, { project: 'amp' });
  if (text === null) throw new Error(errors.map(({ message }) => message).join('\n'));
  return text;
};
const netsOf = (source: string, kicad = {}): readonly string[] =>
  compileCircuit(source, { cards: { ...EMPTY_CARD_TABLE, kicad } }).netlist.map(({ refs }) => refs.filter((ref) => /^[RCUD]\d+\w?\./.test(ref)).sort().join(' ')).sort();

describe('writeKicadSchematic', () => {
  test('S 式として読め、同じ図からは同じ字が出る', () => {
    const text = textOf(fence(TWO, WIRES));
    expect(parseSexpr(text).ok).toBe(true);
    expect(textOf(fence(TWO, WIRES))).toBe(text);
    expect(text).toContain('(generator "tommie-fence")');
    expect(text).toContain('(title "試し")');
    expect(text).toContain('(reference "R1")');
  });

  test('書いた図面を読み直すと、つながりと値が同じ', () => {
    const source = fence(TWO, WIRES);
    const back = readKicadSchematic(textOf(source));
    expect(netsOf(back.source ?? '', back.symbols)).toEqual(netsOf(source));
    expect(back.source).toMatch(/R1: kicad \S+ Device\/R 10k/);
    expect(back.source).toMatch(/P5V: vcc \S+ 5V/);
  });

  test('空白と引用符のある字を、図面の外へ漏らさない', () => {
    const text = textOf(fence(['R1: kicad 5,5 Device/R "10k 1%"', 'U1: kicad 9,5 Device/D "a) (b"']));
    expect(text).toContain('"Value" "10k 1%"');
    expect(parseSexpr(text).ok).toBe(true);
  });

  test('線が 3 本集まる所に丸を打ち、2 本の角には打たない', () => {
    const three = textOf(fence(['R1: kicad 5,5 Device/R 1k', 'R2: kicad 8,5 Device/R 1k'], ['R1.1 -- 5,2 -- 8,2 -- R2.1', '6,2 -- 6,1']));
    expect(three.match(/\(junction /g)).toHaveLength(1);
    expect(textOf(fence(['R1: kicad 5,5 Device/R 1k', 'R2: kicad 8,5 Device/R 1k'], ['R1.1 -- 5,2 -- 8,2 -- R2.1'])).match(/\(junction /g)).toBeNull();
  });

  test('unused: のピンに、つながない印を付ける', () => {
    expect(textOf(fence(['R1: kicad 5,5 Device/R 1k'], [], 'unused: [R1.1]\n')).match(/\(no_connect /g)).toHaveLength(1);
  });

  test('電源の入力のピンが受けるネットにだけ、旗を 1 つ付ける', () => {
    expect(textOf(fence(TWO, WIRES)).match(/"#FLG\d+"/g)?.length).toBeGreaterThan(0);
    expect(textOf(fence(['R1: kicad 5,5 Device/R 1k', 'R2: kicad 8,5 Device/R 1k'], ['R1.1 -- R2.1']))).not.toContain('#FLG');
  });
});

describe('違う回路になるなら書かずに断る', () => {
  test.each([
    ['書けない部品', fence(['R1: resistor 1,1 3,1 1k']), 'まだ KiCad に書き出せません'],
    ['読めない行', fence(['R1: kicad 5,5 Device/NoSuch']), 'Device/NoSuch'],
    ['部品が無い', 'title: x\n', ''],
  ])('%s', (_name, source, message) => {
    const { text, errors } = writeKicadSchematic(source);
    expect(text).toBeNull();
    expect(errors[0]?.message).toContain(message);
  });

  test('重なって KiCad ではつながるピンを、名前で言う', () => {
    const { text, errors } = writeKicadSchematic(fence(['R1: kicad 5,5 Device/R 1k', 'C1: kicad 5,6.5 Device/C 1u'], []));
    expect(text).toBeNull();
    expect(errors[0]?.message).toMatch(/R1\.\S+ と C1\.\S+ は、図では別のネットですが、KiCad ではつながります/);
  });

  const cards = { ...EMPTY_CARD_TABLE, kicad: { 'Mine/Chip': { text: `(kicad_symbol_lib ${symbol('Chip', [`${pin('1', 0, 3.81)} ${pin('8', 0, -3.81, 'power_in', 'VCC', '(hide yes)')} ${pin('5', 3.81, 0, 'no_connect', 'NC')}`]).replace('Mine:', '')})` } } };
  const refusal = (parts: readonly string[], wires: readonly string[]): string => writeKicadSchematic(fence(parts, wires), { cards }).errors.map(({ message }) => message).join();
  test('線の無い隠れた電源のピンに、ほかの端が重なれば断る', () => {
    expect(refusal(['U1: kicad 5,5 Mine/Chip', 'R1: kicad 5,6.5 Device/R 1k', 'R2: kicad 9,5 Device/R 1k'], ['R1.1 -- R2.1'])).toMatch(/隠れた電源のピン.*R1/);
    expect(refusal(['U1: kicad 5,5 Mine/Chip', 'G1: ground 5,5.75'], [])).toMatch(/隠れた電源のピン.*G1/);
    expect(refusal(['U1: kicad 5,5 Mine/Chip', 'R1: kicad 9,5 Device/R 1k'], ['U1.1 -- R1.1'])).toBe('');
  });
  test('種類が「つながない」のピンに線を引いたら断る', () => {
    expect(refusal(['U1: kicad 5,5 Mine/Chip', 'R1: kicad 9,5 Device/R 1k'], ['U1.5 -- R1.1'])).toContain('「つながない」のピン');
  });
  test('名前の違う IC のユニットを、1 つの IC にまとめない', () => {
    expect(refusal(['U1A: kicad 5,5 74xx/74HC00', 'U1B: kicad 15,5 74xx/74HC02'], [])).toContain('ほかの部品と重なります');
  });

  test('写さない注釈と計算の欄を言う', () => {
    const { notices } = writeKicadSchematic(fence(['R1: kicad 5,5 Device/R 1k'], [], 'notes:\n  - text 1,1: やあ\nspice:\n  analysis: op\n'));
    expect(notices.map(({ message }) => message).join()).toMatch(/注釈は書き出しません.*spice:/);
  });
});
