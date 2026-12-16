import { describe, expect, test } from 'vitest';
import type { RenderOutcome } from 'circuit-fence/queue';
import { createTexQueue } from './tex.ts';

const drawn = (svg: string): RenderOutcome => ({ ok: true, svg });

describe('createTexQueue', () => {
  test('1 枚ずつ描く (前の 1 枚が終わるまで次を始めない)', async () => {
    const log: string[] = [];
    const queue = createTexQueue(async (tex) => {
      log.push(`start ${tex}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${tex}`);
      return drawn(tex);
    });

    await Promise.all([queue('a'), queue('b'), queue('c')]);

    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  test('同じ TeX は 2 度描かない', async () => {
    let calls = 0;
    const queue = createTexQueue(async (tex) => {
      calls += 1;
      return drawn(`<svg>${tex}</svg>`);
    });

    expect(await queue('a')).toEqual(drawn('<svg>a</svg>'));
    expect(await queue('a')).toEqual(drawn('<svg>a</svg>'));
    expect(calls).toBe(1);
  });

  test('落ちた図は覚えない (次に呼ばれたらもう一度試す)', async () => {
    let calls = 0;
    const queue = createTexQueue(async () => {
      calls += 1;
      return calls === 1 ? { ok: false, kind: 'message', message: 'だめ' } : drawn('<svg/>');
    });

    expect((await queue('a')).ok).toBe(false);
    expect((await queue('a')).ok).toBe(true);
  });

  test('描く人が投げても、理由を返して次の 1 枚へ進む', async () => {
    const queue = createTexQueue(async (tex) => {
      if (tex === 'bad') throw new Error('壊れた');
      return drawn(tex);
    });

    expect(await queue('bad')).toEqual({ ok: false, kind: 'message', message: 'TeX を動かせませんでした: 壊れた' });
    expect(await queue('good')).toEqual(drawn('good'));
  });

  test('覚える枚数に上限がある (古い図から落とす)', async () => {
    let calls = 0;
    const queue = createTexQueue(async (tex) => {
      calls += 1;
      return drawn(tex);
    }, 2);

    await queue('a');
    await queue('b');
    await queue('c');
    await queue('a');

    expect(calls).toBe(4);
  });
});
