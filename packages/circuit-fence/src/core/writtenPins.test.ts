import { applyRewrite } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { setField } from './edit/field.ts';
import { gridMap } from './edit/map.ts';
import { movePart } from './edit/move.ts';
import { movePoint } from './edit/point.ts';
import { deletePart } from './edit/remove.ts';
import { renamePart } from './edit/rename.ts';
import { duplicatePart } from './edit/insert.ts';
import { flipPart, turnPart } from './edit/turn.ts';
import { compileCircuit } from './index.ts';
import { parseAddress } from './model/address.ts';
import { parseFence } from './parser/parseFence.ts';
import { svgTextRows } from './testing/svgText.ts';
import { writeKicadSchematic } from './sch/write.ts';
import { spellPartBlock } from './write/spellPart.ts';

/** 表に無い IC のピンの名前を、マップ形式の `pins:` で書く (52 の docs/231)。基板のフェンスの `dipN` `sipN` と同じ決まり。 */

const NAMES = '[OUT, IN-, IN+, GND, NC, NC, EN, VCC]';

const fence = (part: readonly string[], ...rest: string[]): string =>
  ['parts:', '  U1:', ...part.map((line) => `    ${line}`), ...rest, ''].join('\n');

const dip8 = (pins = NAMES, ...more: string[]): readonly string[] => ['type: dip8', 'at: 6,4', ...more, `pins: ${pins}`];
const sip4 = (...more: string[]): readonly string[] => ['type: sip4', 'at: 6,4', ...more, 'pins: [GND, VCC, SCL, SDA]'];

const messages = (source: string): string => compileCircuit(source).errors.map((one) => one.message).join('\n');
const wiredTo = (part: readonly string[], pin: string): readonly string[] => {
  const result = compileCircuit(fence(part, '  R1: resistor 1,1 3,1 10k', 'wires:', `  - 3,1 |- U1.${pin}`));
  expect(result.errors, pin).toEqual([]);
  return result.netlist.find((net) => net.refs.includes('R1.2'))?.refs ?? [];
};

describe('読み取りとネットリスト', () => {
  test('wires to a pin of a dip by its written name, in either case, or by its number', () => {
    for (const pin of ['VCC', 'vcc', '8']) expect(wiredTo(dip8(), pin)).toContain('U1.VCC');
  });

  test('calls the spare NC pins by number', () => {
    expect(wiredTo(dip8(), '5')).toContain('U1.5');
    expect(messages(fence(dip8(), 'wires:', '  - 1,1 -- U1.NC'))).toMatch(/NC/);
  });

  test('says nothing about a model that is not in the table', () => {
    const { errors, notices } = compileCircuit(fence(dip8(NAMES, 'label: XYZ123')));
    expect(errors).toEqual([]);
    expect(notices).toEqual([]);
  });

  test('prefers the written names to the table of models', () => {
    expect(wiredTo(dip8('[A, B, C, D, E, F, G, H]', 'label: NE555'), '2')).toContain('U1.B');
  });

  test('names the pins of a one column header', () => {
    for (const pin of ['SDA', 'sda', '4']) expect(wiredTo(sip4(), pin)).toContain('U1.SDA');
  });

  test('takes a name with a slash, and the own number of a pin as its name', () => {
    expect(wiredTo(dip8('[/OE, 2, C, D, E, F, G, H]'), '/OE')).toContain('U1./OE');
    expect(wiredTo(dip8('[/OE, 2, C, D, E, F, G, H]'), '2')).toContain('U1.2');
  });

  test('takes the spellings of a data sheet, and keeps a name that YAML reads as a number', () => {
    const part = dip8('["RST#", 1.10, 1.1, VIN(5V), OUT*, "~OE", P1.0, "<A&B>"]');
    for (const name of ['RST#', '1.10', '1.1', 'VIN(5V)', 'OUT*', '~OE', 'P1.0', '<A&B>']) expect(wiredTo(part, name)).toContain(`U1.${name}`);
  });

  test('does not report the pins left unused', () => {
    for (const part of [dip8(), sip4()]) {
      const source = fence(part, '  R1: resistor 1,1 3,1 10k', '  G1: ground 1,1', 'wires:', '  - 3,1 |- U1.VCC');
      expect(compileCircuit(source, { erc: true }).erc.map((one) => one.message).join('\n')).not.toContain('U1');
    }
  });
});

describe('絵', () => {
  test.each(['', 'turn: r90', 'turn: r180', 'turn: r270'])('prints the names, the numbers and the label (%s)', (turn) => {
    const more = ['label: XYZ', ...(turn === '' ? [] : [turn])];
    const rows = svgTextRows(compileCircuit(fence(dip8(NAMES, ...more))).svg ?? '');
    const both = (name: string, number: number): boolean => rows.includes(`${name} ${number}`) || rows.includes(`${number} ${name}`);
    expect(rows).toContain('XYZ');
    expect([both('OUT', 1), both('NC', 5), both('NC', 6), both('VCC', 8)]).toEqual([true, true, true, true]);

    const header = svgTextRows(compileCircuit(fence(sip4(...more))).svg ?? '');
    expect(header).toContain('XYZ');
    expect(header.some((row) => row === '4 SDA' || row === 'SDA 4')).toBe(true);
  });

  test('widens the box of a header for a long name', () => {
    const widthOf = (pins: string): number => {
      const svg = compileCircuit(fence(['type: sip2', 'at: 6,4', `pins: ${pins}`])).svg ?? '';
      // 箱のパス (左下 → 右下 → …)。図全体の幅には下限があるので、箱を測る。
      const [, left, right] = / d="M([\d.]+) [\d.]+L([\d.]+) /.exec(svg) ?? [];
      return Number(right) - Number(left);
    };
    expect(widthOf('[A_PIN_NAME_OF_24_LETTERS, B]')).toBeGreaterThan(widthOf('[A, B]'));
  });

  test('puts the pins of a named header on the same rows as a plain one', () => {
    const rows = (source: string) => (gridMap(source).chips[0]?.pins ?? []).length;
    expect(rows(fence(sip4()))).toBe(rows('parts:\n  U1: sip4 6,4\n'));
  });
});

describe('断り', () => {
  test.each([
    [dip8('[A, B, C]'), /pins は 8 本ぶんの名前を書きます \(今は 3 本\)/],
    [dip8('[A, a, C, D, E, F, G, H]'), /ピンの名前 a が 2 回/],
    [dip8('[A, 1, C, D, E, F, G, H]'), /別のピンの番号 1/],
    [dip8('[A, "B C", C, D, E, F, G, H]'), /ピンの名前 .* は使えません/],
    [['type: sip4', 'at: 6,4', 'pins: [A, NC, NC, D]'], /ピンの名前 NC が 2 回/],
    [dip8('[A_PIN_NAME_OF_25_LETTERS_, 2, 3, 4, 5, 6, 7, 8]'), /24 文字まで/],
    [dip8('[電源, 2, 3, 4, 5, 6, 7, 8]'), /使えません/],
    [['type: dip8', 'at: 6,4'], /pins: \[名前, …\].*U1: dip8 番地/],
    [dip8(NAMES, 'model: NE555'), /型番は label: に/],
    [dip8(NAMES, 'turn: mirror'), /dip8 に mirror は書けません/],
    [['type: dip7', 'at: 6,4', 'pins: [A, B]'], /dip7 はありません.*dip6 \/ dip8/],
    [['type: npn', 'at: 6,4', 'pins: [A, B]'], /type: device \/ ic3 \/ dipN \/ sipN だけ/],
  ])('refuses %j', (part, expected) => {
    expect(messages(fence(part))).toMatch(expected);
  });

  test('mirrors a named header, as it mirrors a plain one', () => {
    expect(messages(fence(sip4('turn: mirror')))).toBe('');
  });

  test('still refuses a number and a repeated NC as the names of a device', () => {
    expect(messages(fence(['type: device', 'at: 6,4', 'pins: [1, B]']))).toMatch(/数字だけ/);
    expect(messages(fence(['type: device', 'at: 6,4', 'pins: [NC, NC]']))).toMatch(/2 回/);
  });
});

describe('計算', () => {
  const deckOf = (names: string) => {
    const source = fence(
      ['type: dip8', 'at: 6,4', 'label: LM358', `pins: ${names}`],
      '  V1: battery 1,1 1,8 5V', '  G1: ground 1,8', '  R1: resistor 10,2 10,8 10k',
      'wires:', '  - 1,1 -| U1.8', '  - 1,8 -| U1.4', '  - 10,2 -| U1.1', '  - U1.1 -- U1.2', '  - 1,1 -| U1.3', '  - 10,8 -- 1,8',
      'spice:', '  analysis: op',
    );
    const { spice, errors } = compileCircuit(source, { spice: true });
    expect(errors).toEqual([]);
    return { deck: spice?.deck ?? '', refused: (spice?.refused ?? []).map((one) => one.message).join('\n') };
  };

  test('uses the model of the label when the names are the writer’s own', () => {
    expect(deckOf('[OA, MA, PA, GND, PB, MB, OB, VCC]').deck).toMatch(/^X_U1 /m);
  });

  test('refuses the model when the written names sit on other pins than the table says', () => {
    const names = '[IN1-, OUT1, IN1+, V-, IN2+, IN2-, OUT2, V+]';
    for (const written of [names, names.toLowerCase()]) expect(deckOf(written).refused).toMatch(/U1.*ピンの並び.*LM358/);
  });
});

describe('KiCad への書き出し', () => {
  test('keeps the written names on the pins of the symbol', () => {
    for (const [part, names] of [[dip8('["RST#", "<A&B>", C, D, E, F, G, VCC]'), ['RST#', '<A&B>', 'VCC']], [sip4(), ['GND', 'VCC', 'SCL', 'SDA']]] as const) {
      const { text, errors } = writeKicadSchematic(fence(part));
      expect(errors).toEqual([]);
      for (const name of names) expect(text).toContain(`(name "${name}"`);
    }
  });
});

describe('書き戻しとマップの編集', () => {
  const source = fence(dip8(), '  R1: resistor 1,1 3,1 10k', 'wires:', '  - 3,1 |- U1.VCC');

  type Result = { readonly ok: boolean; readonly value?: unknown; readonly error?: { readonly message: string } };
  const after = (result: Result, from = source): string => {
    if (!result.ok) throw new Error(result.error?.message);
    const text = applyRewrite(from, result.value as { edits?: []; lines?: [] });
    expect(messages(text)).toBe('');
    return text;
  };

  test('spells the block back so that it reads the same', () => {
    for (const part of [dip8('[/OE, 2, C, D, NC, NC, G, H]', 'label: XYZ', 'turn: r90'), sip4('turn: mirror')]) {
      const before = parseFence(fence(part)).doc.parts[0]!;
      const again = parseFence(['parts:', ...spellPartBlock(before).map((line) => `  ${line}`), ''].join('\n'));
      expect(again.errors).toEqual([]);
      expect(again.doc.parts[0]).toEqual(before);
    }
  });

  test('moves the part, and moves it together with a node', () => {
    const at = source.replace('at: 6,4', 'at: 8,5');
    expect(after(movePart(source, 'U1', parseAddress('8,5')!))).toBe(at);
    expect(after(movePoint(source, parseAddress('6,4')!, parseAddress('8,5')!))).toBe(at);
  });

  test('turns, but does not flip, a dip; flips a header', () => {
    expect(after(turnPart(source, 'U1', 1))).toContain('    turn: r90');
    expect(flipPart(source, 'U1').ok).toBe(false);
    const header = fence(sip4());
    expect(after(flipPart(header, 'U1'), header)).toContain('    turn: mirror');
  });

  test('sets the label, renames the part and deletes the whole block', () => {
    expect(after(setField(source, 'U1', 'value', 'XYZ'))).toContain('    label: XYZ');
    expect(after(renamePart(source, 'U1', 'U9'))).toContain('U9.VCC');
    expect(after(deletePart(source, 'U1'))).not.toMatch(/U1|type:|pins:/);
  });

  test('refuses to copy a block', () => {
    const copied = duplicatePart(source, 'U1', 'U2');
    expect(copied.ok ? '' : copied.error.message).toMatch(/ブロックを写して/);
  });
});
