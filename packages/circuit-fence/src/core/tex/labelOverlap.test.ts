import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { svgTextRows } from '../testing/svgText.ts';

/**
 * 図の字が記号の飾り (光の矢) に重ならないこと。
 *
 * 描き上がった SVG から**字の置き場 (x・y・寄せ・大きさ) を読み**、字の占める箱を見積もって、
 * 飾りの占める範囲と突き合わせる。飾りの寸法は circuitikz 1.0 を焼いた SVG で測った値 (下の定数)。
 * 字の幅は多めに見積もる — 狭く見積もると重なりを見逃す。
 */

type Box = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };

type Point = readonly [number, number];

const cornersOf = (box: Box): Point[] =>
  [[box.left, box.bottom], [box.right, box.bottom], [box.right, box.top], [box.left, box.top]];

/**
 * 凸な多角形 2 つが重なるか (分離軸)。どちらかの辺の法線の上で影が離れていれば
 * 重ならない。斜めに置いた記号を軸に沿った箱で包むと広すぎるので、こちらで見る。
 */
function polygonsOverlap(a: readonly Point[], b: readonly Point[]): boolean {
  const axes = [a, b].flatMap((shape) => shape.map((point, index) => {
    const next = shape[(index + 1) % shape.length] ?? point;
    return [point[1] - next[1], next[0] - point[0]] as const;
  }));
  return axes.every(([ax, ay]) => {
    const project = (shape: readonly Point[]): number[] => shape.map(([x, y]) => x * ax + y * ay);
    const [pa, pb] = [project(a), project(b)];
    return Math.min(...pa) < Math.max(...pb) && Math.min(...pb) < Math.max(...pa);
  });
}

/** 番地の間隔 (cm)。既定の pitch。 */
const PITCH = 2;

/** 1 cm の pt 数。SVG の座標は pt で、y は下向き。 */
const PT_PER_CM = 28.4528;

/** 字 1 つの幅 (字の大きさの何倍か)。立体の英字は 0.6 em に収まる。 */
const CHAR_EM = 0.6;
/** ベースラインから字の上と下までの高さ (字の大きさの何倍か)。 */
const ASCENT_EM = 0.9;
const DESCENT_EM = 0.25;

/** SVG の字の置き場から、字の占める箱を作る。座標は cm・y は上向き (番地の (列, -行) × 2 と同じ)。 */
function textBox(svg: string, text: string): Box {
  const found = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"([^>]*)>(.*?)<\/text>/g)]
    .find((one) => (one[4] ?? '').replace(/<[^>]*>/g, '') === text);
  if (found === undefined) throw new Error(`字がありません: ${text}`);
  const [x, y] = [Number(found[1]) / PT_PER_CM, -Number(found[2]) / PT_PER_CM];
  const size = Number(/font-size="([\d.]+)"/.exec(found[3] ?? '')?.[1]) / PT_PER_CM;
  const anchor = /text-anchor="(\w+)"/.exec(found[3] ?? '')?.[1] ?? 'start';
  const width = text.length * CHAR_EM * size;
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  return { left, right: left + width, bottom: y - DESCENT_EM * size, top: y + ASCENT_EM * size };
}

describe('LED・フォトダイオードの値は光の矢に重ならない', () => {
  /**
   * 記号と矢の占める範囲 (cm)。中心線の向き (from → to) に沿って ±0.3 (三角形) と
   * 矢の -0.1〜+0.29、`a^` の側 (向きの左) へ 0.6 まで矢、反対側へ 0.3 まで三角形。
   * `leD` / `pD` を横に焼いた SVG で測った (矢の先は 17.07pt)。
   * 矢の先に触れていないだけでは、縮めて見る画面 (プレビュー) で字が矢に食い込んで
   * 見えた (実機で指摘)。矢の側は CLEARANCE だけ広く取って、その外にあることを見る。
   */
  const ALONG: readonly [number, number] = [-0.3, 0.3];
  const CLEARANCE = 0.2;
  const ARROW_SIDE = 0.6 + CLEARANCE;
  const BODY_SIDE = 0.3;

  /** 番地 (列, 行) から、記号と矢の占める範囲 (回った長方形の 4 隅) を作る。 */
  function symbolCorners(from: readonly [number, number], to: readonly [number, number]): Point[] {
    const [fx, fy] = [from[0] * PITCH, -from[1] * PITCH];
    const [tx, ty] = [to[0] * PITCH, -to[1] * PITCH];
    const length = Math.hypot(tx - fx, ty - fy);
    const [ux, uy] = [(tx - fx) / length, (ty - fy) / length];
    const [nx, ny] = [-uy, ux];
    const [cx, cy] = [(fx + tx) / 2, (fy + ty) / 2];
    return [[ALONG[0], -BODY_SIDE], [ALONG[1], -BODY_SIDE], [ALONG[1], ARROW_SIDE], [ALONG[0], ARROW_SIDE]]
      .map(([s, t]) => [cx + ux * (s ?? 0) + nx * (t ?? 0), cy + uy * (s ?? 0) + ny * (t ?? 0)] as const);
  }

  // [書き方, from (列, 行), to (列, 行)]。列・行は 0 始まり (a1 = (0, 0))。
  const PLACES: readonly (readonly [string, readonly [number, number], readonly [number, number]])[] = [
    ['3,3 3,5', [2, 2], [2, 4]], // 下向き
    ['3,5 3,3', [2, 4], [2, 2]], // 上向き
    ['3,3 5,3', [2, 2], [4, 2]], // 右向き
    ['5,3 3,3', [4, 2], [2, 2]], // 左向き
    ['3,3 5,5', [2, 2], [4, 4]], // 斜め
  ];

  for (const type of ['led', 'photodiode'] as const) {
    for (const [at, from, to] of PLACES) {
      test(`${type} ${at}: the value stays clear of the arrows and the body`, () => {
        const svg = compileCircuit(`parts:\n  D1: ${type} ${at} yellow\nstyle:\n  stamp: off\n`).svg ?? '';
        const text = textBox(svg, 'yellow');

        expect(polygonsOverlap(cornersOf(text), symbolCorners(from, to))).toBe(false);
      });
    }
  }

  test('writes the name and the value of a symbol without light arrows as well', () => {
    const rows = svgTextRows(compileCircuit('parts:\n  D1: diode 3,3 5,3 1N4148\n').svg ?? '');

    expect(rows).toEqual(expect.arrayContaining(['D1', '1N4148']));
  });

  test('writes the name of a light emitting diode apart from its value', () => {
    const rows = svgTextRows(compileCircuit('parts:\n  D1: led 3,3 3,5 red\n').svg ?? '');

    expect(rows).toEqual(expect.arrayContaining(['D1', 'red']));
  });
});
