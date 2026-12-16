import { Worker } from 'node:worker_threads';
import type { RenderOutcome, TexRenderer } from 'circuit-fence/queue';
import { createWorkerRenderer } from 'circuit-fence/tex-worker';

/**
 * TeX を**別のスレッドで**描き、長くかかった図を**スレッドごと止める**。公開版 (HTTP) が使う。
 *
 * なぜ要るか:
 *
 * - node-tikzjax は WASM を呼んだスレッドで回す。同じスレッドで描くと、1 枚描くあいだ (約 2 秒)
 *   ほかの要求が全部待たされる。別のスレッドなら、そのあいだも確かめや手引きを返せる
 * - WASM は途中で止められない。同じスレッドでは打ち切れないが、スレッドごとなら止められる。
 *   止まらない図が 1 枚来ただけで、後ろの図が全部描けなくなるのを防ぐ
 *
 * スレッドの立て方・使い回し・落ちたときの逃げ方は circuit-fence の `texSvgWorker.ts` に任せる
 * (VS Code の拡張と同じ物)。ここが足すのは、時間を見てスレッドを止めることだけ。
 * 止めると circuit-fence の側がスレッドを捨て、次の 1 枚で立て直す。
 *
 * **1 枚ずつ呼ぶこと** (`tex.ts` の順番待ちの中から呼ぶ)。止めるスレッドは 1 本で、
 * 同時に 2 枚渡すと、遅い 1 枚の巻き添えでもう 1 枚も止まる。
 */

export type TimedOptions = {
  /** スレッドの入口 (`dist/tex-worker.cjs`)。 */
  readonly workerPath: string;
  /** スレッドを立てられなかったときに、同じスレッドで描く実物。こちらは打ち切れない。 */
  readonly fallback: TexRenderer;
  /** 1 枚に待つ時間。 */
  readonly timeoutMs: number;
  /** スレッドを立てる人。試験が偽物を差せるように外に出す。 */
  readonly spawn?: (path: string) => Worker;
};

/**
 * スレッドの標準出力は受けて捨てる。TeX のエンジンは落ちたときのログ (図の中身を含む) を
 * `console.log` に書くことがあり、公開版はそれをログに残さない。
 */
function quietWorker(path: string): Worker {
  const worker = new Worker(path, { stdout: true });
  worker.stdout.resume();
  return worker;
}

export const timeoutMessage = (timeoutMs: number): string =>
  `図を描くのに ${Math.round(timeoutMs / 1000)} 秒より長くかかったので、打ち切りました。図を小さくするか、少し置いてからもう一度呼んでください`;

export function createTimedRenderer({ workerPath, fallback, timeoutMs, spawn = quietWorker }: TimedOptions): TexRenderer {
  let current: Worker | null = null;
  const render = createWorkerRenderer({
    workerPath,
    fallback,
    spawn: (path) => {
      current = spawn(path);
      return current;
    },
  });

  return async (tex: string): Promise<RenderOutcome> => {
    let stopped = false;
    const timer = setTimeout(() => {
      // 同じスレッドへ逃げているとき (current が無い) は止める物が無い。描き終わるのを待つしかない。
      if (current === null) return;
      stopped = true;
      const slow = current;
      current = null;
      void slow.terminate();
    }, timeoutMs);
    try {
      const outcome = await render(tex);
      return stopped ? { ok: false, kind: 'message', message: timeoutMessage(timeoutMs) } : outcome;
    } finally {
      clearTimeout(timer);
    }
  };
}
