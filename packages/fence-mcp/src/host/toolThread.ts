import { Worker } from 'node:worker_threads';
import type { Drawers, PngOptions } from '../core/render.ts';
import type { ToolResult } from '../tools.ts';
import type { ServerLang } from '../words/index.ts';

/**
 * 道具を**別のスレッドで**動かし、返事が途絶えたら**スレッドごと止める**。公開版 (HTTP) が使う。
 *
 * 各コアの検査と描画は同期処理で、始めると途中で止められない。受け口と同じスレッドで動かすと、
 * 重い入力が 1 つ来ただけで `/healthz` まで黙り、コンテナが作り直される。上限 (`core/limits.ts`) は
 * 知っている重さしか防げないので、知らない重さにはここで備える。
 *
 * - 生きているかは、スレッドからの便り (始めた・終えた・図を頼む・点呼の返事) が途絶えた長さで見る。
 *   **1 回の呼び出しの長さでは見ない** — 回路図は TeX の順番を待つので、正しい呼び出しも長くかかる
 * - 絵を描く人 (TeX と PNG) は受け口の側に残す。スレッドを止めても、描いた図の覚えは消えず、
 *   PNG を焼いている最中のネイティブの処理を巻き込まない
 * - 止めたら、次の呼び出しで立て直す
 */

/** 受け口 → 道具のスレッド。 */
export type ToThread =
  | { readonly type: 'call'; readonly id: number; readonly name: string; readonly args: unknown; readonly lang: ServerLang; readonly caller?: string | null }
  | { readonly type: 'drawn'; readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly type: 'drawn'; readonly id: number; readonly ok: false; readonly message: string }
  | { readonly type: 'ping' };

/** 道具のスレッド → 受け口。 */
export type FromThread =
  | { readonly type: 'started'; readonly id: number }
  | { readonly type: 'done'; readonly id: number; readonly result: ToolResult }
  | { readonly type: 'png'; readonly id: number; readonly svg: string; readonly options: PngOptions }
  | { readonly type: 'pong' };

/** `Worker` のうち、ここで使う分だけ (試験が偽物を差せるように)。 */
export type ThreadLike = Pick<Worker, 'postMessage' | 'terminate' | 'on'>;

export type ToolThreadOptions = {
  readonly spawn: () => ThreadLike;
  readonly drawers: Drawers;
  /** 便りがこれだけ途絶えたら止める。 */
  readonly stallMs: number;
  /** 同時に待てる呼び出しの数。越えたら、その呼び出しだけ「混んでいます」と返す (まとめて送る要求で列を延ばさせない)。 */
  readonly maxWaiting?: number;
  /** 点呼の間。 */
  readonly beatMs?: number;
  /** 止めた・落ちたことの知らせ (決まった文だけ。入力の字は渡さない)。 */
  readonly report?: (message: string) => void;
};

export type ToolRunner = (name: string, args: unknown, lang: ServerLang, caller?: string | null) => Promise<ToolResult>;

const failure = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

export const STALLED_MESSAGE = '確かめるのに時間がかかりすぎたので、打ち切りました。文書を分けるか、図を小さくしてください';
export const LOST_MESSAGE = 'ほかの重い図を打ち切ったので、この呼び出しも途中で止まりました。もう一度呼んでください';
export const CRASHED_MESSAGE = '道具が途中で落ちました。文書を分けるか、図を小さくして、もう一度呼んでください';

export const CROWDED_MESSAGE = '呼び出しの順番待ちが混んでいます。少し置いてから、もう一度呼んでください';

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * 道具のスレッドのヒープの上限。**コンテナの上限 (768 MB) より先に、スレッドが落ちる大きさにする** — スレッドが落ちれば
 * その呼び出しが失敗するだけで立て直せるが、コンテナの上限に先に当たると、受け口ごとカーネルに止められて全員の呼び出しが切れる。
 * 受け口と PNG を焼く側で 250 MB ほど使うので、道具には 384 MB + 若い世代 32 MB まで (実際の重い文書は 200 MB ほど)。
 */
export const TOOL_HEAP = { maxOldGenerationSizeMb: 384, maxYoungGenerationSizeMb: 32 } as const;

/** 道具のスレッドを立てる。標準出力は捨てる (要求の記録に字を混ぜない)。 */
export function spawnToolThread(path: string): Worker {
  const worker = new Worker(path, { stdout: true, resourceLimits: TOOL_HEAP });
  worker.stdout.resume();
  return worker;
}

type Live = {
  readonly thread: ThreadLike;
  readonly waiting: Map<number, (result: ToolResult) => void>;
  /** いちばん後に始めた呼び出し (途絶えたときに疑う相手)。 */
  running: number | null;
  heard: number;
  beat: NodeJS.Timeout | null;
};

export function createToolThread({ spawn, drawers, stallMs, maxWaiting = Infinity, beatMs = 1000, report = () => undefined }: ToolThreadOptions): ToolRunner {
  let live: Live | null = null;
  let lastId = 0;

  /** スレッドを捨て、待っている呼び出しの全部に答える。 */
  const drop = (gone: Live, answer: (id: number) => string): void => {
    if (live === gone) live = null;
    if (gone.beat !== null) clearInterval(gone.beat);
    gone.beat = null;
    const waiting = [...gone.waiting];
    gone.waiting.clear();
    for (const [id, settle] of waiting) settle(failure(answer(id)));
  };

  const draw = (owner: Live, id: number, job: Promise<unknown>): void => {
    job.then(
      (value): ToThread => ({ type: 'drawn', id, ok: true, value }),
      (error: unknown): ToThread => ({ type: 'drawn', id, ok: false, message: reason(error) }),
    ).then((message) => {
      // 描いているあいだに止めたスレッドには返さない。
      if (live === owner) owner.thread.postMessage(message);
    }).catch(() => {
      report('道具のスレッドに図を渡せませんでした');
    });
  };

  const hear = (owner: Live, message: FromThread): void => {
    owner.heard = Date.now();
    if (message.type === 'started') owner.running = message.id;
    else if (message.type === 'png') draw(owner, message.id, drawers.png(message.svg, message.options));
    else if (message.type === 'done') {
      const settle = owner.waiting.get(message.id);
      owner.waiting.delete(message.id);
      if (owner.waiting.size === 0 && owner.beat !== null) {
        clearInterval(owner.beat);
        owner.beat = null;
      }
      settle?.(message.result);
    }
  };

  const start = (): Live => {
    const created: Live = { thread: spawn(), waiting: new Map(), running: null, heard: Date.now(), beat: null };
    created.thread.on('message', (message: FromThread) => hear(created, message));
    const lost = (): void => {
      if (live !== created) return;
      report('道具のスレッドが落ちました。次の呼び出しで立て直します');
      drop(created, () => CRASHED_MESSAGE);
    };
    created.thread.on('error', lost);
    created.thread.on('exit', lost);
    return created;
  };

  const watch = (watched: Live): void => {
    if (watched.beat !== null) return;
    watched.heard = Date.now();
    let ticked = Date.now();
    watched.beat = setInterval(() => {
      const time = Date.now();
      // 点呼そのものが遅れたなら、詰まっていたのは受け口のほう。届いている便りをまだ読めていないだけなので、数え直す。
      if (time - ticked > beatMs + stallMs / 2) watched.heard = time;
      ticked = time;
      if (time - watched.heard >= stallMs) {
        report('道具のスレッドの返事が途絶えたので、止めました');
        const suspect = watched.running;
        drop(watched, (id) => (id === suspect ? STALLED_MESSAGE : LOST_MESSAGE));
        void watched.thread.terminate();
        return;
      }
      watched.thread.postMessage({ type: 'ping' } satisfies ToThread);
    }, beatMs);
  };

  return (name, args, lang, caller = null) => {
    live ??= start();
    const current = live;
    if (current.waiting.size >= maxWaiting) return Promise.resolve(failure(CROWDED_MESSAGE));
    lastId += 1;
    const id = lastId;
    return new Promise<ToolResult>((resolve) => {
      // 渡せなければここで例外になり、約束が失敗で終わる (待ちには入れない)。
      current.thread.postMessage({ type: 'call', id, name, args, lang, caller } satisfies ToThread);
      current.waiting.set(id, resolve);
      watch(current);
    });
  };
}
