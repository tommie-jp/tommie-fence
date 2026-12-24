import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';
import { parseFence } from './parser/parseFence.ts';

/** 戻りのある曲線 (`path:`)。書いた順につなぎ、同じ x を何度通ってもよい。 */

const LOOP = [
  'x: 入力 V -4..4',
  'y: 出力 V -6..6',
  'lines:',
  '  出力 V:',
  '    path:',
  '      - -4 5',
  '      - 2.5 5',
  '      - 2.5 -5',
  '      - 4 -5',
  '      - -2.5 -5',
  '      - -2.5 5',
].join('\n');

const said = (source: string): string => {
  const result = renderGraph(source);
  return [...result.errors, ...result.notices].map((one) => `${one.line}: ${one.message}`).join('\n');
};
const strokes = (svg: string): readonly string[] => [...svg.matchAll(/<polyline points="([^"]*)"/g)].map((found) => found[1] ?? '');

describe('path: — 読む', () => {
  test('keeps the points in the order written, with the same x as often as it likes', () => {
    const { doc, errors } = parseFence(LOOP);
    expect(errors).toEqual([]);
    expect(doc.lines[0]?.source).toEqual({
      kind: 'path',
      points: [{ x: -4, y: 5 }, { x: 2.5, y: 5 }, { x: 2.5, y: -5 }, { x: 4, y: -5 }, { x: -2.5, y: -5 }, { x: -2.5, y: 5 }],
    });
  });

  test('still refuses the same x twice in a plain list, and says how to write a loop', () => {
    const message = said('x: V 0..2\nlines:\n  a V:\n    - 0 1\n    - 1 2\n    - 0 3');
    expect(message).toContain('x = 0 の点が 2 つあります');
    expect(message).toContain('path: の下に書きます');
  });

  test('says the same point written twice in a row, on its line, and still draws', () => {
    const source = LOOP.replace('      - 4 -5', '      - 2.5 -5\n      - 4 -5');
    expect(said(source)).toBe('9: path: に同じ点が続けて 2 つあります (2.5 -5。書き間違いでなければ 1 つにします)');
    expect(strokes(renderGraph(source).svg)).toHaveLength(1);
  });

  test('does not mind a closed curve that ends where it started', () => {
    expect(said(`${LOOP}\n      - -4 5`)).toBe('');
  });

  test('refuses anything but a list under path:, and any other word than path', () => {
    const line = (body: string): string => said(`x: V 0..2\nlines:\n  a V:\n${body}`);
    expect(line('    loop:\n      - 0 1')).toContain('4: 線の下に書けるのは点の並び');
    expect(line('    path: x')).toContain('線の下に書けるのは点の並び');
    expect(line('    path:\n      - 0 1\n    loop:\n      - 0 1')).toContain('6: 線の下に書けるのは点の並び');
    expect(line('    0: 1')).toContain('線の下に書けるのは点の並び');
    expect(line('    {}')).toContain('線の下に書けるのは点の並び');
    expect(line('    path: []')).toContain('点の並びが空です');
    expect(line('    path:\n      - 0 1V\n      - 1kA 2')).toContain('6: 点の x が読めません');
  });

  test('keeps the limits of a list: points and labels', () => {
    const many = Array.from({ length: 1002 }, (_, index) => `      - ${index % 2} ${index}`).join('\n');
    expect(said(`x: V 0..2\nlines:\n  a V:\n    path:\n${many}`)).toContain('1001 個まで');
    const labels = Array.from({ length: 25 }, (_, index) => `      - ${index % 2} ${index}: 字`).join('\n');
    expect(said(`x: V 0..2\nlines:\n  a V:\n    path:\n${labels}`)).toContain('名札は 1 枚に 24 個');
  });
});

describe('path: — 描く', () => {
  test('joins the points in the order written', () => {
    const [points = ''] = strokes(renderGraph(LOOP).svg);
    const xs = points.split(' ').map((pair) => Number(pair.split(',')[0]));
    expect(xs).toHaveLength(6);
    // 行って (−4 → 2.5 → 2.5 → 4)、戻る (→ −2.5 → −2.5)。
    expect(Math.sign((xs[3] ?? 0) - (xs[2] ?? 0))).toBe(1);
    expect(Math.sign((xs[4] ?? 0) - (xs[3] ?? 0))).toBe(-1);
    expect(xs[1]).toBe(xs[2]);
  });

  test('cuts the line at a point a log axis cannot place, instead of joining over it', () => {
    const result = renderGraph('x: f Hz log 1..100\nlines:\n  a V:\n    path:\n      - 1 1\n      - 10 2\n      - 0 3\n      - 10 4\n      - 1 5\nnotes:\n  - mark 5\n  - peak');
    expect(strokes(result.svg)).toHaveLength(2);
    expect(result.svg).not.toMatch(/NaN|Infinity/);
    expect(result.notices.map((one) => one.message).join('\n')).toContain('x ≤ 0 の点 (1 点)');
    expect(result.readingLines.join('\n')).toContain('1.70 V / 4.30 V');
  });

  test('draws labels on the points of a path', () => {
    expect(renderGraph(LOOP.replace('- 2.5 5', '- 2.5 5: 行き')).svg).toContain('行き');
  });
});

describe('path: — 読み値', () => {
  const read = (x: string, source = LOOP): string => renderGraph(`${source}\nnotes:\n  - mark ${x}`).readingLines.at(-1) ?? '';

  test('reads every value at the mark, in the order the path passes', () => {
    expect(read('0')).toBe('0 V   5.00 V / −5.00 V');
  });

  test('reads both ends where the path runs straight up or down', () => {
    expect(read('2.5')).toContain('5.00 V / −5.00 V');
  });

  test('reads — outside the path, and one value where it passes once', () => {
    expect(read('3', LOOP.replace('      - 4 -5\n', ''))).toContain('—');
    expect(read('-3')).toContain('5.00 V');
    expect(read('-3')).not.toContain('/');
  });

  test('counts the values it does not print when a path passes many times', () => {
    const zigzag = `x: V 0..1\nlines:\n  a V:\n    path:\n${Array.from({ length: 8 }, (_, index) => `      - ${index % 2} ${index}`).join('\n')}`;
    expect(read('0.5', zigzag)).toMatch(/0\.500 V \/ 1\.50 V \/ 2\.50 V \/ 3\.50 V … \(7\)$/);
  });
});
