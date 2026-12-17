import { describe, expect, it } from 'vitest';
import { fitScale, tokensOf } from './fit.ts';
import { LIMITS } from './limits.ts';

const limits = { maxSide: LIMITS.maxSide, maxTokens: LIMITS.maxTokens };
const baked = (width: number, height: number, scale: number): [number, number] => {
  const fitted = fitScale(width, height, { scale, ...limits });
  return [Math.ceil(width * fitted), Math.ceil(height * fitted)];
};

describe('PNG に焼く倍率', () => {
  it('トークンは 28 px 四方の升の数 (公式の例: 2576×1449 が 4784)', () => {
    expect(tokensOf(2576, 1449)).toBe(4784);
    expect(tokensOf(1456, 819)).toBe(1560);
    expect(tokensOf(29, 28)).toBe(2);
  });

  it('上限に収まる図は、頼まれた倍率のまま', () => {
    expect(fitScale(872, 871, { scale: 2, ...limits })).toBe(2);
    expect(fitScale(664, 981, { scale: 2, ...limits })).toBe(2);
    expect(fitScale(200, 100, { scale: 4, ...limits })).toBe(4);
  });

  it('細長い図は、長い辺の上限で止まる', () => {
    expect(baked(2000, 300, 2)).toEqual([2576, 387]);
  });

  it('正方形に近い大きい図は、長い辺より先にトークンの上限で止まる', () => {
    const [width, height] = baked(1500, 1500, 2);
    expect(width).toBeLessThan(LIMITS.maxSide);
    expect(tokensOf(width, height)).toBeLessThanOrEqual(LIMITS.maxTokens);
    // 落としすぎない (上限の 9 割より上)。
    expect(tokensOf(width, height)).toBeGreaterThan(LIMITS.maxTokens * 0.9);
  });

  it('どんな大きさでも、2 つの上限を越えない', () => {
    for (const [width, height] of [[1, 1], [10, 4000], [4000, 10], [977, 1013], [3000, 3000], [1288, 1288], [2576, 1449]] as const) {
      for (const scale of [0.5, 1, 2, 4]) {
        const [w, h] = baked(width, height, scale);
        expect(Math.max(w, h)).toBeLessThanOrEqual(LIMITS.maxSide + 1);
        expect(tokensOf(w, h)).toBeLessThanOrEqual(LIMITS.maxTokens);
      }
    }
  });

  it('トークンの上限を渡さなければ、長い辺だけを見る。大きさの無い図は倍率のまま', () => {
    expect(fitScale(1500, 1500, { scale: 4, maxSide: 3000 })).toBe(2);
    expect(fitScale(0, 0, { scale: 2, ...limits })).toBe(2);
  });
});
