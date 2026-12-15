import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';

/**
 * 基板の名札 (`U1 Tang Nano 9K`) は**字も縁取りも透かさない**。胴の下の行の穴に重なって出るので、
 * 透かすと穴の黒が字に混ざって読めなかった (実機で「読みにくい」)。小さい部品の名札は
 * 配線の上に乗るので透かしたまま。
 */
const fence = (...lines: string[]): string => ['board: full', 'parts:', ...lines, ''].join('\n');

/** その字で始まる字を書いた `<text>` の開きタグ (縁取りを別の要素に分けていれば 2 つ)。 */
const textsOf = (svg: string, content: string): string[] =>
  [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)]
    .filter((match) => (match[2] ?? '').startsWith(content))
    .map((match) => match[1] ?? '');

describe('基板の名札の濃さ', () => {
  test('draws the board caption as one opaque text with an opaque halo', () => {
    const { svg } = renderBreadboard(fence('  U1: tang-nano-9k @ b1'));

    const texts = textsOf(svg, 'U1 ');

    expect(texts).toHaveLength(1);
    expect(texts[0]).not.toContain('opacity');
    expect(texts[0]).toContain('paint-order="stroke"');
  });

  test('keeps the caption of a small part see-through', () => {
    const { svg } = renderBreadboard(fence('  R1: resistor a40 a44 1k'));

    const texts = textsOf(svg, 'R1 ');

    expect(texts.some((attrs) => attrs.includes('opacity="0.7"'))).toBe(true);
  });
});
