import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { readKicadSchematic } from './read.ts';
import { LIBRARY, part, pin, sheet, symbol, wire } from './sheetText.testkit.ts';
import { writeKicadSchematic } from './write.ts';

const read = (names: readonly string[], library: string) => {
  const made = readKicadSchematic(sheet([
    ...names.map((name, index) => part(name, `U${index + 1}`, 'x', 25.4 * (index + 1), 25.4)),
    wire(25.4, 21.59, 50.8, 21.59),
  ].join(' '), `${LIBRARY}\n${library}`));
  const cards = { ...EMPTY_CARD_TABLE, kicad: made.symbols };
  return { ...made, cards, said: made.notices.map(({ message }) => message).join('\n'), nets: compileCircuit(made.source ?? '', { cards }).netlist.map(({ refs }) => refs) };
};
const two = `${pin('1', 0, 3.81)} ${pin('2', 0, -3.81)}`;

describe('参照に使えない字のある記号の名前', () => {
  test.each(['0402,100nF', 'JST Connector', 'C&K_OS1', '微雪RP2040', '7Seg 0.36%', 'A..B', 'X(073)'])('%s を、使える字に直して読む', (name) => {
    const { source, said, nets, cards } = read([name, 'R'], symbol(name, [two]));

    expect(said).not.toContain('読めない');
    expect(said).toContain('記号の名前');
    expect(nets).toEqual([['U1.1', 'U2.1']]);
    expect(writeKicadSchematic(source ?? '', { cards }).errors).toEqual([]);
  });

  test('直すと同じ名前になる 2 つの記号を、取り違えない', () => {
    const { symbols, nets } = read(['A,B', 'A B'], `${symbol('A,B', [two])}\n${symbol('A B', [`${pin('7', 0, 3.81)} ${pin('8', 0, -3.81)}`])}`);

    expect(Object.keys(symbols)).toHaveLength(2);
    expect(nets).toEqual([['U1.1', 'U2.7']]);
  });
});

describe('子のシート', () => {
  const child = (file: string, key = 'Sheetfile'): string => `(sheet (at 1 1) (size 5 5) (property "Sheetname" "S" (at 0 0 0)) (property "${key}" "${file}" (at 0 0 0)))`;

  test('写さないことと、次に読むファイルの名前を言う。同じファイルは 1 回だけ', () => {
    const { notices } = readKicadSchematic(sheet(`${part('R', 'R1', '1k', 25.4, 25.4)} ${child('power.kicad_sch')} ${child('sub/io.kicad_sch', 'Sheet file')} ${child('power.kicad_sch')}`));
    expect(notices.map(({ message }) => message)).toContain('子のシートは写しません (3 個)。別のファイルなので、1 つずつ読みます: 「power.kicad_sch」「sub/io.kicad_sch」');
  });

  test('長い名前や記号のある名前も、探せるようにそのまま言う', () => {
    const file = 'power supply & regulators/rev-b/buck converter 12V to 3V3 stage.kicad_sch';
    expect(readKicadSchematic(sheet(child(file))).notices.map(({ message }) => message).join('\n')).toContain(file);
  });

  test('子のシートだけの図面でも、ファイルの名前を言う', () => {
    const { source, notices } = readKicadSchematic(sheet(child('power.kicad_sch')));
    expect(source).toBeNull();
    expect(notices.map(({ message }) => message).join('\n')).toContain('power.kicad_sch');
  });
});

describe('番号の無いピン', () => {
  test('仮の番号を付けて読み、付けたことを言う', () => {
    const { source, said, nets, cards } = read(['Bare', 'R'], symbol('Bare', [`${pin('', 0, 3.81)} ${pin('', 0, -3.81)}`]));

    expect(said).toContain('番号の無いピンに、仮の番号 X1 X2');
    expect(nets).toEqual([['U1.X1', 'U2.1']]);
    expect(writeKicadSchematic(source ?? '', { cards }).errors).toEqual([]);
  });

  test('番号のあるピンはそのまま。X1 という名前のピンがあれば飛ばす', () => {
    const { nets, said } = read(['Bare', 'R'], symbol('Bare', [`${pin('', 0, 3.81)} ${pin('2', 0, -3.81, 'passive', 'X1')}`]));

    expect(said).toContain('仮の番号 X2');
    expect(nets).toEqual([['U1.X2', 'U2.1']]);
  });

  test.each([
    ['大文字と小文字だけが違う番号', pin('x1', 0, -3.81), 'U1.X2'],
    ['並べた番号の中', pin('[X1,X2]', 0, -3.81), 'U1.X3'],
  ])('%s と重ならない番号を付ける', (_, other, wanted) => {
    expect(read(['Bare', 'R'], symbol('Bare', [`${pin('', 0, 3.81)} ${other}`])).nets).toEqual([[wanted, 'U2.1']]);
    expect(read(['Bare', 'R'], symbol('Bare', [`${other} ${pin('', 0, 3.81)}`])).nets).toEqual([[wanted, 'U2.1']]);
  });

  test('番号の無いピンどうしが中でつながる記号では、つながりが分かれたことを言う', () => {
    const jumper = symbol('J', [`${pin('', 0, 3.81)} ${pin('', 0, -3.81)}`], '(duplicate_pin_numbers_are_jumpers yes)');
    const made = readKicadSchematic(sheet(`${part('J', 'U1', 'x', 25.4, 25.4)} ${part('R', 'U2', 'x', 50.8, 25.4)} ${wire(25.4, 21.59, 50.8, 21.59)} ${wire(25.4, 29.21, 50.8, 29.21)}`, `${LIBRARY}\n${jumper}`));
    expect(made.notices.map(({ message }) => message).join('\n')).toContain('KiCad の図面ではつながっていますが、図では切れます');
  });
});

describe('直した名前が、別の物の名前と重なるとき', () => {
  test.each(['PWR FLAG', 'PWR,FLAG', 'PWR_FLAG,x'])('%s は電源の旗ではないので、黙って落とさない', (name) => {
    const power = symbol(name, ['(pin power_in line (at 0 0 90) (length 0) (name "V") (number "1"))'], '(power)');
    const sign = (index: number, x: number): string => part(name, `#PWR0${index}`, '+5V', x, 21.59);
    const { source } = readKicadSchematic(sheet(`${part('R', 'R1', '1k', 25.4, 25.4)} ${part('R', 'R2', '1k', 50.8, 25.4)} ${sign(1, 25.4)} ${sign(2, 50.8)}`, `${LIBRARY}\n${power}`));
    expect(source?.match(/P5V: vcc/g)).toHaveLength(2);
    expect(read([name, 'R'], symbol(name, [two])).nets).toEqual([['U1.1', 'U2.1']]);
  });

  test('内蔵の記号と同じ名前になっても、図面の記号で描く', () => {
    const zener = symbol('D Zener', [`${pin('1', 0, 3.81, 'passive', 'A')} ${pin('2', 0, -3.81, 'passive', 'K')}`]).replace('"Mine:', '"Device:');
    const placed = part('D Zener', 'D1', 'x', 25.4, 25.4).replace('Mine:', 'Device:');
    const { symbols, notices } = readKicadSchematic(sheet(placed, zener));
    expect(Object.keys(symbols)).toEqual(['File_Device/D_Zener']);
    expect(notices.map(({ message }) => message).join('\n')).toContain('名前が重なる');
  });

  test('大文字と小文字だけが違う名前は、分けないディスクでも別のファイルになる', () => {
    const { symbols } = read(['A b', 'A B'], `${symbol('A b', [two])}\n${symbol('A B', [`${pin('7', 0, 3.81)} ${pin('8', 0, -3.81)}`])}`);
    expect(new Set(Object.keys(symbols).map((key) => key.toLowerCase())).size).toBe(2);
  });
});

describe('見出しの書き方が違う記号', () => {
  const readWith = (from: string, to: string) => {
    const library = symbol('Bare', [`${pin('1', 0, 3.81)} ${pin('2', 0, -3.81)}`]).replace(from, () => to);
    const { source, symbols, errors } = readKicadSchematic(sheet(part('Bare', 'U1', 'x', 20, 20), library));
    return { errors, said: compileCircuit(source ?? '', { cards: { ...EMPTY_CARD_TABLE, kicad: symbols } }).errors, count: Object.keys(symbols).length };
  };

  test.each([
    ['引用符が無い', '(symbol "Mine:Bare"', '(symbol Mine:Bare'],
    ['改行を挟む', '(symbol "Mine:Bare"', '(symbol\n\t"Mine:Bare"'],
    ['中の塊の名前が違う', '(symbol "Bare_1_1"', '(symbol "Old_1_1"'],
  ])('%s', (_name, from, to) => {
    expect(readWith(from, to)).toEqual({ errors: [], said: [], count: 1 });
  });
});
