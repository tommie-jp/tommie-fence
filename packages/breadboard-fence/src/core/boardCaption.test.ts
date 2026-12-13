import { describe, expect, test } from 'vitest';
import { scenesOfBreadboard } from './index.ts';

/**
 * 基板の名札 (`U1 Tang Nano 9K`) は胴の下、j 行の高さに出る。**線の端の穴を避けて横へ逃がす** —
 * j 行に挿した線は基板のピンの列から出るので動かせず、名札のほうが避けるほかない。
 */
const fence = (...lines: string[]): string => ['board: full', ...lines, ''].join('\n');

type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
type SceneRect = { readonly cx: number; readonly cy: number; readonly width: number; readonly height: number };

/** scene の矩形 (中心と幅) を左上と幅に直す。名札も胴も回っていない。 */
const corner = (rect: SceneRect): Rect =>
  ({ x: rect.cx - rect.width / 2, y: rect.cy - rect.height / 2, width: rect.width, height: rect.height });
type Point = { readonly x: number; readonly y: number };

/** 軸に沿った線分が矩形に掛かるか (線の太さは見ない — 掛かる掛からないだけ)。 */
const segmentHits = (a: Point, b: Point, rect: Rect): boolean =>
  Math.max(a.x, b.x) >= rect.x && Math.min(a.x, b.x) <= rect.x + rect.width
  && Math.max(a.y, b.y) >= rect.y && Math.min(a.y, b.y) <= rect.y + rect.height;

const hitsOf = (input: string, owner: string): string[] => {
  const [scene] = scenesOfBreadboard(input);
  const caption = scene?.captions.find((one) => one.owner === owner);
  if (!scene || !caption) throw new Error(`${owner} の名札がありません`);
  return scene.wires
    .filter((wire) => wire.points.some((point, index) =>
      index > 0 && segmentHits(wire.points[index - 1]!, point, corner(caption.rect))))
    .map((wire) => wire.id);
};

const captionOf = (input: string, owner: string): Rect => {
  const caption = scenesOfBreadboard(input)[0]?.captions.find((one) => one.owner === owner);
  if (!caption) throw new Error(`${owner} の名札がありません`);
  return corner(caption.rect);
};

describe('基板の名札', () => {
  test('stays under the middle of the board when no wire is near', () => {
    const lone = fence('parts:', '  U1: tang-nano-9k @ b1');
    const wired = fence('parts:', '  U1: tang-nano-9k @ b1', 'wires:', '  - j1 -- -b1 black');

    expect(captionOf(wired, 'U1')).toEqual(captionOf(lone, 'U1'));
  });

  test('slides aside from wires plugged into the row under the board', () => {
    const input = fence(
      'parts:',
      '  U1: tang-nano-9k @ b1',
      'wires:',
      ...[11, 12, 13, 14, 15, 16].map((col) => `  - j${col} -- -b${col} black`),
    );

    expect(hitsOf(input, 'U1')).toEqual([]);
  });

  test('keeps the caption under the board body', () => {
    const input = fence(
      'parts:',
      '  U1: tang-nano-9k @ b1',
      'wires:',
      ...[11, 12, 13, 14, 15, 16].map((col) => `  - j${col} -- -b${col} black`),
    );
    const [scene] = scenesOfBreadboard(input);
    const found = scene?.parts.find((part) => part.id === 'U1')?.rect;
    const body = found === undefined ? undefined : corner(found);
    const caption = captionOf(input, 'U1');

    expect(body).toBeDefined();
    expect(caption.x).toBeGreaterThanOrEqual(body!.x);
    expect(caption.x + caption.width).toBeLessThanOrEqual(body!.x + body!.width);
  });
});
