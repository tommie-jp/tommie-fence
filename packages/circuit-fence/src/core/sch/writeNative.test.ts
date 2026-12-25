import { bundledKicadSymbol } from 'kicad-symbols';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { buildCircuit } from '../model/circuit.ts';
import { pinPlacesOnGrid } from '../model/pinCells.ts';
import { parseFence } from '../parser/parseFence.ts';
import { PART_TYPES, lookupPartType, pinRefName } from '../parts.ts';
import { NATIVE_SYMBOLS } from './nativeSymbols.ts';
import { readSheet } from './readSheet.ts';
import { sheetNets } from './sheetNets.ts';
import { placedPins } from './placed.ts';
import { writeKicadSchematic } from './write.ts';

/** フェンスの部品を KiCad の記号に割り当てて書く所 (52 の docs/215)。 */

const fence = (parts: readonly string[], wires: readonly string[] = []): string =>
  `parts:\n${parts.map((one) => `  ${one}\n`).join('')}${wires.length === 0 ? '' : `wires:\n${wires.map((one) => `  - ${one}\n`).join('')}`}`;
const written = (source: string): ReturnType<typeof writeKicadSchematic> & { readonly text: string } => {
  const made = writeKicadSchematic(source);
  if (made.text === null) throw new Error(made.errors.map(({ message }) => message).join('\n'));
  return { ...made, text: made.text };
};

/** 書いた図面のネット (端が 2 つ以上の物)。KiCad の決まりで数える。 */
function kicadNets(text: string): readonly string[] {
  const sheet = readSheet(text);
  if (!sheet.ok) throw new Error(sheet.error.message);
  const { rootOf } = sheetNets(sheet.value);
  const nets = new Map<string, string[]>();
  for (const symbol of sheet.value.symbols) {
    const found = sheet.value.library.get(symbol.shape);
    if (found === undefined || found.isPower) continue;
    for (const { pin, at } of placedPins(found, symbol)) nets.set(rootOf(at), [...nets.get(rootOf(at)) ?? [], `${symbol.reference}.${pin.number}`]);
  }
  return [...nets.values()].filter((ends) => ends.length > 1).map((ends) => ends.sort().join(' ')).sort();
}
/** フェンスのネットを、KiCad のピンの番号で書いた物。 */
function fenceNets(source: string, refs: ReturnType<typeof writeKicadSchematic>['refs']): readonly string[] {
  return compileCircuit(source).netlist.map(({ refs: ends }) => ends.flatMap((end) => {
    const [id = '', pin = '1'] = end.split(/\.(.*)/);
    const number = refs.get(id)?.pins.get(pin);
    return number === undefined ? [] : [`${id}.${number}`];
  })).filter((ends) => ends.length > 1).map((ends) => ends.sort().join(' ')).sort();
}

describe('割り当ての極性', () => {
  const nameOf = (type: string, number: string | undefined, ref = NATIVE_SYMBOLS.get(type)?.refs[0] ?? ''): string => {
    const found = bundledKicadSymbol(ref);
    return found?.ok ? found.value.pins.find((pin) => pin.number === number)?.name ?? '?' : '??';
  };

  // 先の番地はアノードか +。KiCad のピンの名前と突き合わせる。
  test.each([
    ['diode', 'A', 'K'], ['zener', 'A', 'K'], ['schottky', 'A', 'K'], ['led', 'A', 'K'], ['photodiode', 'A', 'K'], ['varicap', 'A', 'K'], ['thyristor', 'A', 'K'],
    ['triac', 'A2', 'A1'], ['battery', '+', '-'], ['solar', '+', '-'], ['ammeter', '+', '-'], ['voltmeter', '+', '-'], ['ohmmeter', '+', '-'], ['lamp', '+', '-'], ['mic', '+', '-'],
    ['buzzer', '+', '-'], ['motor', '+', '-'],
  ])('%s の先の番地は %s、後の番地は %s', (type, from, to) => {
    const native = NATIVE_SYMBOLS.get(type);
    for (const ref of native?.refs ?? []) expect([ref, nameOf(type, native?.ends?.[0], ref), nameOf(type, native?.ends?.[1], ref)]).toEqual([ref, from, to]);
  });

  test.each([
    ['npn', { base: 'B', collector: 'C', emitter: 'E' }], ['pnp', { base: 'B', collector: 'C', emitter: 'E' }],
    ['nmos', { gate: 'G', drain: 'D', source: 'S' }], ['pmos', { gate: 'G', drain: 'D', source: 'S' }], ['nmos-d', { gate: 'G', drain: 'D', source: 'S' }], ['pmos-d', { gate: 'G', drain: 'D', source: 'S' }],
    ['njfet', { gate: 'G', drain: 'D', source: 'S' }], ['pjfet', { gate: 'G', drain: 'D', source: 'S' }], ['nigbt', { gate: 'G', collector: 'C', emitter: 'E' }],
    ['phototransistor', { collector: 'C', emitter: 'E' }], ['thyristor', { gate: 'G' }], ['triac', { gate: 'G' }],
    ['transformer', { A1: 'AA', A2: 'AB', B1: 'SB', B2: 'SA' }], ['transformer-ct', { A1: 'AA', A2: 'AB', B1: 'SB', CT: 'SC', B2: 'SA' }], ['sma', { 'pin 1': 'In', 'pin 2': 'Ext' }],
  ] as const)('%s のピンの名前が合う', (type, names) => {
    expect(Object.fromEntries(Object.entries(NATIVE_SYMBOLS.get(type)?.pins ?? {}).map(([anchor, number]) => [anchor, nameOf(type, number)]))).toEqual(names);
  });
});

describe('どの種類も、割り当てた記号でつながりが変わらない', () => {
  test.each([...NATIVE_SYMBOLS.keys()])('%s', (type) => {
    const found = lookupPartType(type);
    if (found === null) throw new Error(`${type} はフェンスに無い種類です`);
    const pins = Object.entries(found.pins ?? {});
    // 空白の入らない綴り。
    const anchors = [...new Set(pins.map(([, anchor]) => anchor))].map((anchor) => pins.find(([name, one]) => one === anchor && !name.includes(' '))?.[0] ?? anchor);
    const at = found.kind === 'two-terminal' ? '10,10 10,13' : '10,10';
    const ends = [...(found.kind === 'two-terminal' ? ['10,10', '10,13'] : found.kind === 'one-terminal' ? ['10,10'] : []), ...anchors.map((pin) => `X1.${pin}`)];
    const source = fence([`X1: ${type} ${at}`, ...ends.map((_, index) => `R${index + 1}: resistor ${3 + index * 5},20 ${3 + index * 5},22`)], ends.map((end, index) => `${end} -| ${3 + index * 5},20`));
    const made = written(source);
    expect(NATIVE_SYMBOLS.get(type)?.refs.map((ref) => ref.replace('/', ':'))).toContain(made.refs.get('X1')?.libId);
    const nets = kicadNets(made.text);
    expect(nets).toHaveLength(ends.length);
    expect(nets).toEqual(fenceNets(source, made.refs));
  });
});

describe('置き方', () => {
  test('ピンは、描いた図と同じ番地に来る', () => {
    // 5,5 に置いた ic3 の 2 番は、5 列め (1 始まり) の真下に出る。
    const sheet = readSheet(written(fence(['U1: ic3 5,5', 'R1: resistor 5,7 5,9 1k'], ['U1.2 -- 5,7'])).text);
    if (!sheet.ok) throw new Error(sheet.error.message);
    const [chip, resistor] = ['U1', 'R1'].map((id) => sheet.value.symbols.find(({ reference }) => reference === id));
    expect(chip?.at[0]).toBeCloseTo(resistor?.at[0] ?? 0, 6);
    // 2 番から R1 まで、縦の線 1 本で届く。
    expect(sheet.value.wires.every(([a, b]) => Math.abs(a[0] - b[0]) < 1e-3)).toBe(true);
  });

  test('アンテナは、ピンが番地に来て、記号が線の上に出る', () => {
    const sheet = readSheet(written(fence(['ANT: antenna 3,3', 'R1: resistor 5,3 5,5 1k'], ['3,3 -- 5,3'])).text);
    if (!sheet.ok) throw new Error(sheet.error.message);
    const antenna = sheet.value.symbols.find(({ reference }) => reference === 'ANT');
    const line = sheet.value.wires.find(([a, b]) => a[1] === b[1]);
    expect(antenna?.at[1]).toBeLessThan(line?.[0][1] ?? 0);
    // 番地から記号まで継ぐ線は要らない (横の線と、抵抗の 2 本だけ)。
    expect(sheet.value.wires).toHaveLength(3);
  });

  test('両端の間が狭ければ小さい記号、もっと狭いか斜めなら箱にする', () => {
    const { refs } = written(fence(['R1: resistor 1,1 1,2', 'R2: resistor 3,1 3,1.5', 'R3: resistor 5,1 5,1.1', 'R4: resistor 7,1 8,2']));
    expect(['R1', 'R2', 'R3', 'R4'].map((id) => refs.get(id)?.libId)).toEqual(['Device:R', 'Device:R_Small', 'tommie-fence:resistor', 'tommie-fence:resistor_2']);
  });

  test('割り当ての無い種類は、ピンの番号を持つ箱になる', () => {
    const source = fence(['U1: dip8 6,6 NE555', 'R1: resistor 2,3 2,5 1k'], ['U1.1 -| 2,5', 'U1.8 |- 2,3']);
    const { text, refs } = written(source);
    expect(refs.get('U1')?.libId).toBe('tommie-fence:dip8');
    expect(kicadNets(text)).toEqual(['R1.1 U1.8', 'R1.2 U1.1']);
    expect(text).toContain('"Value" "NE555"');
  });

  test('標準の記号のピンがほかの線に当たる図は、全部を箱にして書く', () => {
    // KiCad の電池は図より短く、ピンが線の角 (8,1) に来る。
    const source = fence(['P3: battery 7,1 10,1', 'R1: resistor 1,1 1,3 1k'], ['8,9 |- 10,1']);
    const { text, refs } = written(source);
    expect(kicadNets(text)).toEqual(fenceNets(source, refs));
    expect([...refs.values()].map(({ libId }) => libId.split(':')[0])).toEqual(['tommie-fence', 'tommie-fence']);
  });
});

describe('箱の記号のピンの番号', () => {
  const NUMBERED = Object.entries(PART_TYPES).filter(([type, { kind }]) => kind === 'multi-terminal' && !NATIVE_SYMBOLS.has(type)).map(([type]) => [type] as const);
  test.each(NUMBERED)('%s は、書ける数字の名前がそのまま実物の番号になる', (type) => {
    const found = lookupPartType(type);
    const { errors, refs } = writeKicadSchematic(fence([`U1: ${type} 20,20`]));
    // 値が要る種類 (`ic` `kicad`) は、ここでは見ない。
    if (errors.length > 0 || found === null) return;
    for (const [name, anchor] of Object.entries(found.pins ?? {})) if (/^\d+$/.test(name)) expect([name, refs.get('U1')?.pins.get(pinRefName(found, anchor))]).toEqual([name, name]);
  });

  test('7 セグの a は 7 番、6 ピンのフォトカプラのエミッタは 4 番', () => {
    expect(written(fence(['U1: seg7 6,6'])).refs.get('U1')?.pins.get('a')).toBe('7');
    expect([...written(fence(['U1: photocoupler6 6,6 4N35'])).refs.get('U1')?.pins.values() ?? []].sort()).toEqual(['1', '2', '4', '5']);
  });

  test('同じ形の箱は 1 つの記号を使い回し、数の上限まで書ける', () => {
    const many = Array.from({ length: 900 }, (_, index) => `U${index}: dip8 ${2 + (index % 30) * 3},${3 + Math.floor(index / 30) * 3}`);
    expect(written(fence(many)).text.match(/\(symbol "tommie-fence:/g)).toHaveLength(1);
  });
});

test('unused: の「つながない印」は、KiCad の記号のピンの上に置く', () => {
  const sheet = readSheet(written(`${fence(['S1: spdt 6,6'])}unused: [S1.2]\n`).text);
  if (!sheet.ok) throw new Error(sheet.error.message);
  const [symbol] = sheet.value.symbols;
  const found = sheet.value.library.get(symbol?.shape ?? '');
  const pins = symbol === undefined || found === undefined ? [] : placedPins(found, symbol).map(({ at }) => at.map((one) => one.toFixed(3)).join());
  expect(sheet.value.noConnects).toHaveLength(1);
  expect(pins).toContain(sheet.value.noConnects[0]?.map((one) => one.toFixed(3)).join());
});

describe('ほかのネットに当たる線', () => {
  const same = (source: string): string => {
    const { text, refs } = written(source);
    expect(kicadNets(text)).toEqual(fenceNets(source, refs));
    return text;
  };

  test('ピンへ折れる線の角がほかのピンに来れば、反対に折る', () => {
    // 書いたとおりに折ると、角 (5,8) が R2 の端に来る。
    const text = same(fence(['U1: ic3 5,5', 'R1: resistor 2,8 2,10 1k', 'R2: resistor 5,8 5,10 1k'], ['2,8 -| U1.2']));
    expect(kicadNets(text)).toEqual(['R1.1 U1.2']);
    expect(text).not.toContain('LINK');
  });

  test('どちらの角もほかのピンに来れば、名札でつなぐ', () => {
    expect(kicadNets(same(fence(['P4: dip8 2.5,5.5'], ['P4.1 -| P4.7'])))).toEqual(['P4.1 P4.7']);
  });

  // 7,9 -| 8,8 の角 (8,9) に丸があり、ワイパーへの線がその上を通る。
  const CROSSED = fence(['P1: potentiometer 7,9 8,9', 'R1: resistor 8,11 8,13 1k'], ['7,9 -| 8,8', '8,11 |- P1.w']);
  test('どちらに折ってもほかのネットの丸に当たれば、名札 2 つでつなぐ', () => {
    const text = same(CROSSED);
    expect(kicadNets(text)).toContain('P1.2 R1.1');
    expect(text.match(/\(label "LINK1"/g)).toHaveLength(2);
  });

  test('名札の名前は、図にある名前を避ける', () => {
    const text = same(CROSSED.replace('wires:', '  LINK1: port 1,1\nwires:'));
    expect(text.match(/\(label "LINK2"/g)).toHaveLength(2);
  });

  test('同じネットの名札は、線が何本あっても 1 つの名前にする', () => {
    const text = same(fence(['P1: potentiometer 7,9 8,9', 'R1: resistor 8,11 8,13 1k', 'R2: resistor 8,12 9,12 1k'], ['7,9 -| 8,8', '8,11 |- P1.w', '9,12 -| 8,8.5 -- P1.w']));
    expect(new Set(text.match(/"LINK\d+"/g)).size).toBeLessThanOrEqual(1);
  });

  test('IC のピンがほかのネットの番地と同じ場所にあれば、書かずに断る', () => {
    const { doc } = parseFence(fence(['U1: ic3 5,5']));
    const [part] = buildCircuit(doc).circuit.parts;
    const pin = part?.kind === 'multi-terminal' ? pinPlacesOnGrid(part, doc.style)[0] : undefined;
    const cell = `${Number(pin?.col.toFixed(4))},${Number(pin?.row.toFixed(4))}`;
    const { text, errors } = writeKicadSchematic(fence(['U1: ic3 5,5', 'R1: resistor 1,1 3,1 1k', 'R2: resistor 1,9 3,9 1k'], [`3,1 -| ${cell}`, 'U1.1 -| 3,9']));
    expect(text).toBeNull();
    expect(errors[0]?.message).toContain('KiCad ではつながります');
  });
});
