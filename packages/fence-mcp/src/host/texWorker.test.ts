import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';
import { describe, expect, test } from 'vitest';
import type { RenderOutcome } from 'circuit-fence/queue';
import { createTimedRenderer, timeoutMessage } from './texWorker.ts';

/**
 * 時間を見て TeX のスレッドを止める段取り。**本物のスレッドは立てない** (circuit-fence の
 * `texSvgWorker.test.ts` と同じ張りぼて)。本物のスレッドで描けることは `e2e.test.ts` が見る。
 */
class FakeWorker extends EventEmitter {
  readonly asked: { readonly id: number; readonly tex: string }[] = [];

  terminated = false;

  unref(): void {}

  postMessage(ask: { id: number; tex: string }): void { this.asked.push(ask); }

  answer(id: number, outcome: RenderOutcome): void { this.emit('message', { id, outcome }); }

  /** 本物と同じく、止めると exit が届く。 */
  terminate(): Promise<number> {
    this.terminated = true;
    this.emit('exit', 1);
    return Promise.resolve(1);
  }
}

const svg = (text: string): RenderOutcome => ({ ok: true, svg: text });

const open = (timeoutMs: number, spawn?: () => never) => {
  const workers: FakeWorker[] = [];
  const fell: string[] = [];
  const render = createTimedRenderer({
    workerPath: 'tex-worker.cjs',
    timeoutMs,
    fallback: async (tex) => {
      fell.push(tex);
      await new Promise((resolve) => setTimeout(resolve, 30));
      return svg('<svg>同じスレッド</svg>');
    },
    spawn: spawn ?? (() => {
      const made = new FakeWorker();
      workers.push(made);
      return made as unknown as Worker;
    }),
  });
  return { render, workers, fell, last: () => workers[workers.length - 1] as FakeWorker };
};

describe('createTimedRenderer', () => {
  test('時間のうちに描けた図は、そのまま返す', async () => {
    const { render, last } = open(1000);

    const answer = render('a');
    last().answer(0, svg('<svg>できた</svg>'));

    expect(await answer).toEqual(svg('<svg>できた</svg>'));
    expect(last().terminated).toBe(false);
  });

  test('時間を越えた図は、スレッドごと止めて、打ち切ったと返す', async () => {
    const { render, last } = open(10);

    const outcome = await render('遅い図');

    expect(last().terminated).toBe(true);
    expect(outcome).toEqual({ ok: false, kind: 'message', message: timeoutMessage(10) });
  });

  test('止めた後の 1 枚は、立て直したスレッドで描く', async () => {
    const { render, workers, last } = open(10);

    await render('遅い図');
    const answer = render('次の図');
    last().answer(1, svg('<svg>次</svg>'));

    expect(await answer).toEqual(svg('<svg>次</svg>'));
    expect(workers).toHaveLength(2);
    expect(last().terminated).toBe(false);
  });

  test('スレッドを立てられなければ同じスレッドで描く (こちらは打ち切れないので、描き終わるのを待つ)', async () => {
    const { render, fell } = open(5, () => {
      throw new Error('立てられない');
    });

    expect(await render('a')).toEqual(svg('<svg>同じスレッド</svg>'));
    expect(fell).toEqual(['a']);
  });

  test('打ち切りの文面は、待った秒数を言う', () => {
    expect(timeoutMessage(30_000)).toContain('30 秒');
  });
});
