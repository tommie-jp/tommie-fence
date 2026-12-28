import { describe, expect, test } from 'vitest';
import { applyEdits, applyRewrite } from 'fence-kit';
import { movePart } from './edit/move.ts';
import { deletePart } from './edit/remove.ts';
import { renamePart } from './edit/rename.ts';
import { flipPart, turnPart } from './edit/turn.ts';
import { compileCircuit } from './index.ts';
import { parseFence } from './parser/parseFence.ts';

/** 部品の番地にピンを書く形と、`down2` の形 (52 の docs/223 の A3)。 */

const fence = (parts: readonly string[], wires: readonly string[] = [], more: readonly string[] = []): string =>
  [...more, 'parts:', ...parts.map((one) => `  ${one}`), ...(wires.length === 0 ? [] : ['wires:', ...wires.map((one) => `  - ${one}`)]), ''].join('\n');
const errorsOf = (source: string): string[] => compileCircuit(source).errors.map((one) => one.message);
const netsOf = (source: string): string[] => {
  expect(errorsOf(source)).toEqual([]);
  return compileCircuit(source).netlist.map((net) => [...net.refs].sort().join(' ')).sort();
};
const partOf = (source: string, id: string) => {
  const part = parseFence(source).doc.parts.find((one) => one.id === id);
  if (part?.kind !== 'two-terminal') throw new Error(`${id} が読めませんでした`);
  return part;
};

const Q1 = 'Q1: npn 5,5 2SC1815';

describe('2 端子の部品の端を、線の端で指す', () => {
  test('番地で書いたときと、同じネットリストになる', () => {
    const parts = ['R1: resistor 1,1 3,1 1k', 'D1: led 5,1 5,3 red'];
    expect(netsOf(fence(parts, ['R1.2 -- D1.A']))).toEqual(netsOf(fence(parts, ['3,1 -- 5,1'])));
    expect(netsOf(fence(parts, ['R1.2 -- D1.1']))).toEqual(netsOf(fence(parts, ['3,1 -- 5,1'])));
  });

  test('無い端には、書ける名前を言う', () => {
    expect(errorsOf(fence(['R1: resistor 1,1 3,1 1k'], ['R1.A -- 5,1']))[0]).toContain('(1 / 2)');
  });
});

describe('部品の番地にピンを書く', () => {
  test('そのピンにつながる', () => {
    const nets = netsOf(fence([Q1, 'R1: resistor Q1.C up2 1k', 'G1: ground Q1.E'], ['1,5 -- Q1.B']));
    expect(nets).toContain('Q1.collector R1.1');
    expect(nets).toContain('G1 Q1.emitter');
  });

  test('指す部品は、下に書いてあってもよい', () => {
    expect(netsOf(fence(['R1: resistor Q1.C up2 1k', Q1]))).toContain('Q1.collector R1.1');
  });

  test('2 端子の部品も、端から順につないでいける', () => {
    const chained = fence(['R1: resistor 1,1 right2 1k', 'R2: resistor R1.2 right2 2.2k', 'C1: capacitor R2.2 down2 100n']);
    expect(netsOf(chained)).toEqual(netsOf(fence(['R1: resistor 1,1 3,1 1k', 'R2: resistor 3,1 5,1 2.2k', 'C1: capacitor 5,1 5,3 100n'])));
  });

  test('pitch を変えても、ピンの先に付く', () => {
    const at = (pitch: string) => partOf(fence([Q1, 'R1: resistor Q1.C up2 1k'], [], [`style: {pitch: ${pitch}}`]), 'R1').from;
    expect(at('2').col).toBe(4);
    expect(at('1.2').row).toBeLessThan(at('2').row);
  });

  test('IC のピンも、名前と番号で指せる', () => {
    const nets = netsOf(fence(['U1: ic 5,5 NE555', 'R1: resistor U1.OUT right2 1k', 'C1: capacitor U1.5 right2 10n']));
    expect(nets).toContain('R1.1 U1.OUT');
    expect(nets).toContain('C1.1 U1.CONT');
  });

  test('多端子の部品の番地には書けない (番地は記号の中心)', () => {
    expect(errorsOf(fence([Q1, 'Q2: npn Q1.C 2SC1815']))[0]).toContain('番地の形ではありません');
  });

  test.each([
    ['無い部品', ['R1: resistor Q9.C 1,1 1k'], '部品 Q9 がありません'],
    ['無いピン', [Q1, 'R1: resistor Q1.X 1,1 1k'], 'Q1 にピン X はありません'],
    ['指し合い', ['R1: resistor R2.1 1,1 1k', 'R2: resistor R1.1 1,3 1k'], '互いのピン'],
    ['自分', ['R1: resistor R1.2 1,1 1k'], '互いのピン'],
    ['番地の外', ['Q1: npn 1,1 2SC1815', 'R1: resistor Q1.C 3,1 1k'], '右か下へ'],
  ])('%s は、理由を言って断る', (_, parts, reason) => {
    expect(errorsOf(fence(parts)).join('\n')).toContain(reason);
  });

  test('番地の名前は、今までどおり名前として読む', () => {
    expect(netsOf(fence(['R1: resistor fb 3,1 1k', 'R2: resistor fb 1,5 1k'], [], ['points: {fb: "1,1"}']))).toContain('R1.1 R2.1');
  });
});

describe('2 つめの番地を向きと長さで書く', () => {
  test.each([['up1', 2, 4], ['down1.5', 4.5, 4], ['left2', 3, 2], ['right0.25', 3, 4.25]])('%s', (step, row, col) => {
    expect(partOf(fence([`R1: resistor 5,4 ${step} 1k`]), 'R1').to).toEqual({ row, col });
  });

  test.each([['up9', '番地の外'], ['down0', '長さが 0'], ['down', '番地の形ではありません']])('%s は断る', (step, reason) => {
    expect(errorsOf(fence([`R1: resistor 5,4 ${step} 1k`]))[0]).toContain(reason);
  });

  test('1 つめには書けない', () => {
    expect(errorsOf(fence(['R1: resistor down2 5,4 1k']))).toHaveLength(1);
  });
});

describe('マップで書き換える', () => {
  const source = fence([Q1, 'R1: resistor Q1.C up2 1k', 'G1: ground Q1.E'], ['1,5 -- Q1.B']);

  test('指されている部品を動かすと、付いて行く', () => {
    const moved = movePart(source, 'Q1', { row: 7, col: 6 });
    if (!moved.ok) throw new Error(moved.error.message);
    const after = applyEdits(source, moved.value.edits);
    expect(after).toContain('R1: resistor Q1.C up2 1k');
    expect(netsOf(after)).toEqual(netsOf(source));
  });

  test('ピンで書いた部品を動かすと、番地で書き直す', () => {
    const moved = movePart(source, 'R1', { row: 4, col: 8 });
    if (!moved.ok) throw new Error(moved.error.message);
    const after = applyEdits(source, moved.value.edits);
    expect(after).toContain('R1: resistor 9,5 9,3 1k');
  });

  test('名前を変えると、番地のピンも変わる', () => {
    const renamed = renamePart(source, 'Q1', 'Q7');
    if (!renamed.ok) throw new Error(renamed.error.message);
    const after = applyEdits(source, renamed.value.edits);
    expect(after).toContain('R1: resistor Q7.C up2 1k');
    expect(after).toContain('G1: ground Q7.E');
    expect(errorsOf(after)).toEqual([]);
  });

  test('消すと、付いていた部品は今の場所に番地で残る', () => {
    const removed = deletePart(source, 'Q1');
    if (!removed.ok) throw new Error(removed.error.message);
    const after = applyRewrite(source, removed.value);
    expect(after).not.toContain('Q1');
    expect(partOf(after, 'R1').from).toEqual(partOf(source, 'R1').from);
    expect(partOf(after, 'R1').to).toEqual(partOf(source, 'R1').to);
  });

  test('裏返すと、向きと長さの端は番地になる', () => {
    const flipped = flipPart(source, 'R1');
    if (!flipped.ok) throw new Error(flipped.error.message);
    const after = applyRewrite(source, flipped.value);
    expect(partOf(after, 'R1').from).toEqual(partOf(source, 'R1').to);
    expect(partOf(after, 'R1').to).toEqual(partOf(source, 'R1').from);
  });

  test('回すと、ピンの端を軸に回る', () => {
    const turned = turnPart(source, 'R1', 1);
    if (!turned.ok) throw new Error(turned.error.message);
    expect(applyRewrite(source, turned.value)).toContain('R1: resistor Q1.C ');
  });
});

describe('1 端子の記号を名前で指した線', () => {
  const source = fence(['IN: port 1,1', 'R1: resistor 3,1 5,1 1k', 'G1: ground 7,3'], ['IN -- R1.1', 'R1.2 -| G1']);

  test('番地で書いたときと、同じネットリストになる', () => {
    expect(netsOf(source)).toEqual(netsOf(fence(['IN: port 1,1', 'R1: resistor 3,1 5,1 1k', 'G1: ground 7,3'], ['1,1 -- 3,1', '5,1 -| 7,3'])));
  });

  test('名前を変えると線の端も変わり、消すとその線も消える', () => {
    const renamed = renamePart(source, 'G1', 'G9');
    if (!renamed.ok) throw new Error(renamed.error.message);
    expect(applyEdits(source, renamed.value.edits)).toContain('- R1.2 -| G9');
    const removed = deletePart(source, 'G1');
    if (!removed.ok) throw new Error(removed.error.message);
    const after = applyRewrite(source, removed.value);
    expect(after).not.toContain('G1');
    expect(after).toContain('- IN -- R1.1');
  });
});
