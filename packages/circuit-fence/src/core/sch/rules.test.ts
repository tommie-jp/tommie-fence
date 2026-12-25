import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { busMembers } from './buses.ts';
import { distinctSymbols, partIds } from './names.ts';
import { readKicadSchematic } from './read.ts';
import { readSheet } from './readSheet.ts';
import { sheetNets } from './sheetNets.ts';
import { gridOf } from './units.ts';
import { LIBRARY, dot, label, part, pin, sheet, symbol, wire } from './sheetText.testkit.ts';

/** 読んで、フェンスとして組んだネット。 */
function read(body: string, library?: string): { readonly source: string; readonly nets: readonly string[]; readonly said: string } {
  const { source, symbols, errors, notices } = readKicadSchematic(sheet(body, library));
  if (source === null) throw new Error(errors[0]?.message);
  const made = compileCircuit(source, { cards: { ...EMPTY_CARD_TABLE, kicad: symbols } });
  expect(made.errors).toEqual([]);
  return { source, nets: made.netlist.map(({ refs }) => refs.filter((ref) => ref.includes('.')).join(' ')).filter((net) => net.includes(' ')), said: notices.map(({ message }) => message).join('\n') };
}
const PAIR = `${part('R', 'R1', '1k', 10.16, 20.32)} ${part('R', 'R2', '2k', 30.48, 20.32)}`;

// どの決まりも、KiCad 10 にネットリストを書かせて確かめた。
describe('KiCad のつながりの決まり', () => {
  const netsOf = (body: string): ReturnType<typeof sheetNets> => {
    const found = readSheet(sheet(body));
    if (!found.ok) throw new Error(found.error.message);
    return sheetNets(found.value);
  };

  test.each([
    ['線の途中のピンはつながらない', wire(0, 16.51, 20, 16.51), false],
    ['丸があればつながる', `${wire(0, 16.51, 20, 16.51)} ${dot(10.16, 16.51)}`, true],
    ['線が 1 本だけなら、ピンの上の名札はその線につながらない', `${wire(0, 16.51, 20, 16.51)} ${label('A', 10.16, 16.51)}`, false],
  ])('%s', (_name, body, wanted) => {
    const { rootOf } = netsOf(`${PAIR} ${body}`);
    expect(rootOf([10.16, 16.51]) === rootOf([0, 16.51])).toBe(wanted);
  });

  test('同じ字の名札は種類が違ってもつながり、大文字と小文字は別', () => {
    const { rootOfName, rootOf } = netsOf(`${label('A/B', 0, 0)} ${label('A{slash}B', 5, 0, 'global_label')} ${label('a/b', 9, 0)}`);
    expect(rootOf([0, 0])).toBe(rootOf([5, 0]));
    expect(rootOf([9, 0])).not.toBe(rootOfName('A/B'));
  });

  test('隠れた電源のピンは、ピンの名前のネットにつながる', () => {
    const { rootOf, rootOfName } = netsOf(part('Chip', 'U1', 'Chip', 10.16, 20.32));
    expect(rootOf([10.16, 24.13])).toBe(rootOfName('VCC'));
  });

  test('電気を出す印 (PWR_FLAG) は、名前ではつながらない', () => {
    const { rootOf } = netsOf(`${part('PWR_FLAG', '#FLG1', 'PWR_FLAG', 0, 0)} ${part('PWR_FLAG', '#FLG2', 'PWR_FLAG', 9, 0)}`);
    expect(rootOf([0, 0])).not.toBe(rootOf([9, 0]));
  });
});

describe('バス', () => {
  test('束の名札の中身', () => {
    expect(busMembers('D[1..0]')?.map(({ name }) => name)).toEqual(['D0', 'D1']);
    expect(busMembers('USB{DP DM}')?.map(({ name }) => name)).toEqual(['USB.DP', 'USB.DM']);
    expect(busMembers('~{RST}')).toBeNull();
    expect(busMembers('D[0..999999]')?.length).toBe(256);
  });

  test('1 本のバスに名札が 2 つあれば、番号の同じ線どうしをつなぐ', () => {
    const { nets, said } = read(`${PAIR} ${wire(0, 0, 50, 0, 'bus')} ${label('A[0..1]', 0, 0)} ${label('B[0..1]', 20, 0)} ${label('A1', 10.16, 16.51)} ${label('B1', 30.48, 16.51)}`);
    expect(nets).toEqual(['R1.1 R2.1']);
    expect(said).toContain('B1 は、バスの中で A1 とつながっている');
  });

  const onBus = (one: string, other: string, names: readonly [string, string], more = ''): ReturnType<typeof read> =>
    read(`${more} ${PAIR} ${wire(0, 0, 50, 0, 'bus')} ${label(one, 0, 0)} ${label(other, 20, 0)} ${label(names[0], 10.16, 16.51)} ${label(names[1], 30.48, 16.51)}`);
  test.each([
    ['束の中の番号の束', 'P{D[0..1] CLK}', 'Q{D[0..1] CLK}', ['P.D0', 'Q.D0'], ['R1.1 R2.1']],
    ['1 つだけの束', 'P{D}', 'Q{D}', ['P.D', 'Q.D'], ['R1.1 R2.1']],
    ['バスの別名', 'P{MEM}', 'Q{MEM}', ['P.D0', 'Q.D0'], ['R1.1 R2.1']],
    ['番号の束と名前の束はつながらない', 'A[0..1]', 'Q{D[0..1]}', ['A0', 'Q.D0'], []],
  ] as const)('%s', (_name, one, other, names, wanted) => {
    expect(onBus(one, other, names, '(bus_alias "MEM" (members "D[0..1]" "E"))').nets.filter((net) => net.includes(' '))).toEqual(wanted);
  });
  test('読めない束は、つながりを確かめるよう言う', () => expect(onBus('P{A{D E} C}', 'Q{A{D E} C}', ['P.C', 'Q.C']).said).toContain('中の線を読めない'));

  test('バスの上の普通の名札は、線も来ていれば効く', () => {
    expect(read(`${PAIR} ${wire(0, 0, 50, 0, 'bus')} ${wire(10.16, 16.51, 10.16, 0)} ${label('SIG', 10.16, 0)} ${label('SIG', 30.48, 16.51)}`).nets).toEqual(['R1.1 R2.1']);
  });
});

describe('部品の名前', () => {
  const named = (reference: string, unit = 1, libId = 'Mine:Two'): Parameters<typeof distinctSymbols>[0][number] =>
    ({ libId, shape: libId, at: [0, 0], angle: 0, mirror: null, unit, isAlternate: false, reference, value: '', fields: {}, excludeFromSim: false, isOnBoard: true, line: 1 });

  test('同じ名前の部品は分け、同じ記号の別のユニットは 1 つの部品のまま', () => {
    const { symbols, origins } = distinctSymbols([named('U1', 1), { ...named('U1', 2), shape: 'Two_7' }, named('U1', 1)]);
    expect(symbols.map(({ reference }) => reference)).toEqual(['U1', 'U1', 'U1_2']);
    expect(origins.get('U1_2')).toBe('U1');
  });

  test.each([['R?', 'R1'], ['12', 'X12'], ['9E1', 'X9E1'], ['true', 'Xtrue1'], ['A B', 'A_B1']])('%s は、読める ID %s に直す', (reference, wanted) => {
    expect(partIds([named(reference)]).get(reference)).toBe(wanted);
    expect(read(part('R', reference, '1k', 10.16, 20.32)).source).toContain(`${wanted}: kicad`);
  });

  test.each(['NULL', 'true', '9E1'])('名札 %s は、YAML の語と読まれない名前にする', (text) => {
    expect(read(`${part('R', 'R1', '1k', 10.16, 20.32)} ${label(text, 10.16, 16.51)}`).source).toContain(`N${text}: port`);
  });

  test('番号を付けて分けた名前も、ID の長さに収める', () => {
    const long = 'A'.repeat(32);
    const { said } = read(`${PAIR} ${label(`${long.slice(1)}/`, 10.16, 16.51)} ${label(`${long.slice(1)}#`, 30.48, 16.51)}`);
    expect(said).not.toContain('読めない所');
  });

  test('シートごとに付けた名前を、欄の名前より先に使う', () => {
    const more = '(unit 1) (instances (project "a" (path "/other" (reference "R7") (unit 1)) (path "/root" (reference "R9") (unit 1))))';
    expect(read(part('R', 'R1', '1k', 10.16, 20.32, more)).source).toContain('R9: kicad');
  });
});

describe('写さない物を言い、つながりは変えない', () => {
  test('旗だけへの線は外し、旗だけに付いた名札も外す', () => {
    const { source, said } = read(`${PAIR} ${wire(10.16, 16.51, 30.48, 16.51)} ${wire(20.32, 16.51, 20.32, 10.16)} ${dot(20.32, 16.51)} ${part('PWR_FLAG', '#FLG1', 'PWR_FLAG', 20.32, 10.16)}
      ${label('LONE', 50, 50)} ${part('PWR_FLAG', '#FLG2', 'PWR_FLAG', 50, 50)}`);
    expect(source).toContain('- R1.1 -- R2.1');
    expect(source).not.toContain('LONE');
    expect(said).toContain('PWR_FLAG');
  });

  test('線の途中に置いただけの電源の印は写さない', () => {
    const { source, said } = read(`${PAIR} ${wire(10.16, 16.51, 30.48, 16.51)} ${part('GND', '#PWR1', 'GND', 20.32, 16.51)}`);
    expect(source).not.toContain('ground');
    expect(said).toContain('どこにもつながっていない');
  });

  test('線の来た隠れた電源のピンには、同じ名前の端子を添える', () => {
    const chips = [10.16, 30.48].map((x, index) => part('Chip', `U${index + 1}`, 'Chip', x, 20.32)).join(' ');
    expect(read(`${chips} ${wire(10.16, 24.13, 10.16, 30.48)} ${wire(30.48, 24.13, 30.48, 30.48)}`).nets).toEqual(['U1.VCC U2.VCC']);
    expect(read(chips).said).toContain('隠れた電源のピン U1.8 U2.8');
  });

  test('同じ番号のピンが中でつながる記号は、図では切れることを言う', () => {
    const library = `${LIBRARY} ${symbol('Jump', [`${pin('1', 0, 3.81)} ${pin('1', 0, -3.81, 'passive', 'A2')}`], '(duplicate_pin_numbers_are_jumpers yes)')}`;
    const { said } = read(`${part('Jump', 'J1', 'J', 10.16, 20.32)} ${part('R', 'R2', '1k', 30.48, 20.32)} ${wire(10.16, 16.51, 30.48, 16.51)} ${wire(10.16, 24.13, 30.48, 24.13)}`, library);
    expect(said).toContain('KiCad の図面ではつながっていますが、図では切れます');
  });

  test('並べたピンが中でつながる記号も、図では切れることを言う', () => {
    const library = `${LIBRARY} ${symbol('Pair', [`${pin('1', 0, 3.81)} ${pin('2', 0, -3.81)}`], '(jumper_pin_groups ("1" "2"))')}`;
    const { said } = read(`${part('Pair', 'J1', 'J', 10.16, 20.32)} ${part('R', 'R2', '1k', 30.48, 20.32)} ${wire(10.16, 16.51, 30.48, 16.51)} ${wire(10.16, 24.13, 30.48, 24.13)}`, library);
    expect(said).toContain('KiCad の図面ではつながっていますが、図では切れます');
  });

  test('種類が「つながない」のピンに来た線は、ピンにつながずに言う', () => {
    const library = `${LIBRARY} ${symbol('Shut', [`${pin('1', 0, 3.81, 'no_connect')} ${pin('2', 0, -3.81)}`])}`;
    const { nets, said } = read(`${part('Shut', 'U1', 'S', 20.32, 20.32)} ${PAIR} ${wire(10.16, 16.51, 20.32, 16.51)} ${wire(20.32, 16.51, 30.48, 16.51)}`, library);
    expect(nets).toEqual(['R1.1 R2.1']);
    expect(said).toContain('のピン U1.1 には線が来ていますが');
  });

  test('写さない初めの電圧と、計算の欄が勝った値を言う', () => {
    expect(read(part('C', 'C1', '1u ic=5', 10.16, 20.32).replace('Mine:', 'Device:'), LIBRARY.replaceAll('Mine:R"', 'Device:C"').replaceAll('"R_1_1"', '"C_1_1"')).said).toContain('(ic=) は写しません');
  });

  test('番号を行に書けないピンは、名前でつなぐ', () => {
    expect(read(`${part('Odd', 'U1', 'Odd', 10.16, 20.32)} ${part('R', 'R2', '1k', 30.48, 20.32)} ${wire(10.16, 16.51, 30.48, 16.51)}`).source).toContain('U1.P1 -- R2.1');
  });

  test('同じ場所に重なった同じ記号は、ずらして言う', () => {
    const { nets, said } = read(`${part('R', 'R1', '1k', 10.16, 20.32)} ${part('R', 'R2', '1k', 10.16, 20.32)}`);
    expect(nets).toEqual(['R1.1 R2.1', 'R1.2 R2.2']);
    expect(said).toContain('右下にずらしました');
  });

  test('基板に載せない部品と、もう 1 つの形で置いた部品を言う', () => {
    const { said } = read(part('R', 'R1', '1k', 10.16, 20.32, '(unit 1) (convert 2) (on_board no)'));
    expect(said).toContain('基板に載せない部品 R1');
    expect(said).toContain('De Morgan');
  });
});

test('大きい図面は、1 マスの長さを 2 倍・4 倍にする', () => {
  expect([400, 900, 1900].map((widest) => gridOf(widest, 96).cellMm)).toEqual([5.08, 10.16, 20.32]);
});

test('負の値の VDC は、そのまま計算できる', () => {
  const library = `${LIBRARY} ${symbol('VDC', [`${pin('1', 0, 5.08)} ${pin('2', 0, -5.08)}`]).replace('Mine:', 'Simulation_SPICE:')}`;
  const body = `${part('VDC', 'V1', '-5', 10.16, 20.32).replace('Mine:', 'Simulation_SPICE:')} ${part('R', 'R1', '1k', 30.48, 20.32)}`;
  expect(read(body, library).source).toMatch(/V1: kicad \S+ Simulation_SPICE\/VDC -5\n/);
});

test('悪意のある図面でも、読む時間が掛け算で増えない', () => {
  const many = (count: number, make: (index: number) => string): string => Array.from({ length: count }, (_, index) => make(index)).join(' ');
  const chain = `${many(4000, (index) => wire(index * 2.54, 0, (index + 1) * 2.54, 0))} ${many(200, (index) => part('PWR_FLAG', `#F${index}`, 'PWR_FLAG', 0, 0))} ${part('GND', '#P1', 'GND', 10160, 0)}`;
  const piled = many(1500, (index) => part('R', `R${index}`, '1k', 10.16, 20.32));
  const start = performance.now();
  for (const body of [chain, piled]) expect(readKicadSchematic(sheet(body)).source).not.toBeNull();
  expect(performance.now() - start).toBeLessThan(5000);
  expect(readKicadSchematic(sheet(many(5001, () => '(no_connect (at 0 0))'))).errors[0]?.message).toContain('つながない印が多すぎます');
}, 30_000);
