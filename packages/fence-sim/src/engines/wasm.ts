import { Worker } from 'node:worker_threads';
import { TOO_LARGE, UNSETTLED, UNSETTLED_MESSAGE } from '../core/types.ts';
import type { Engine, EngineResult, RunOptions, Vector } from '../core/types.ts';

/**
 * 束に入れた WebAssembly 版の ngspice を、別のスレッドで回す。
 *
 * 計算は途中で止められず、致命的なエラーのあとは同じスレッドで回せない。時間切れとそのエラーのときはスレッドごと捨て、次で立て直す。
 * 起きているだけで 200 MB ほど使うので、しばらく頼まれなければ放す。回すたびに少しずつ太るので、回数でも立て直す。
 */
export type WasmOptions = {
  /** スレッドの入口 (束ねた `sim-worker.mjs`)。 */
  readonly worker: string | URL;
  readonly idleMs?: number;
  readonly runsPerThread?: number;
};

/** 束に入れた ngspice の版。言うだけのために 200 MB のスレッドを立てない (合っているかは契約の試験が見る)。 */
const WASM_VERSION = '47';

type Reply = { readonly id: number; readonly ok: boolean; readonly large?: boolean; readonly dead?: boolean; readonly version: string; readonly vectors: readonly Vector[]; readonly log: string };
type Live = { readonly thread: Worker; runs: number; idle: NodeJS.Timeout | null };

export function wasmEngine({ worker, idleMs = 30_000, runsPerThread = 200 }: WasmOptions): Engine {
  let live: Live | null = null;
  let lastId = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const drop = async (): Promise<void> => {
    const gone = live;
    live = null;
    if (gone?.idle != null) clearTimeout(gone.idle);
    await gone?.thread.terminate();
  };

  const start = (): Live => {
    const thread = new Worker(worker, { stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    thread.stdout.resume();
    thread.stderr.resume();
    // 遊んでいるスレッドが、親の終わりを引き止めない。
    thread.unref();
    return { thread, runs: 0, idle: null };
  };

  const once = async (deck: string, { timeoutMs, maxValues, plot }: RunOptions): Promise<EngineResult> => {
    if (live !== null && live.runs >= runsPerThread) await drop();
    live ??= start();
    const current = live;
    if (current.idle !== null) clearTimeout(current.idle);
    current.runs += 1;
    lastId += 1;
    const id = lastId;
    const { thread } = current;
    const reply = await new Promise<Reply | 'timeout' | 'lost'>((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), timeoutMs);
      const settle = (value: Reply | 'lost'): void => {
        clearTimeout(timer);
        resolve(value);
      };
      thread.removeAllListeners('message').removeAllListeners('error').removeAllListeners('exit');
      thread.on('message', (message: Reply) => {
        if (message.id === id) settle(message);
      });
      thread.on('error', () => settle('lost'));
      thread.on('exit', () => settle('lost'));
      // 便りの受け口を付けると、また親を引き止める。待っている間は時間の見張りが引き止める。
      thread.unref();
      thread.postMessage({ id, deck, maxValues, plot });
    });
    if (reply === 'timeout' || reply === 'lost') {
      await drop();
      return reply === 'timeout'
        ? { ok: false, reason: 'timeout', message: '時間切れ (回せない回路のときも、この形で止まります)' }
        : { ok: false, reason: 'failed', message: '計算の途中で落ちました' };
    }
    if (reply.dead === true) {
      await drop();
    } else {
      current.idle = setTimeout(() => void drop(), idleMs);
      current.idle.unref();
    }
    if (reply.large === true) return { ok: false, reason: 'large', message: TOO_LARGE };
    if (UNSETTLED.test(reply.log)) return { ok: false, reason: 'failed', message: UNSETTLED_MESSAGE };
    if (!reply.ok || reply.vectors.length === 0) return { ok: false, reason: 'failed', message: reply.log === '' ? '結果が出ませんでした' : reply.log };
    if (/simulation\(s\) aborted|timestep too small/i.test(reply.log)) return { ok: false, reason: 'failed', message: reply.log };
    return { ok: true, version: reply.version, vectors: reply.vectors };
  };

  return {
    name: 'wasm',
    version: () => Promise.resolve(WASM_VERSION),
    dispose: drop,
    // 1 本のスレッドに 1 つずつ渡す。
    run: (deck, options) => {
      const next = queue.then(() => once(deck, options));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
