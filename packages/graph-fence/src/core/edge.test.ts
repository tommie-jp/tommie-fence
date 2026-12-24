import { describe, expect, test } from 'vitest';
import { renderGraph } from './index.ts';

/** 枠の縁。**点列と道は、点の間の直線を縁で切って、縁まで描く** (縁に沿って這わせはしない)。 */

const FRAME = { left: 70, top: 60, right: 470, bottom: 280 };

const graph = (x: string, y: string, points: readonly string[]): string =>
  [`x: a V ${x}`, `y: b V ${y}`, 'lines:', '  b V:', ...points.map((point) => `    - ${point}`)].join('\n');
const path = (x: string, y: string, points: readonly string[]): string =>
  [`x: a V ${x}`, `y: b V ${y}`, 'lines:', '  b V:', '    path:', ...points.map((point) => `      - ${point}`)].join('\n');
const runs = (source: string): readonly (readonly (readonly [number, number])[])[] =>
  [...renderGraph(source).svg.matchAll(/<polyline points="([^"]*)"/g)]
    .map((found) => (found[1] ?? '').split(' ').map((pair) => pair.split(',').map(Number) as [number, number]));

describe('枠の縁で切る', () => {
  test('draws a line whose points are all outside, where it crosses the frame', () => {
    expect(runs(graph('4..6', '0..10', ['0 0', '10 10']))).toEqual([[[FRAME.left, 192], [FRAME.right, 148]]]);
  });

  test('draws to both edges around the one point inside', () => {
    expect(runs(graph('4..6', '0..5', ['0 0', '5 5', '10 0']))).toEqual([[[70, 104], [270, 60], [470, 104]]]);
  });

  test('cuts at the top and the bottom, and starts a new run where the line comes back', () => {
    const lines = runs(graph('0..4', '0..10', ['0 5', '1 15', '2 5', '3 -5', '4 5']));
    expect(lines).toEqual([
      [[70, 170], [120, 60]],
      [[220, 60], [270, 170], [320, 280]],
      [[420, 280], [470, 170]],
    ]);
  });

  test('keeps a line that never enters the frame out of it', () => {
    expect(runs(graph('4..6', '0..5', ['0 20', '10 20']))).toEqual([]);
    // 角の外を斜めに通る線。
    expect(runs(graph('0..1', '0..1', ['-1 0.5', '0.5 3']))).toEqual([]);
  });

  test('cuts on the straight line of the screen on a log axis', () => {
    const [run = []] = runs(['x: f Hz log 10..100', 'y: b V 0..4', 'lines:', '  b V:', '    - 1 0', '    - 1000 3'].join('\n'));
    expect(run).toEqual([[70, 225], [470, 170]]);
  });

  test('cuts a path in the order written, and does not join over the part outside', () => {
    expect(runs(path('0..1', '0..1', ['0.5 0.5', '2 0.5', '2 0.25', '0.5 0.25']))).toEqual([
      [[270, 170], [470, 170]],
      [[470, 225], [270, 225]],
    ]);
  });

  test('does not cut toward a point the log axis cannot place', () => {
    const source = ['x: f Hz log 1..100', 'lines:', '  a V:', '    path:', '      - 1 1', '      - 10 2', '      - 0 3', '      - 10 4', '      - 1 5'].join('\n');
    expect(runs(source).map((run) => run.length)).toEqual([2, 2]);
  });

  test('puts no vertical line at the pole of an expression', () => {
    const source = 'x: a V -1..1\ny: b V -5..5\nlines:\n  b V: 1/(x-0.0003)';
    for (const run of runs(source)) {
      for (let index = 1; index < run.length; index += 1) {
        expect(Math.abs((run[index]?.[1] ?? 0) - (run[index - 1]?.[1] ?? 0))).toBeLessThan(110);
      }
    }
  });
});
