import { describe, expect, test } from 'vitest';
import { parseCompareArgs } from './args.ts';

describe('parseCompareArgs', () => {
  test('Markdown 1 つだけなら、選ばずに題で組む', () => {
    expect(parseCompareArgs(['a.md'])).toEqual({
      ok: true, value: { target: 'a.md', figures: null, base: null, same: [], json: false },
    });
  });

  test('--figures は行の並び、--same は何度でも', () => {
    expect(parseCompareArgs(['a.md', '--figures', '12, 40', '--figures', '7', '--base', '12', '--same', 'U1=MCU', '--same', 'V1=BAT', '--json'])).toEqual({
      ok: true, value: { target: 'a.md', figures: [12, 40, 7], base: 12, same: ['U1=MCU', 'V1=BAT'], json: true },
    });
  });

  test('誤りは理由を言う', () => {
    expect(parseCompareArgs([])).toEqual({ ok: false, message: '突き合わせる Markdown を 1 つ書きます' });
    expect(parseCompareArgs(['a.md', 'b.md']).ok).toBe(false);
    expect(parseCompareArgs(['a.md', '--base'])).toEqual({ ok: false, message: '--base の後に値がありません' });
    expect(parseCompareArgs(['a.md', '--base', '1,2']).ok).toBe(false);
    expect(parseCompareArgs(['a.md', '--figures', '0'])).toEqual({ ok: false, message: '--figures はフェンスの行 (1 以上の整数) です: 0' });
    expect(parseCompareArgs(['a.md', '--figures', '3x']).ok).toBe(false);
    expect(parseCompareArgs(['a.md', '--tex'])).toEqual({ ok: false, message: '知らない指定です: --tex' });
  });
});
