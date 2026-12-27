import { EMPTY_CARD_TABLE } from 'fence-kit';
import { expect, test } from 'vitest';
import { addSymbol, applyAdded } from './addSymbol.ts';
import type { SymbolToAdd } from './addSymbol.ts';

/** 探した KiCad の記号を足す場所と字 (52 の docs/197 の段 C4)。 */

const NE555: SymbolToAdd = { ref: 'Timer/NE555P', prefix: 'U', units: 1 };
const LM358: SymbolToAdd = { ref: 'Amplifier_Operational/LM358', prefix: 'U', units: 3 };
const text = (...lines: string[]): string => lines.join('\n');

test('フェンスの外なら、カーソルの行の後ろにフェンスを 1 本作る', () => {
  expect(addSymbol('# 題\n次の行', 1, NE555, undefined)).toEqual({
    kind: 'fence', id: 'U1', lines: ['', '```circuit', 'parts:', '  U1: kicad 5,4 Timer/NE555P', '```', ''],
  });
  expect(addSymbol('', 1, LM358, undefined)).toMatchObject({ id: 'U1A', lines: ['```circuit', 'parts:', '  U1A: kicad 5,4 Amplifier_Operational/LM358', '```'] });
});

test('フェンスの中なら parts: の終わりに、空いた ID と番地で足す', () => {
  const doc = text('```circuit', 'parts:', '  U1: kicad 5,4 Timer/NE555P  # 手書き', '  U2A: kicad 9,4 Amplifier_Operational/LM358', 'wires:', '  - U1.OUT -- 6.5,4', '```');
  expect(addSymbol(doc, 3, NE555, undefined)).toEqual({
    kind: 'body', id: 'U3', fenceLine: 1, count: 5,
    body: ['parts:', '  U1: kicad 5,4 Timer/NE555P  # 手書き', '  U2A: kicad 9,4 Amplifier_Operational/LM358', '  U3: kicad 5,16 Timer/NE555P', 'wires:', '  - U1.OUT -- 6.5,4'],
  });
});

test('24 文字を超える名前の記号も、フェンスの中に足せる', () => {
  expect(addSymbol(text('```circuit', 'parts:', '  R1: resistor 1,1 3,1 1k', '```'), 2, LM358, undefined))
    .toMatchObject({ kind: 'body', id: 'U1A', body: ['parts:', '  R1: resistor 1,1 3,1 1k', '  U1A: kicad 5,4 Amplifier_Operational/LM358'] });
});

test('空のフェンスには parts: ごと足す', () => {
  expect(addSymbol(text('```circuit', '```'), 1, NE555, undefined)).toMatchObject({ kind: 'body', count: 0, body: ['parts:', '  U1: kicad 5,4 Timer/NE555P'] });
});

test('手元へ写した記号は、部品カードの表があれば足せる', () => {
  const kicad = { 'My/X1': { text: '(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (pin input line (at 0 0 0) (length 2.54) (name "A") (number "1")))))' } };
  const symbol: SymbolToAdd = { ref: 'My/X1', prefix: 'U', units: 1 };
  expect(addSymbol(text('```circuit', 'parts:', '```'), 2, symbol, { ...EMPTY_CARD_TABLE, kicad })).toMatchObject({ kind: 'body', body: ['parts:', '  U1: kicad 5,4 My/X1'] });
});

test('1 行に書いたフェンスには足さず、理由を言う', () => {
  expect(addSymbol(text('```circuit', 'parts: {R1: "resistor 1,1 3,1 1k"}', '```'), 2, NE555, undefined)).toMatchObject({ kind: 'problem', message: expect.stringContaining('フロー形式') });
});

test('答えを全文に当てると、読めるフェンスになる', () => {
  const apply = (doc: string, line: number): string => {
    const added = addSymbol(doc, line, NE555, undefined);
    if (added.kind === 'problem') throw new Error(added.message);
    return applyAdded(doc, line, added);
  };
  expect(apply('# 題\n次の行', 1)).toBe(text('# 題', '', '```circuit', 'parts:', '  U1: kicad 5,4 Timer/NE555P', '```', '', '次の行'));
  expect(apply(text('頭', '```circuit', 'parts:', '  R1: resistor 1,1 3,1 1k', '```', '尾'), 3))
    .toBe(text('頭', '```circuit', 'parts:', '  R1: resistor 1,1 3,1 1k', '  U1: kicad 5,4 Timer/NE555P', '```', '尾'));
});
