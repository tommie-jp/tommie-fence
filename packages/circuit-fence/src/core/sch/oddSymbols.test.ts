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
    expect(notices.map(({ message }) => message)).toContain('子のシートは写しません (3 個)。別のファイルなので、1 つずつ読みます: power.kicad_sch、sub/io.kicad_sch');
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

    expect(said).toContain('番号の無いピンに、仮の番号 X1〜X2');
    expect(nets).toEqual([['U1.X1', 'U2.1']]);
    expect(writeKicadSchematic(source ?? '', { cards }).errors).toEqual([]);
  });

  test('番号のあるピンはそのまま。X1 という名前のピンがあれば、ほかの字で始める', () => {
    const { nets, said } = read(['Bare', 'R'], symbol('Bare', [`${pin('', 0, 3.81)} ${pin('2', 0, -3.81, 'passive', 'X1')}`]));

    expect(said).toContain('仮の番号 NP1');
    expect(nets).toEqual([['U1.NP1', 'U2.1']]);
  });
});
