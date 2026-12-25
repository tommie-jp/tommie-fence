import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { setField } from './edit/field.ts';
import { compileCircuit } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { replaceValues } from './spice/replaceValues.ts';
import { spellPart } from './write/spellPart.ts';

/** KiCad の記号に添えた値 (`R1: kicad 5,3 Device/R 10k`)。 */
const fence = (part: string, more: readonly string[] = []): string => ['parts:', `  ${part}`, '  A: port 5,1', '  GND: ground 5,9', ...more, ''].join('\n');
const read = (source: string) => {
  const { svg, errors } = compileCircuit(source);
  return { svg: svg ?? '', errors: errors.map(({ message }) => message) };
};
const plain = (svg: string): string => svg.replace(/<title>.*?<\/title>/gs, '').replace(/<[^>]*>/g, ' ');

describe('KiCad の記号に添えた値', () => {
  test('参照の後ろの 2 つ目の語を値として読む。向きの語は前後どちらでもよい', () => {
    for (const line of ['R1: kicad 5,5 Device/R 10k', 'R1: kicad 5,5 Device/R r90 10k', 'R1: kicad 5,5 r90 Device/R 10k']) {
      const { doc, errors } = parseFence(fence(line));
      expect(errors, line).toEqual([]);
      expect(doc.parts[0], line).toMatchObject({ value: 'Device/R', kicadValue: '10k' });
    }
    expect(parseFence(fence('R1: kicad 5,5 Device/R')).doc.parts[0]).not.toHaveProperty('kicadValue');
  });

  test('3 つ目の語は断る', () => {
    expect(read(fence('R1: kicad 5,5 Device/R 10k 1%')).errors.join()).toContain('kicad は「種類 番地 [向き] 記号 [値]」で書きます');
  });

  test('値は、記号の種類の単位を添えて図に出す', () => {
    expect(plain(read(fence('R1: kicad 5,5 Device/R 10k')).svg)).toMatch(/10\s*kΩ/);
    expect(plain(read(fence('C1: kicad 5,5 Device/C 100n')).svg)).toMatch(/100\s*nF/);
    expect(plain(read(fence('L1: kicad 5,5 Device/L 10u')).svg)).toMatch(/10\s*µH/);
    expect(plain(read(fence('D1: kicad 5,5 Device/LED red')).svg)).toContain('red');
  });

  test('値があれば、記号の名前の代わりに値を刷る', () => {
    const shown = plain(read(fence('U1: kicad 5,5 Timer/NE555P LMC555')).svg);
    expect(shown).toContain('LMC555');
    expect(shown).not.toContain('NE555P');
    expect(plain(read(fence('U1: kicad 5,5 Timer/NE555P')).svg)).toContain('NE555P');
  });

  test('単位の決まらない素の数と、使えない字は、ほかの部品と同じに断る', () => {
    expect(read(fence('C1: kicad 5,5 Device/C 47')).errors.join()).toContain('接頭辞がありません');
    expect(read(fence('R1: kicad 5,5 Device/R 100K')).errors.join()).toContain('小文字の k');
  });

  test('行を書き戻しても、値は残る', () => {
    const [part] = parseFence(fence('R1: kicad 5,5 r90 Device/R 10k')).doc.parts;
    expect(part === undefined ? '' : spellPart(part)).toBe('R1: kicad 5,5 r90 Device/R 10k');
    const changed = setField(fence('R1: kicad 5,5 Device/R 10k'), 'R1', 'value', 'Device/C');
    expect(changed.ok).toBe(true);
  });
});

describe('値の差し替え', () => {
  test('KiCad の部品も、値を差し替えられる', () => {
    expect(replaceValues(fence('R1: kicad 5,5 Device/R 10k'), { R1: '22k' })).toEqual({ source: fence('R1: kicad 5,5 Device/R 22k'), errors: [] });
    expect(replaceValues(fence('R1: kicad 5,5 r90 Device/R'), { R1: '22k' }).source).toBe(fence('R1: kicad 5,5 r90 Device/R 22k'));
  });

  test('数の値を持たない KiCad の部品は断る', () => {
    expect(replaceValues(fence('U1: kicad 5,5 Timer/NE555P'), { U1: '22k' }).errors).toHaveLength(1);
  });
});

/** 写した記号でも同じ (単位は記号の名前から)。 */
test('手元に写した記号 (R_Small) にも、単位が付く', () => {
  const text = `(kicad_symbol_lib (symbol "R_Small" (symbol "R_Small_1_1" (pin passive line (at 0 2.54 270) (length 1) (name "") (number "1")) (pin passive line (at 0 -2.54 90) (length 1) (name "") (number "2")))))`;
  const symbols: Record<string, KicadSymbolText> = { 'Device/R_Small': { text } };
  const { svg } = compileCircuit(fence('R1: kicad 5,5 Device/R_Small 4k7'), { cards: { ...EMPTY_CARD_TABLE, kicad: symbols } });
  expect(plain(svg ?? '')).toMatch(/4\.7\s*kΩ/);
});
