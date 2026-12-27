import { describe, expect, test } from 'vitest';
import { renamePart } from '../edit/rename.ts';
import { deletePart } from '../edit/remove.ts';
import { applyRewrite } from '../edit/shared.ts';
import { compileCircuit } from '../index.ts';

const said = (fence: string): { readonly errors: readonly string[]; readonly erc: readonly string[] } => {
  const { errors, erc } = compileCircuit(fence, { erc: true });
  return { errors: errors.map(({ message }) => message), erc: erc.map(({ message }) => message) };
};
/** Q1 の E だけを空けた図。 */
const fence = (unused: string): string => `parts:
  Q1: npn 3,3
  R1: resistor 1,1 1,3 1k
  R2: resistor 5,1 5,3 1k
wires:
  - R1.x -- 9,9
  - 1,3 -- Q1.B
  - 5,3 -- Q1.C
  - 1,1 -- 5,1
${unused}
`.replace('  - R1.x -- 9,9\n', '');

describe('使わないピン (unused:)', () => {
  test('書かなければ、空いたピンを言う', () => {
    expect(said(fence('')).erc).toEqual(['Q1 のピン E をどの配線も指していません']);
  });

  test.each(['unused: [Q1.E]', 'unused:\n  - Q1.E', 'unused: [Q1.emitter]', 'unused: [Q1.E, Q1.E]'])('%s と書いたピンは言わない', (written) => {
    expect(said(fence(written))).toEqual({ errors: [], erc: [] });
  });

  test('つながっているピンを書くと、古い印だと言う', () => {
    expect(said(fence('unused: [Q1.E, Q1.B]')).erc).toEqual(['unused: に書いた Q1.B がつながっています']);
  });

  test.each([
    ['unused: [Q1.X]', 'Q1 にピン X はありません'],
    ['unused: [Q9.E]', '部品 Q9 がありません'],
    ['unused: [Q1]', 'unused は「部品 ID.ピンの名前」で書きます (例: U1.5)'],
    ['unused: Q1.E', 'unused は `[U1.5, U1.7]` か「- U1.5」を並べたリストで書きます'],
    ['unused: [Q1.E]\nunused: [Q1.E]', 'unused が 2 度書かれています'],
    ['unused: [R1.3]', 'R1 (resistor) にピン 3 はありません (1 / 2)'],
  ])('%s は断る', (written, message) => {
    expect(said(fence(written)).errors.some((one) => one.startsWith(message))).toBe(true);
  });

  test('多端子でない部品の端は、ネットリストと同じ 1 と 2 で書く', () => {
    const source = 'parts:\n  IN: port 1,1\n  R1: resistor 3,1 5,1 1k\nwires:\n  - 1,1 -- 3,1\n';
    expect(said(source).erc).toEqual(['R1.2 はどこにもつながっていません']);
    expect(said(`${source}unused: [R1.2]\n`)).toEqual({ errors: [], erc: [] });
  });

  test('名前を替えると、書いた所も替わる', () => {
    const source = fence('unused: [Q1.E]');
    const made = renamePart(source, 'Q1', 'T7');
    if (!made.ok) throw new Error(made.error.message);
    expect(applyRewrite(source, made.value)).toContain('unused: [T7.E]');
  });

  test.each([
    ['unused: [Q1.E, R1.2]', 'unused: [R1.2]'],
    ['unused: [Q1.E]', null],
    ['unused:\n  - Q1.E\n  - R1.2', 'unused:\n  - R1.2'],
    ['unused:\n  - Q1.E', null],
  ])('部品を消すと、%s から消える', (written, left) => {
    const source = fence(written);
    const made = deletePart(source, 'Q1');
    if (!made.ok) throw new Error(made.error.message);
    const after = applyRewrite(source, made.value);
    if (left === null) expect(after).not.toContain('unused');
    else expect(after).toContain(left);
  });
});
