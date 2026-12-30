import { describe, expect, test } from 'vitest';
import { boardPartNames, lookupBoardPart } from '../boards.ts';
import { discreteTable, lookupDiscrete } from '../discretes.ts';
import { lookupModule, moduleTable, resolveDeviceModel } from '../modules.ts';
import { lookupGateUnits, lookupPinout, lookupPinoutNames, lookupRole, pinoutTable } from '../pinouts.ts';
import { editorWithCards } from './editor.ts';
import { checkPinNames } from './pinNames.ts';
import { readCard } from './read.ts';
import { withCards, withCardsUsed } from './scope.ts';
import { buildCardTable } from './table.ts';
import type { PartCard } from './types.ts';

/** 部品カード (52 の docs/158)。 */

const CHIP = {
  models: ['XY1234', 'XY1234N'], package: 'dip8', role: 'テスト用の 2 入力 NAND', 'role-en': 'test NAND',
  pins: ['1A', '1B', '1Y', 'GND', '2Y', '2A', '2B', 'VCC'], source: 'テストの資料 rev 1, Figure 1',
};

const cardOf = (value: unknown): PartCard => {
  const { card, issues } = readCard(value);
  expect(issues).toEqual([]);
  if (card === null) throw new Error('読めなかった');
  return card;
};

const tableOf = (...values: unknown[]) =>
  buildCardTable(values.map((value, index) => ({ card: cardOf(value), file: `card${index}.part.yaml` }))).table;

describe('readCard', () => {
  test('reads a DIP card into the chip kind', () => {
    const card = cardOf(CHIP);
    expect(card).toMatchObject({ kind: 'chip', models: ['XY1234', 'XY1234N'], package: 'dip8', roleEn: 'test NAND' });
  });

  test('refuses a card without source:, saying why it is needed', () => {
    const { card, issues } = readCard({ ...CHIP, source: undefined });
    expect(card).toBeNull();
    expect(issues).toContainEqual(expect.objectContaining({ path: ['source'], message: expect.stringContaining('確かめた資料') }));
  });

  test('refuses a pin count that does not match the package', () => {
    const { card, issues } = readCard({ ...CHIP, package: 'dip14' });
    expect(card).toBeNull();
    expect(issues.map((issue) => issue.message)).toContain('ピンの数が合いません (package: は 14 本、pins: は 8 本)');
  });

  test('refuses an unknown field instead of dropping a misspelling', () => {
    const { issues } = readCard({ ...CHIP, rolee: 'x' });
    expect(issues).toContainEqual(expect.objectContaining({ path: ['rolee'], severity: 'error' }));
  });

  test('refuses a field that belongs to another package', () => {
    const { issues } = readCard({ ...CHIP, kind: 'npn' });
    expect(issues).toContainEqual(expect.objectContaining({ path: ['kind'], message: 'kind: は package: が dip8 のカードには書けません' }));
  });

  test('refuses an unknown package with the list of what can be written', () => {
    const { issues } = readCard({ ...CHIP, package: 'qfp44' });
    expect(issues[0]?.message).toContain('dipN・sipN');
  });

  test('reads the outline of a kit with headers on both sides, and refuses an unknown hand or mouth', () => {
    const kit = {
      models: ['KIT-CN1'], package: 'sip6', pins: ['A', 'B', 'C', 'D', 'E', 'F'], role: 'k', source: 's',
      outline: { along: 22.1, across: 22.1, inset: 0.9, shift: 2.5, hand: 'right', jack: { along: 21.35, from: 2.2, to: 18.1, shift: 2.5, mouth: 'pin1' }, mark: 'RJ45' },
    };
    const { card, issues } = readCard(kit);
    expect(issues).toEqual([]);
    expect(card?.kind === 'chip' ? card.outline : undefined).toMatchObject({ shift: 2.5, hand: 'right', jack: { shift: 2.5, mouth: 'pin1' } });

    const wrong = readCard({ ...kit, outline: { ...kit.outline, hand: 'up', jack: { ...kit.outline.jack, mouth: 'side' } } });
    expect(wrong.issues.map((issue) => issue.message).join(' ')).toMatch(/outline\.hand: up.*outline\.jack\.mouth: side|outline\.jack\.mouth: side.*outline\.hand: up/);
  });

  test('accepts a look after the slash (dip28/wide)', () => {
    const pins = Array.from({ length: 28 }, (_, index) => `P${index + 1}`);
    expect(cardOf({ ...CHIP, package: 'dip28/wide', pins }).package).toBe('dip28/wide');
  });

  test('reads a three-pin card with its kind and a case name from the look', () => {
    const card = cardOf({ models: ['XN100'], package: 'transistor/to220', kind: 'npn', pins: ['B', 'C', 'E'], role: 'NPN', source: 's' });
    expect(card).toMatchObject({ kind: 'discrete', type: 'transistor', discreteKind: 'npn', case: 'TO-220' });
  });

  test('refuses a regulator kind on a transistor package', () => {
    const { card } = readCard({ models: ['XR1'], package: 'transistor', kind: 'regulator', pins: ['I', 'G', 'O'], role: 'r', source: 's' });
    expect(card).toBeNull();
  });

  test('requires view: and product: for a device', () => {
    const { card, issues } = readCard({ models: ['XM-1'], package: 'device', pins: ['VCC', 'GND'], role: 'm', source: 's' });
    expect(card).toBeNull();
    expect(issues.map((issue) => issue.path[0])).toEqual(['view', 'product']);
  });

  test('requires a lower-case type name, a chip, a row span and a USB kind for a board', () => {
    const pins = Array.from({ length: 30 }, (_, index) => `D${index}`);
    const { issues } = readCard({ models: ['Arduino-Nano'], package: 'board', pins, role: 'b', source: 's' });
    expect(issues.map((issue) => issue.path[0])).toEqual(expect.arrayContaining(['models', 'chip', 'row-span', 'usb']));
  });

  test('reads pads of a board and refuses a pad named like a header pin or an unknown run', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c' };

    const good = readCard({ ...board, pads: { names: ['SPK_P', 'SPK_N'], along: 1.5, across: 1, run: 'along' } });
    expect(good.issues).toEqual([]);
    expect(good.card).toMatchObject({ pads: { pads: ['SPK_P', 'SPK_N'], along: 1.5, across: 1, run: 'along' } });

    const bad = readCard({ ...board, pads: { names: ['IO0'], along: 1, run: 'sideways' } });
    expect(bad.card).toBeNull();
    expect(bad.issues.map((issue) => issue.path)).toEqual(expect.arrayContaining([['pads', 'names', 0], ['pads', 'run']]));
    expect(readCard({ ...board, pads: { names: ['A'] } }).issues.map((issue) => issue.path)).toContainEqual(['pads', 'along']);
  });

  test('reads the onboard parts of a board and fills their defaults', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c' };

    const good = readCard({
      ...board,
      onboard: [
        { name: 'S1', kind: 'button', along: 2, across: -1, pins: ['IO88'] },
        { name: 'LED', kind: 'led', along: 1, count: 3, step: 0.6, run: 'across', pins: ['IO1', 'IO2', 'IO3'] },
        { name: 'TF', kind: 'slot', side: 'back', along: 2.5, size: [5, 5.5] },
      ],
    });
    expect(good.issues).toEqual([]);
    expect(good.card).toMatchObject({
      onboard: [
        { name: 'S1', kind: 'button', along: 2, across: -1, side: 'front', count: 1, step: 1, run: 'along', pins: ['IO88'] },
        { name: 'LED', kind: 'led', along: 1, across: 0, side: 'front', count: 3, step: 0.6, run: 'across', pins: ['IO1', 'IO2', 'IO3'] },
        { name: 'TF', kind: 'slot', along: 2.5, across: 0, side: 'back', count: 1, size: [5, 5.5], pins: [] },
      ],
    });
  });

  test('reads the note of an onboard part, and refuses a note without pins or a long one', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c' };

    const good = readCard({ ...board, onboard: [{ name: 'BOOT', kind: 'button', along: 1, pins: ['IO2'], note: ' 起動の切り替え ' }] });
    expect(good.issues).toEqual([]);
    expect(good.card).toMatchObject({ onboard: [{ name: 'BOOT', pins: ['IO2'], note: '起動の切り替え' }] });

    const bad = readCard({
      ...board,
      onboard: [
        { name: 'A', kind: 'button', along: 1, note: 'ピンが無い' },
        { name: 'B', kind: 'button', along: 2, pins: ['IO1'], note: 'x'.repeat(121) },
        { name: 'C', kind: 'button', along: 3, pins: ['IO3'], note: '2 行\nの注' },
      ],
    });
    expect(bad.card).toBeNull();
    expect(bad.issues.map((issue) => issue.path)).toEqual(expect.arrayContaining([
      ['onboard', 0, 'note'], ['onboard', 1, 'note'], ['onboard', 2, 'note'],
    ]));
  });

  test('reads the first number of a row of LEDs, and refuses it on other kinds or past one digit', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c' };
    const good = readCard({ ...board, onboard: [{ name: 'LED', kind: 'led', along: 1, count: 6, first: 0 }] });
    expect(good.issues).toEqual([]);
    expect(good.card).toMatchObject({ onboard: [{ name: 'LED', first: 0 }] });

    // 書かなければ並びは 0 から。1 個だけの LED と first: none には番号が無い。
    const defaults = readCard({
      ...board,
      onboard: [
        { name: 'LED', kind: 'led', along: 1, count: 6 },
        { name: 'PWR', kind: 'led', along: 2 },
        { name: 'D', kind: 'led', along: 3, count: 6, first: 'none' },
      ],
    });
    expect(defaults.issues).toEqual([]);
    const firsts = defaults.card?.kind === 'board' ? defaults.card.onboard?.map((part) => part.first) : null;
    expect(firsts).toEqual([0, undefined, undefined]);
    const bad = readCard({
      ...board,
      onboard: [
        { name: 'S1', kind: 'button', along: 1, first: 0 },
        { name: 'LED', kind: 'led', along: 1, count: 6, first: 5 },
        { name: 'D', kind: 'led', along: 1, first: -1 },
      ],
    });
    expect(bad.issues.map((issue) => issue.path)).toEqual([['onboard', 0, 'first'], ['onboard', 1, 'first'], ['onboard', 2, 'first']]);
  });

  test('refuses onboard parts that clash with the header, the pads or the reserved word none', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = {
      models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c',
      pads: { names: ['SPK_P'], along: 1 },
    };

    const bad = readCard({
      ...board,
      onboard: [
        { name: 'IO0', kind: 'button', along: 1 },
        { name: 'SPK_P', kind: 'led', along: 1 },
        { name: 'none', kind: 'led', along: 1 },
        { name: 'S1', kind: 'switch', along: 1 },
        { name: 'S2', kind: 'button', along: 1, size: [1, 1] },
        { name: 'TF', kind: 'slot', along: 1 },
        { name: 'S2', kind: 'button', along: 2, side: 'under', pins: ['IO 9'] },
      ],
    });
    expect(bad.card).toBeNull();
    expect(bad.issues.map((issue) => issue.path)).toEqual(expect.arrayContaining([
      ['onboard', 0, 'name'], ['onboard', 1, 'name'], ['onboard', 2, 'name'], ['onboard', 3, 'kind'],
      ['onboard', 4, 'size'], ['onboard', 5, 'size'], ['onboard', 6, 'name'], ['onboard', 6, 'side'], ['onboard', 6, 'pins', 0],
    ]));
    expect(bad.issues.find((issue) => issue.path.join('.') === 'onboard.3.kind')?.message).toContain('button led rgb-led slot');
  });

  test('reads the overhang of a board at each end, and refuses reach-far without reach', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-fpga'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'usb-c' };

    expect(cardOf({ ...board, reach: 1, 'reach-far': 3.56 })).toMatchObject({ reach: 1, reachFar: 3.56 });
    expect(cardOf({ ...board, reach: 1.14 })).not.toHaveProperty('reachFar');

    const alone = readCard({ ...board, 'reach-far': 3.56 });
    expect(alone.card).toBeNull();
    expect(alone.issues).toContainEqual(expect.objectContaining({ path: ['reach-far'], message: expect.stringContaining('reach:') }));
  });

  test('reads the end of the USB port, near pin 1 by default, and refuses other words', () => {
    const pins = Array.from({ length: 8 }, (_, index) => `IO${index}`);
    const board = { models: ['test-mcu'], package: 'board', pins, role: 'b', source: 's', chip: 'X', 'row-span': 6, usb: 'mini-b' };

    expect(cardOf({ ...board, 'usb-end': 'far' })).toMatchObject({ usb: 'mini-b', usbFar: true });
    expect(cardOf(board)).not.toHaveProperty('usbFar');
    expect(cardOf({ ...board, 'usb-end': 'near' })).not.toHaveProperty('usbFar');

    const bad = readCard({ ...board, 'usb-end': 'left' });
    expect(bad.card).toBeNull();
    expect(bad.issues).toContainEqual(expect.objectContaining({ path: ['usb-end'], message: expect.stringContaining('far') }));
  });

  test('checks that spice nodes and ic sides name pins of the card', () => {
    const { issues } = readCard({ ...CHIP, spice: { model: 'XY', nodes: ['1A', 'OUT'] }, ic: { left: ['1A', 'Q'] } });
    expect(issues.map((issue) => issue.path)).toEqual(expect.arrayContaining([['spice', 'nodes', 1], ['ic', 'left', 1]]));
  });

  test('accepts only #rrggbb colours for look:', () => {
    const { issues } = readCard({ ...CHIP, package: 'sip8', look: { body: 'red', edge: '#000000' } });
    expect(issues[0]?.path).toEqual(['look', 'body']);
  });

  test('reads pins written as numbers as text but then refuses digits-only names', () => {
    const { issues } = readCard({ ...CHIP, pins: ['1A', '1B', '1Y', 'GND', '2Y', '2A', '2B', 5] });
    expect(issues[0]?.message).toContain('数字だけ');
  });
});

describe('checkPinNames', () => {
  test.each([
    ['IN–', 'en dash'],
    ['CARRY OUT', '空白'],
    ['1,2EN', ', があります'],
    ['5', '数字だけ'],
    ['ゲート', '使えない字'],
  ])('refuses %s', (name, word) => {
    expect(checkPinNames(['A', name])[0]?.message).toContain(word);
  });

  test('refuses two names that differ only in case, as the schematic reads them as one pin', () => {
    expect(checkPinNames(['A', 'a'])).toEqual([expect.objectContaining({ severity: 'error', path: ['pins', 1] })]);
  });

  test('notices a repeated name but lets NC and GND repeat', () => {
    expect(checkPinNames(['GAIN', 'X', 'GAIN'])).toEqual([expect.objectContaining({ severity: 'notice' })]);
    expect(checkPinNames(['NC', 'GND', 'NC', 'GND'])).toEqual([]);
  });

  test('passes every name already in the bundled tables except repeated ones', () => {
    const hard = [...pinoutTable(), ...moduleTable(), ...discreteTable()]
      .flatMap((row) => checkPinNames(row.names).filter((issue) => issue.severity === 'error').map((issue) => `${row.models[0]}: ${issue.message}`));
    expect(hard).toEqual([]);
  });
});

describe('withCards', () => {
  const table = tableOf(CHIP);

  test('makes a card visible to the lookups only while the function runs', () => {
    expect(lookupPinout('XY1234', 8)).toBeNull();
    const inside = withCards(table, () => lookupPinout('xy1234n', 8));
    expect(inside).toEqual({ model: 'XY1234', names: CHIP.pins });
    expect(lookupPinout('XY1234', 8)).toBeNull();
  });

  test('restores the outer state when the function throws', () => {
    expect(() => withCards(table, () => { throw new Error('boom'); })).toThrow('boom');
    expect(lookupPinoutNames('XY1234')).toBeNull();
  });

  test('keeps the outer table when the inner call has none', () => {
    expect(withCards(table, () => withCards(undefined, () => lookupPinoutNames('XY1234')?.model))).toBe('XY1234');
  });

  test('reports the local models that were looked up', () => {
    const { used } = withCardsUsed(table, () => [lookupPinout('XY1234N', 8), lookupPinout('NE555', 8)]);
    expect(used).toEqual(['XY1234']);
  });

  test('gives the English role from role-en and finds the gates from the names', () => {
    withCards(table, () => {
      expect(lookupRole('XY1234', 'en')).toBe('test NAND');
      expect(lookupGateUnits('XY1234')).toEqual([{ inputs: [1, 2], output: 3 }, { inputs: [6, 7], output: 5 }]);
    });
  });

  test('looks up three-pin, module and board cards', () => {
    const pins = Array.from({ length: 30 }, (_, index) => `D${index}`);
    const cards = tableOf(
      { models: ['XN100'], package: 'transistor/to92', kind: 'npn', pins: ['E', 'C', 'B'], role: 'NPN', source: 's' },
      { models: ['XM-1'], package: 'device', pins: ['VCC', 'GND', 'OUT'], role: 'm', source: 's', view: 'v', product: 'p' },
      { models: ['test-nano'], package: 'board', pins, role: 'b', source: 's', chip: 'ATmega328P', 'row-span': 6, usb: 'micro-b' },
    );
    withCards(cards, () => {
      expect(lookupDiscrete('transistor', 'XN100')).toEqual({ model: 'XN100', kind: 'npn', names: ['E', 'C', 'B'], pkg: 'TO-92' });
      expect(lookupModule('xm-1')?.roleEn).toBe('m');
      expect(resolveDeviceModel('XM-1', ['OUT'])).toEqual({ ok: true, model: 'XM-1', names: ['OUT'] });
      expect(lookupBoardPart('test-nano')).toMatchObject({ name: 'test-nano', chip: 'ATmega328P', rowSpan: 6, reach: 0.55, usb: 'micro-b' });
      expect(boardPartNames()).toContain('test-nano');
    });
    expect(boardPartNames()).not.toContain('test-nano');
  });
});

describe('buildCardTable', () => {
  test('lets the bundled table win over a card with the same model and says so', () => {
    const { table, notices } = buildCardTable([{ card: cardOf({ ...CHIP, models: ['NE555', 'XY9'] }), file: 'a.part.yaml' }]);
    expect(notices).toEqual([expect.objectContaining({ file: 'a.part.yaml', model: 'NE555' })]);
    expect(table.pinouts[0]?.models).toEqual(['XY9']);
  });

  test('lets the first file win when two cards share a model', () => {
    const { table, notices } = buildCardTable([
      { card: cardOf({ ...CHIP, role: 'b' }), file: 'b.part.yaml' },
      { card: cardOf({ ...CHIP, role: 'a' }), file: 'a.part.yaml' },
    ]);
    expect(table.pinouts.map((row) => row.role)).toEqual(['a']);
    expect(notices.map((notice) => notice.file)).toEqual(['b.part.yaml', 'b.part.yaml']);
  });

  test('marks the rows of a local card as local', () => {
    expect(tableOf(CHIP).pinouts[0]?.card).toBe('local');
  });

  test('keeps the source of a local chip card, as the three-pin and module rows do', () => {
    expect(tableOf(CHIP).pinouts[0]?.source).toBe(CHIP.source);
    const cards = tableOf(
      { models: ['XN100'], package: 'transistor/to92', kind: 'npn', pins: ['E', 'C', 'B'], role: 'NPN', source: 'データシート 1' },
      { models: ['XM-1'], package: 'device', pins: ['VCC', 'GND', 'OUT'], role: 'm', source: 'データシート 2', view: 'v', product: 'p' },
    );
    expect(cards.discretes[0]?.source).toBe('データシート 1');
    expect(cards.modules[0]?.source).toBe('データシート 2');
  });
});

describe('editorWithCards', () => {
  test('wraps every function of an editor so that it sees the cards', () => {
    const table = tableOf(CHIP);
    const editor = { language: 'bread', look: (model: string) => lookupPinoutNames(model)?.model ?? null };
    const wrapped = editorWithCards(editor as never, () => table) as unknown as typeof editor;
    expect(wrapped.language).toBe('bread');
    expect(wrapped.look('XY1234')).toBe('XY1234');
    expect(editor.look('XY1234')).toBeNull();
  });
});

describe('同梱の表 (TS の行と同梱のカード)', () => {
  test('no model is written twice across the tables a model is looked up in', () => {
    const pin = [...pinoutTable(), ...moduleTable()].flatMap((row) => row.models.map((model) => model.toUpperCase()));
    const discrete = discreteTable().flatMap((row) => row.models.map((model) => `${row.type}:${model.toUpperCase()}`));
    for (const keys of [pin, discrete]) expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  test('74LS00 now comes from a bundled card and still reads as before', () => {
    expect(pinoutTable().find((row) => row.models[0] === '74LS00')?.card).toBe('bundled');
    expect(lookupPinout('74LS00', 14)?.names[13]).toBe('VCC');
    expect(lookupRole('74LS00', 'en')).toBe(lookupRole('74HC00', 'en'));
  });
});

describe('TeX の字を通さない', () => {
  test.each(['B#', 'A~'])('refuses %s, which LaTeX would read as a TeX character', (name) => {
    expect(checkPinNames(['A', name])[0]?.message).toContain('使えない字');
  });
});

describe('ic: は全部のピンを 1 度ずつ置く', () => {
  // 回路図の `ic` の箱は全部のピンに口を作る。抜けたピンがあると TeX が止まる (手元のカードで試して踏んだ)。
  test('refuses ic: that leaves a pin out, naming the pins left out', () => {
    const { card, issues } = readCard({ ...CHIP, ic: { left: ['1A', '1B', '2A', '2B'], right: ['1Y', '2Y'], top: ['VCC'] } });
    expect(card).toBeNull();
    expect(issues).toContainEqual(expect.objectContaining({ path: ['ic'], message: expect.stringContaining('GND') }));
  });

  test('refuses ic: that places a pin twice', () => {
    const { issues } = readCard({ ...CHIP, ic: { left: ['1A', '1B', '2A', '2B', '1A'], right: ['1Y', '2Y'], top: ['VCC'], bottom: ['GND'] } });
    expect(issues).toContainEqual(expect.objectContaining({ path: ['ic'], message: expect.stringContaining('1A') }));
  });

  test('accepts ic: that places every pin once', () => {
    expect(readCard({ ...CHIP, ic: { left: ['1A', '1B', '2A', '2B'], right: ['1Y', '2Y'], top: ['VCC'], bottom: ['GND'] } }).card).not.toBeNull();
  });
});
