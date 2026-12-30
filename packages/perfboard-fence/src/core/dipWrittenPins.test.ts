import { applyEdits, applyLineEdits } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { createPerfboardEditor } from './edit/fenceEditor.ts';
import { renderPerfboard } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { writeFence } from './write/writeFence.ts';

/** 表に無い IC のピンの名前を、入れ子の `pins:` で書く (52 の docs/231)。ブレッドボードの `dipN` と同じ決まり。 */

const NAMES = '[OUT, IN-, IN+, GND, NC, NC, EN, VCC]';

const fence = (part: readonly string[], ...rest: string[]): string =>
  ['board: 20x12', 'parts:', '  U1:', ...part.map((line) => `    ${line}`), ...rest, ''].join('\n');

const dip8 = (pins = NAMES, ...more: string[]): readonly string[] => ['type: dip8', 'holes: [c3]', ...more, `pins: ${pins}`];

const texts = (svg: string): string[] => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(([, text]) => text ?? '');
const refsOf = (source: string): string[] => renderPerfboard(source).netlist.flatMap((net) => net.refs);
const messages = (source: string): string => renderPerfboard(source).errors.map((one) => one.message).join('\n');

describe('読み取りとネットリスト', () => {
  test('lists the pins of a dip by the names written in pins:, and the spare NC pins by number', () => {
    const { errors, notices } = renderPerfboard(fence(dip8(NAMES, 'value: XYZ123')));

    expect(errors).toEqual([]);
    expect(notices).toEqual([]);
    expect(refsOf(fence(dip8()))).toEqual(expect.arrayContaining(['U1.OUT', 'U1.IN-', 'U1.IN+', 'U1.GND', 'U1.5', 'U1.6', 'U1.EN', 'U1.VCC']));
  });

  test('wires to a pin by its written name or by its number', () => {
    const wired = (pin: string) => renderPerfboard(fence(dip8(), '  R1: resistor j10 j14', 'wires:', `  - U1.${pin} -- j10`));

    for (const pin of ['VCC', '8']) {
      const { errors, netlist } = wired(pin);
      expect(errors, pin).toEqual([]);
      expect(netlist.find((net) => net.refs.includes('R1.1'))?.refs, pin).toContain('U1.VCC');
    }
  });

  test('prefers the written names to the table of models', () => {
    const refs = refsOf(fence(dip8('[A, B, C, D, E, F, G, H]', 'value: NE555')));
    expect(refs).toEqual(expect.arrayContaining(['U1.A', 'U1.H']));
    expect(refs).not.toContain('U1.TRIG');
  });

  test('names the pins of a one column header, and takes pins: as one line', () => {
    const source = fence(['type: sip4', 'holes: c3', 'value: OLED', 'pins: GND VCC SCL SDA']);
    expect(messages(source)).toBe('');
    expect(refsOf(source)).toEqual(expect.arrayContaining(['U1.GND', 'U1.SDA']));
  });

  test('reads turn: and value: like the one line form', () => {
    const { parts } = parseFence(fence(dip8(NAMES, 'turn: r90', 'value: XYZ123'))).doc;
    const line = parseFence('board: 20x12\nparts:\n  U1: dip8 c3 r90 XYZ123\n').doc.parts[0]!;
    expect(parts[0]).toMatchObject({ type: 'dip8', holes: ['c3'], turn: line.turn, value: 'XYZ123' });
  });

  test('uses the names on an SMD adapter in the netlist', () => {
    const source = fence(['type: dip8/sop', 'holes: [c3]', `pins: ${NAMES}`]);
    expect(messages(source)).toBe('');
    expect(refsOf(source)).toContain('U1.VCC');
  });

  test('reads a flow map on one line', () => {
    const source = `board: 20x12\nparts:\n  U1: {type: dip8, holes: [c3], pins: ${NAMES}}\n`;
    expect(messages(source)).toBe('');
    expect(refsOf(source)).toContain('U1.VCC');
  });
});

describe('絵', () => {
  test('prints the written names and the numbers on the body, NC included', () => {
    for (const turn of [[], ['turn: r90']]) {
      const shown = texts(renderPerfboard(fence(dip8(NAMES, ...turn)).replace('holes: [c3]', 'holes: [e8]')).svg);
      expect(shown).toEqual(expect.arrayContaining(['OUT', 'IN+', 'NC', 'VCC', '1', '8']));
    }
  });
});

describe('断り', () => {
  test.each([
    [dip8('[A, B, C]'), /pins は 8 本ぶんの名前を書きます \(今は 3 本\)/],
    [dip8('[A, A, C, D, E, F, G, H]'), /ピン名 A が 2 回出てきます/],
    [dip8('[A, 1, C, D, E, F, G, H]'), /別のピンの番号 1/],
    [dip8('[A, "B C", C, D, E, F, G, H]'), /ピン名 .* は使えません/],
    [dip8('[A, true, C, D, E, F, G, H]'), /pins はピンの名前の並び/],
    [['type: sip4', 'holes: [c3]', 'pins: [A, NC, NC, D]'], /ピン名 NC が 2 回/],
    [dip8(NAMES, 'label: X'), /知らない項目です: label \(type \/ holes \/ value \/ pins \/ turn \/ color\)/],
    [['type: dip8', `pins: ${NAMES}`], /holes/],
    [['type: dip8', 'holes: [c3, c9]', `pins: ${NAMES}`], /holes/],
    [dip8(NAMES, 'turn: r45'), /turn/],
  ])('refuses %j', (part, expected) => {
    const { errors } = renderPerfboard(fence(part));
    expect(errors.map((one) => one.message).join('\n')).toMatch(expected);
    expect(errors[0]?.line).toBe(3);
  });

  test.each(['relay', 'resistor'])('refuses a block of any other part (%s)', (type) => {
    expect(messages(fence([`type: ${type}`, 'holes: [c3]', 'pins: [A, B]']))).toMatch(/入れ子で書けるのは.*dipN・sipN だけ/);
  });

  test('takes the own number of a pin as its name', () => {
    expect(messages(fence(dip8('[A, 2, C, D, E, F, G, H]')))).toBe('');
  });
});

describe('マップの編集', () => {
  const editor = createPerfboardEditor();
  const source = fence(dip8(), '  R1: resistor j10 j14', 'wires:', '  - U1.VCC -- j10', '  - j14 -- k14');

  type Result = { readonly ok: boolean; readonly value?: { readonly edits?: readonly never[]; readonly lines?: readonly never[] }; readonly error?: { readonly message: string } };
  const after = (from: string, result: unknown): string => {
    const { ok, value, error } = result as Result;
    if (!ok) throw new Error(error?.message);
    return applyLineEdits(applyEdits(from, value?.edits ?? []), value?.lines ?? []);
  };

  test('moves the part by rewriting its hole only', () => {
    expect(after(source, editor.movePart(source, 'U1', 'd5'))).toBe(source.replace('holes: [c3]', 'holes: [d5]'));
  });

  test('does not take a pin name that looks like a hole for the hole', () => {
    const tricky = `board: 20x12\nparts:\n  U1: {type: dip8, pins: [c3, B, C, D, E, F, G, H], holes: [c3]}\n`;
    expect(after(tricky, editor.movePart(tricky, 'U1', 'd5'))).toBe(tricky.replace('holes: [c3]', 'holes: [d5]'));
  });

  test('moves the hole together with the node', () => {
    expect(after(source, editor.movePoint(source, 'c3', 'c4'))).toBe(source.replace('holes: [c3]', 'holes: [c4]'));
  });

  test.each([
    ['a list below the key', '    holes:\n      # 穴\n      - c3'],
    ['a quoted hole', '    holes: ["c3"]'],
    ['a quoted key', '    "holes": [c3]'],
  ])('moves the part and the node with %s', (_, holes) => {
    const from = `board: 20x12\nparts:\n  U1:\n    type: dip8\n${holes}\n    pins: ${NAMES}\nwires:\n  - c3 -- j10\n`;
    expect(messages(from)).toBe('');
    expect(after(from, editor.movePart(from, 'U1', 'd5'))).toBe(from.replace(/c3/, 'd5'));
    expect(after(from, editor.movePoint(from, 'c3', 'c4'))).toBe(from.replace(/c3/g, 'c4'));
  });

  test('does not move a node and leave behind a part whose hole it cannot find', () => {
    const odd = `board: 20x12\nparts:\n  U1:\n    type: dip8\n    holes: [\n      c3]\n    pins: ${NAMES}\nwires:\n  - c3 -- j10\n`;
    expect(messages(odd)).toBe('');
    expect(editor.movePoint(odd, 'c3', 'c4').ok).toBe(false);
  });

  test('does not copy a part into a flow map that runs over several lines', () => {
    const flow = `board: 20x12\nparts:\n  R1: resistor j10 j14\n  U1: {type: dip8,\n    holes: [c3], pins: ${NAMES}\n  }\n`;
    expect(editor.duplicate(flow, 'R1', 'R2').ok).toBe(false);
  });

  test('renames the part and the wires that name its pins', () => {
    expect(after(source, editor.rename(source, 'U1', 'U9'))).toBe(source.replace('U1:', 'U9:').replace('U1.VCC', 'U9.VCC'));
  });

  test('deletes the whole block', () => {
    const left = after(source, editor.deletePart(source, 'U1'));
    expect(left).toBe('board: 20x12\nparts:\n  R1: resistor j10 j14\nwires:\n  - j14 -- k14\n');
  });

  test('does not delete a flow map that runs over several lines', () => {
    const flow = `board: 20x12\nparts:\n  R1: resistor j10 j14\n  U1: {type: dip8,\n    holes: [c3], pins: ${NAMES}\n  }\n`;
    expect(editor.deletePart(flow, 'U1').ok).toBe(false);
  });

  test('adds a part below the block, not inside it', () => {
    const only = fence(dip8());
    const added = after(only, editor.addPart(only, { id: 'R1', type: 'resistor', at: ['j10', 'j14'] }));
    expect(added).toBe(`${only.trimEnd()}\n  R1: resistor j10 j14\n`);
  });

  test('refuses to turn, flip, copy or rewrite a field, and leaves the text to the writer', () => {
    for (const result of [
      editor.turn(source, 'U1', 1), editor.flip(source, 'U1'), editor.duplicate(source, 'U1', 'U2'),
      editor.setField(source, 'U1', 'value', 'X'), editor.setField(source, 'U1', 'type', 'dip8'),
    ] as Result[]) {
      expect(result.ok).toBe(false);
      expect(result.error?.message).toMatch(/手で書きます/);
    }
  });

  test('does not write the one line form over a block', () => {
    const { doc } = parseFence(source);
    expect(writeFence(source, doc, new Set([3, 4, 5, 6])).join('\n')).toBe(source);
  });
});
