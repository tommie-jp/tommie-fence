import { describe, expect, test } from 'vitest';
import type { BodyPart } from './bodies.ts';
import { drawPackage, isTo92Look } from './packages.ts';
import type { PackageShape } from './packages.ts';

/**
 * TO-92 の平らな面の向き。**穴の順は「平らな面を手前にして左から」** (各フェンスの手引き) なので、
 * 回さない胴 (1 番ピンが左) は平らな面が手前 (下) を向く。
 */
const part = (type: string, value: string | null = null): BodyPart => ({ type, variant: null, value, pins: [] });

const shape = (extra: Partial<PackageShape> = {}): PackageShape => ({
  cx: 100, cy: 50, reach: 20, halfWidth: 20, side: 1, plate: '#000', chipBody: '#222', ...extra,
});

/** 平らな面 (弦) の端の y。D 形の輪郭の書き出しの点。 */
const flatY = (svg: string): number => Number(/d="M [\d.-]+ ([\d.-]+)/.exec(svg)?.[1]);

const textY = (svg: string): number => Number(/<text[^>]* y="([\d.-]+)"/.exec(svg)?.[1]);

describe('TO-92 の平らな面の向き', () => {
  test.each([1, -1] as const)('回さない胴は、キャプションの側 (%i) に依らず平らな面が手前 (下)', (side) => {
    expect(flatY(drawPackage(part('transistor'), shape({ side })))).toBeGreaterThan(50);
  });

  test.each([90, 180, 270])('%i 度は胴の中心で時計回りに回す', (turn) => {
    expect(drawPackage(part('transistor'), shape({ turn }))).toContain(`rotate(${turn} 100 50)`);
  });

  test('型番は丸い側に刻み、180 度回しても字は逆さにしない', () => {
    const upright = drawPackage(part('regulator', '7805'), shape());
    const turned = drawPackage(part('regulator', '7805'), shape({ turn: 180 }));

    expect(textY(upright)).toBeLessThan(50);
    expect(textY(turned)).toBeGreaterThan(50);
    expect(turned).not.toMatch(/<g transform="rotate[^>]*>(?:(?!<\/g>).)*<text/);
  });

  test('TO-92 以外の胴は、回すと胴ごと回る', () => {
    expect(drawPackage(part('slide-switch'), shape({ turn: 90 }))).toMatch(/^<g transform="rotate\(90 100 50\)">/);
  });

  test('TO-92 の姿で描く部品を言える', () => {
    expect(isTo92Look(part('transistor'))).toBe(true);
    expect(isTo92Look({ ...part('transistor'), variant: 'to220' })).toBe(false);
    expect(isTo92Look(part('potentiometer'))).toBe(false);
    expect(isTo92Look(part('slide-switch'))).toBe(false);
  });
});
