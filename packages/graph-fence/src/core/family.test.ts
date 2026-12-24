import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';

/** 曲線群 — `lines:` が 8 本を越えたときの色と読み値の表。 */

const graph = (lines: readonly string[], rest: readonly string[] = []): string =>
  ['x: V 0..10', 'lines:', ...lines.map((line) => `  ${line}`), ...rest].join('\n');
const family = (count: number, unit = 'mA'): readonly string[] => Array.from({ length: count }, (_, index) => `I${index + 1} ${unit}: ${index + 1}*x`);
const strokes = (svg: string): readonly string[] => [...svg.matchAll(/<polyline [^>]*stroke="(#[0-9a-f]{6})"/g)].map((found) => found[1] ?? '');
/** 明るさ (0〜765)。 */
const light = (color: string): number => [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(color.slice(at, at + 2), 16), 0);

describe('曲線群の色', () => {
  test('keeps the four colors in order up to 8 lines', () => {
    const colors = strokes(renderGraph(graph(family(8))).svg);
    expect(colors.slice(0, 4)).toEqual(['#b07d00', '#1f6fb5', '#2e8b3e', '#b0368f']);
    expect(colors.slice(4)).toEqual(colors.slice(0, 4));
  });

  test('shades 24 lines from light to dark in the order written, all different', () => {
    const result = renderGraph(graph(family(24)));
    expect(result.errors).toEqual([]);
    const colors = strokes(result.svg);
    expect(new Set(colors).size).toBe(24);
    expect([colors[0], colors[23]]).toEqual(['#4f94cf', '#0a2a4a']);
    const lights = colors.map(light);
    expect(lights).toEqual([...lights].sort((a, b) => b - a));
  });

  test('gets brighter on the dark theme and darker in mono', () => {
    const dark = strokes(renderGraph(graph(family(9), ['style: dark'])).svg);
    expect(light(dark[8] ?? '')).toBeGreaterThan(light(dark[0] ?? ''));
    const mono = strokes(renderGraph(graph(family(9), ['style: mono'])).svg);
    expect(light(mono[8] ?? '')).toBeLessThan(light(mono[0] ?? ''));
  });

  test('gives lines of one name one shade, in whichever panel they are', () => {
    const colors = strokes(renderGraph(graph([...family(5, 'dB'), ...family(5, 'deg')])).svg);
    expect(colors.slice(5)).toEqual(colors.slice(0, 5));
    expect(new Set(colors).size).toBe(5);
  });

  test('leaves a line named in colors: out of the shades', () => {
    const colors = strokes(renderGraph(graph([...family(9), '負荷線 mA: 10-x'], ['colors:', '  負荷線 mA: red'])).svg);
    expect(colors[9]).toBe('#c0392b');
    expect(colors[8]).toBe('#0a2a4a');
  });

  test('shades a measured column like the line it matches, and does not count columns as lines', () => {
    const data = (): string => 'x (V),I9 (mA)\n5,45\n';
    expect(renderGraph(graph(family(9), ['data: m.csv']), { data }).svg).toMatch(/<circle[^>]*stroke="#0a2a4a"/);
    const eight = renderGraph(graph(family(8), ['data: m.csv']), { data }).svg;
    expect(strokes(eight)[0]).toBe('#b07d00');
  });
});

describe('曲線群の読み値', () => {
  const NOTES = ['notes:', '  - mark 1', '  - mark 2'];

  test('writes one row for each line past 8 lines', () => {
    const { readings, readingLines } = renderGraph(graph(family(9), NOTES));
    expect(readings.markRows[0]).toEqual(['x', '1.00 V', '2.00 V']);
    expect(readings.markRows[9]).toEqual(['I9', '9.00 mA', '18.0 mA']);
    expect(readingLines).toHaveLength(1 + 10);
  });

  test('writes one row for each mark up to 8 lines, and nothing without a mark', () => {
    const { readings } = renderGraph(graph(family(8), NOTES));
    expect(readings.markRows).toHaveLength(3);
    expect(readings.markRows[1]?.[0]).toBe('1.00 V');
    expect(renderGraph(graph(family(9))).readings.markRows).toEqual([]);
  });
});
