import { applyEdits, applyLineEdits } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { deletePart } from './edit/remove.ts';
import { renamePart } from './edit/rename.ts';
import { renderPerfboard } from './index.ts';
import { spellWires } from './write/spellWire.ts';
import { parseFence } from './parser/parseFence.ts';

/** 線を 3 つ以上つなぐ書き方と、端に部品のピンを書く書き方 (52 の docs/223 の A7)。ブレッドボードと同じ形。 */

const fence = (parts: readonly string[], wires: readonly string[]): string =>
  ['board: 30x20', 'parts:', ...parts.map((one) => `  ${one}`), 'wires:', ...wires.map((one) => `  - ${one}`), ''].join('\n');
const netsOf = (source: string): string[] => {
  const { netlist, errors } = renderPerfboard(source);
  expect(errors).toEqual([]);
  return netlist.map((net) => net.refs.join(' ')).sort();
};

const PARTS = ['R1: resistor c3 c7 10k', 'R2: resistor c9 c13 1k', 'R3: resistor h3 h7 1k'];

describe('線を 3 つ以上つなぐ', () => {
  test('1 本ずつ書いたときと、同じネットリストになる', () => {
    expect(netsOf(fence(PARTS, ['c7 -- c9 -- h3 red']))).toEqual(netsOf(fence(PARTS, ['c7 -- c9 red', 'c9 -- h3 red'])));
  });

  test('機器の線から、そのままつないで書ける', () => {
    const device = ['BAT:', '  type: device', '  pins: + -'];
    expect(netsOf(fence([...PARTS, ...device], ['BAT.+ -- c3 -- h3'])))
      .toEqual(netsOf(fence([...PARTS, ...device], ['BAT.+ -- c3', 'c3 -- h3'])));
  });

  test('色は行の全部に掛かり、書き戻すと 1 行に戻る', () => {
    const { doc } = parseFence(fence(PARTS, ['c7 -- c9 -- h3 red']));
    expect(doc.wires.map((wire) => wire.color)).toEqual(['red', 'red']);
    expect(spellWires(doc.wires)).toBe('c7 -- c9 -- h3 red');
  });

  test.each(['c7 -- c9 --', 'c7 -- -- h3', 'c7 -- c9 h3 -- d3', 'c7 -- c9 -- h3 chartreuse'])('%s は断る', (wire) => {
    expect(renderPerfboard(fence(PARTS, [wire])).errors.length).toBeGreaterThan(0);
  });

  test('端を掴む的は、行の両端にだけ出す', () => {
    const { svg } = renderPerfboard(fence(PARTS, ['c7 -- c9 -- h3']), { edit: true });
    expect([...svg.matchAll(/data-end="(\w+)"/g)].map((match) => match[1])).toEqual(['from', 'to']);
  });
});

describe('端に部品のピンを書く', () => {
  const IC = ['U1: dip8 e15 NE555', ...PARTS];

  test('番号でも名前でも、そのピンの穴へ届く', () => {
    const byNumber = netsOf(fence(IC, ['U1.3 -- R1.2']));
    expect(byNumber).toEqual(netsOf(fence(IC, ['U1.OUT -- c7'])));
    // 1 番はアンカーの 3 行下 (h15)。3 番はそこから 2 つ右。
    expect(byNumber).toEqual(netsOf(fence(IC, ['h17 -- c7'])));
  });

  test('回した IC でも、ピンに付いて行く', () => {
    const refs = netsOf(fence(['U1: dip8 e18 r90 NE555', ...PARTS], ['U1.OUT -- R1.2']));
    expect(refs).toContain('U1.OUT R1.2');
  });

  test('同じ印字が何本もあるピンは、番号を付けた名前を言う', () => {
    const { errors } = renderPerfboard(fence(['U1: pico2 k5', ...PARTS], ['U1.GND -- c3']));
    expect(errors[0]?.message).toContain('GND3 / GND8');
  });

  test('極性のある部品は、極性の名前でも指せる', () => {
    const parts = ['D1: led c3 c5 red', 'R1: resistor h3 h7 1k'];
    expect(netsOf(fence(parts, ['D1.K -- R1.1']))).toEqual(netsOf(fence(parts, ['c5 -- h3'])));
  });

  test('無いピンには、あるピンの名前を返す', () => {
    const { errors } = renderPerfboard(fence(IC, ['U1.OUTPUT -- c3']));
    expect(errors[0]?.message).toContain('TRIG');
    expect(renderPerfboard(fence(IC, ['U1.9 -- c3'])).errors).toHaveLength(1);
  });

  test('部品の名前を変えると、線の端も変わる', () => {
    const source = fence(IC, ['U1.3 -- c7 -- U1.4', 'R1.1 -- h3']);
    const renamed = renamePart(source, 'U1', 'U9');
    if (!renamed.ok) throw new Error(renamed.error.message);
    const text = applyEdits(source, renamed.value.edits);
    expect(text).toContain('- U9.3 -- c7 -- U9.4');
    expect(text).toContain('- R1.1 -- h3');
  });

  test('部品を消すと、そのピンを指した線だけが一緒に消える', () => {
    const source = fence(IC, ['U1.3 -- c7', 'c3 -- h3']);
    const removed = deletePart(source, 'U1');
    if (!removed.ok) throw new Error(removed.error.message);
    const text = applyLineEdits(source, removed.value.lines);
    expect(text).not.toContain('U1');
    expect(text).toContain('- c3 -- h3');
  });
});
