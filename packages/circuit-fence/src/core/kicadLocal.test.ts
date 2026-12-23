import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from './index.ts';
import { svgTextRows } from './testing/svgText.ts';

/** 手元へ写した KiCad の記号を描く (52 の docs/197 の期 B)。記号は手で書いた物。 */

const pin = (number: string, name: string, y: number): string => `(pin input line (at -7.62 ${y} 0) (length 2.54) (name "${name}") (number "${number}"))`;
const symbol = (...pins: string[]): string =>
  `(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (rectangle (start -5.08 7.62) (end 5.08 -7.62)) ${pins.join(' ')})))`;
const TEXT = symbol(pin('1', '~{RST}', 5.08), pin('2', 'IN', 2.54), pin('3', 'IN', 0), pin('4', '', -2.54));

const compile = (kicad: Record<string, KicadSymbolText>, ...rows: string[]) =>
  compileCircuit([...rows, ''].join('\n'), { cards: { ...EMPTY_CARD_TABLE, kicad } });
const said = (result: ReturnType<typeof compile>): string => [...result.errors, ...result.notices].map((one) => one.message).join('\n');
const ROWS = ['parts:', '  U1: kicad 5,4 My/X1', '  R1: resistor 1,4 3,4 1k', '  R2: resistor 1,6 3,6 1k', 'wires:'];

describe('手元の KiCad の記号', () => {
  test('規則で直した呼び名と番号で指せ、読み替えをお知らせで言う', () => {
    const result = compile({ 'My/X1': { text: TEXT } }, ...ROWS, '  - U1.IN3 -- 3,4', '  - U1.RST |- 3,6');

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.2'))?.refs).toContain('U1.IN3');
    expect(result.netlist.find((net) => net.refs.includes('R2.2'))?.refs).toContain('U1.RST');
    expect(said(result)).toContain('U1 は KiCad の記号 My/X1 (手元の写し) で描きました (ピンの名前は KiCad のまま (データシートで未確認)、呼び名の読み替え: 2 番の IN → IN2・3 番の IN → IN3)');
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

  test('無い記号は写すコマンドを、壊れた記号は行を言って断る', () => {
    expect(said(compile({}, 'parts:', '  U1: kicad 5,4 My/X1'))).toContain('part-card vendor-kicad My/X1');
    expect(said(compile({ 'My/X1': { text: TEXT.slice(0, -2) } }, 'parts:', '  U1: kicad 5,4 My/X1'))).toContain('My/X1 を読めません: 記号 X1 の S 式が読めません (1 行目');
  });

  test('内蔵の記号は、手元に同じ参照の写しがあっても変わらない', () => {
    const rows = ['parts:', '  U1: kicad 5,4 Timer/NE555P'];
    expect(compile({ 'Timer/NE555P': { text: TEXT } }, ...rows).svg).toBe(compile({}, ...rows).svg);
  });
});
