import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

/** KiCad の UJT の記号を、内蔵のモデルにつなぐ。数の正しさは `fence-sim` の試験が見る。記号は手で書いた物。 */

const symbol = (name: string, description: string, pins: readonly (readonly [string, string])[]): KicadSymbolText => ({
  text: `(kicad_symbol_lib (symbol "${name}" (property "Description" "${description}") (symbol "${name}_1_1" ${pins.map(([number, pin], index) =>
    `(pin passive line (at ${index * 5.08} 0 0) (length 2.54) (name "${pin}") (number "${number}"))`).join(' ')})))`,
});
const UJT = [['1', 'B2'], ['2', 'E'], ['3', 'B1']] as const;
const SYMBOLS: Record<string, KicadSymbolText> = {
  'Device/Q_NUJT_BEB': symbol('Q_NUJT_BEB', 'N-Type unijunction transistor', UJT),
  'Device/Q_PUJT_BEB': symbol('Q_PUJT_BEB', 'P-Type unijunction transistor', UJT),
  'Transistor_BJT/2N2647': symbol('2N2647', 'Unijunction Transistor', UJT),
  // 番号の並びが違っても、名前で結ぶ。
  'Transistor_BJT/2N4871': symbol('2N4871', 'Unijunction Transistor', [['1', 'E'], ['2', 'B1'], ['3', 'B2']]),
  'Transistor_BJT/2N6027': symbol('2N6027', 'Programmable Unijunction Transistor', [['1', 'A'], ['2', 'G'], ['3', 'K']]),
};

function made(written: string, wires: readonly string[] = ['Q1.E -- 1,19', 'Q1.B1 -- 2,19', 'Q1.B2 -- 3,19']) {
  const source = [
    'parts:', `  Q1: kicad 5,5 ${written}`, '  EM: port 1,19', '  G1: ground 2,19', '  BB: port 3,19',
    '  R1: resistor 1,19 2,19 1k', '  R2: resistor 3,19 2,19 1k', 'wires:', ...wires.map((wire) => `  - ${wire}`), '',
  ].join('\n');
  const { spice } = compileCircuit(source, { spice: true, cards: { ...EMPTY_CARD_TABLE, kicad: SYMBOLS } });
  const text = (list: readonly { readonly message: string }[] = []): string => list.map(({ message }) => message).join('\n');
  return { lines: (spice?.deck ?? '').split('\n'), refused: text(spice?.refused), assumed: text(spice?.assumed) };
}

test('値の型番のモデルに、足の名前 (E・B1・B2) でつなぐ', () => {
  const { lines, assumed } = made('Device/Q_NUJT_BEB 2N2646');
  expect(lines).toContain('X_Q1 EM 0 BB UJT_2N2646');
  expect(lines).toContain('.subckt UJT_2N2646 e b1 b2');
  expect(lines).toContain('.options method=gear');
  expect(assumed).toContain('自分で書いた代表値のモデル');
  expect(made('Transistor_BJT/2N2647').lines).toContain('X_Q1 EM 0 BB UJT_2N2647');
});

test('型番が無いか、知らない型番なら、標準の UJT で回すと言う', () => {
  expect(made('Device/Q_NUJT_BEB').assumed).toContain('標準の UJT (2N2646 の数)');
  const other = made('Transistor_BJT/2N4871');
  expect(other.lines).toContain('X_Q1 EM 0 BB UJT_2N2646');
  expect(other.assumed).toContain('Q1 (2N4871) は、型番のモデルが無いので');
});

test('P 型は、別の名前で向きを逆にする', () => {
  const { lines, assumed } = made('Device/Q_PUJT_BEB 2N2646');
  expect(lines).toContain('X_Q1 EM 0 BB UJT_2N2646_P');
  expect(lines).toContain('De p x EMITTER');
  expect(assumed).toContain('P 型');
});

test('PUT は UJT のモデルで代用しない', () => {
  expect(made('Transistor_BJT/2N6027', ['Q1.A -- 1,19', 'Q1.K -- 2,19', 'Q1.G -- 3,19']).refused).toContain('SPICE のモデルがありません');
  expect(made('Device/Q_NUJT_BEB 2N6027').refused).toContain('SPICE のモデルがありません');
});

test('つながっていない足を言って断る', () => {
  expect(made('Device/Q_NUJT_BEB', ['Q1.E -- 1,19', 'Q1.B1 -- 2,19']).refused).toContain('つながっていない足があります: B2');
});
