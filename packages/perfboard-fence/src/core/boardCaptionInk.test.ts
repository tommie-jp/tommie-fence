import { describe, expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';

/**
 * マイコンボードの名札は**字も縁取りも透かさない** (breadboard と同じ決め)。胴の下の穴に重なって
 * 出るので、透かすと穴が字に混ざる。小さい部品の名札は配線の上に乗るので透かしたまま。
 */
const fence = (...lines: string[]): string => ['board:', '  size: 9x7cm', 'parts:', ...lines, 'wires:', '  - v25 -- v26', ''].join('\n');

/** その字で始まる字を書いた `<text>` の開きタグ (縁取りを別の要素に分けていれば 2 つ)。 */
const textsOf = (svg: string, content: string): string[] =>
  [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)]
    .filter((match) => (match[2] ?? '').startsWith(content))
    .map((match) => match[1] ?? '');

describe('マイコンボードの名札の濃さ', () => {
  test('draws the board caption as one opaque text with an opaque halo', () => {
    const { svg, errors } = renderPerfboard(fence('  U1: pico2 v18 r180'));

    const texts = textsOf(svg, 'U1');

    expect(errors).toEqual([]);
    expect(texts).toHaveLength(1);
    expect(texts[0]).not.toContain('opacity');
    expect(texts[0]).toContain('paint-order="stroke"');
  });

  test('keeps the caption of a small part see-through', () => {
    const { svg } = renderPerfboard(fence('  R1: resistor a1 a4 10k'));

    const texts = textsOf(svg, 'R1');

    expect(texts.some((attrs) => attrs.includes('opacity="0.7"'))).toBe(true);
  });
});
