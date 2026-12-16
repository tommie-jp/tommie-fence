import { describe, expect, test } from 'vitest';
import type { RenderOutcome } from 'circuit-fence/queue';
import { BUSY_MESSAGE, createTexQueue } from './tex.ts';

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
    }, { limit: 2 });

    await queue('a');
    await queue('b');
    await queue('c');
    await queue('a');

    expect(calls).toBe(4);
  });
});

describe('createTexQueue: 順番待ちの上限 (公開版)', () => {
  /** 好きなときに描き終える描き手。 */
  const slow = () => {
    const finish: (() => void)[] = [];
    const started: string[] = [];
    const render = (tex: string): Promise<RenderOutcome> => new Promise((resolve) => {
      started.push(tex);
      finish.push(() => {
        resolve(drawn(tex));
      });
    });
    return { render, started, finish };
  };

  test('待てる枚数を越えた図は、待たせずに「混んでいます」と断る', async () => {
    const { render, finish } = slow();
    const queue = createTexQueue(render, { maxWaiting: 1 });

    const first = queue('a');
    const second = queue('b');
    // a を描いていて、b が待っている。c はもう待てない。
    expect(await queue('c')).toEqual({ ok: false, kind: 'message', message: BUSY_MESSAGE });

    await Promise.resolve();
    finish[0]?.();
    await first;
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish[1]?.();
    expect((await second).ok).toBe(true);
  });

  test('空けばまた受ける。断った図は覚えていないので、次は描く', async () => {
    const { render, started, finish } = slow();
    const queue = createTexQueue(render, { maxWaiting: 0 });

    const first = queue('a');
    expect((await queue('b')).ok).toBe(false);
    await Promise.resolve();
    finish[0]?.();
    await first;

    const again = queue('b');
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish[1]?.();
    expect(await again).toEqual(drawn('b'));
    expect(started).toEqual(['a', 'b']);
  });

  test('覚えている図は、混んでいても返す', async () => {
    const { render, finish } = slow();
    const queue = createTexQueue(render, { maxWaiting: 0 });

    const first = queue('a');
    await Promise.resolve();
    finish[0]?.();
    await first;

    const busy = queue('遅い図');
    expect(await queue('a')).toEqual(drawn('a'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish[1]?.();
    await busy;
  });

  test('待っているあいだに同じ図が描けていたら、もう一度は描かない', async () => {
    const { render, started, finish } = slow();
    const queue = createTexQueue(render);

    const first = queue('a');
    const second = queue('a');
    await Promise.resolve();
    finish[0]?.();

    expect(await first).toEqual(drawn('a'));
    expect(await second).toEqual(drawn('a'));
    expect(started).toEqual(['a']);
  });
});
