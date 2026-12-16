import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';
import { CRASHED_MESSAGE, CROWDED_MESSAGE, LOST_MESSAGE, STALLED_MESSAGE, createToolThread } from './toolThread.ts';
import type { FromThread, ThreadLike, ToThread } from './toolThread.ts';
import type { Drawers } from '../core/render.ts';
import type { ToolResult } from '../tools.ts';

/** 道具のスレッドの偽物。届いた便りを溜め、試験が好きな便りを返す。 */
class FakeThread extends EventEmitter {
  readonly got: ToThread[] = [];
  readonly terminate = vi.fn(() => Promise.resolve(1));
  postMessage(message: ToThread): void {
    this.got.push(message);
  }
  say(message: FromThread): void {
    this.emit('message', message);
  }
}

const drawers: Drawers = {
  tex: (tex) => Promise.resolve({ ok: true, svg: `<svg>${tex}</svg>` }),
  png: () => Promise.reject(new Error('焼けない')),
};
const said = ({ content: [first] }: ToolResult): string => (first?.type === 'text' ? first.text : '');

function setup(stallMs = 60_000, maxWaiting?: number): { run: ReturnType<typeof createToolThread>; threads: FakeThread[]; reports: string[] } {
  const threads: FakeThread[] = [];
  const reports: string[] = [];
  const run = createToolThread({
    spawn: () => {
      const thread = new FakeThread();
      threads.push(thread);
      return thread as unknown as ThreadLike;
    },
    drawers, stallMs, ...(maxWaiting === undefined ? {} : { maxWaiting }), beatMs: 10, report: (message) => reports.push(message),
  });
  return { run, threads, reports };
}

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });

describe('道具のスレッド', () => {
  it('同じスレッドを使い回し、返事を呼び出しごとに返す', async () => {
    const { run, threads } = setup();
    const first = run('a', {}, 'ja');
    const second = run('b', {}, 'en');
    threads[0]?.say({ type: 'done', id: 2, result: ok('b') });
    threads[0]?.say({ type: 'done', id: 1, result: ok('a') });
    expect(said(await first)).toBe('a');
    expect(said(await second)).toBe('b');
    expect(threads).toHaveLength(1);
  });

  it('図を頼まれたら受け口の側で描いて返す。描けなければ理由を返す', async () => {
    const { run, threads } = setup();
    const done = run('fence_render', {}, 'ja');
    threads[0]?.say({ type: 'tex', id: 1, tex: 'x' });
    threads[0]?.say({ type: 'png', id: 2, svg: '', options: { scale: 1, maxSide: 1 } });
    await tick(5);
    const drawn = threads[0]?.got.filter(({ type }) => type === 'drawn');
    expect(drawn).toEqual([
      { type: 'drawn', id: 1, ok: true, value: { ok: true, svg: '<svg>x</svg>' } },
      { type: 'drawn', id: 2, ok: false, message: '焼けない' },
    ]);
    threads[0]?.say({ type: 'done', id: 1, result: ok('') });
    await done;
  });

  it('便りが途絶えたら止める。最後に始めた呼び出しと、巻き添えの呼び出しに違う文で答え、次は立て直す', async () => {
    const { run, threads, reports } = setup(40);
    const other = run('a', {}, 'ja');
    const heavy = run('b', {}, 'ja');
    threads[0]?.say({ type: 'started', id: 1 });
    threads[0]?.say({ type: 'started', id: 2 });

    expect(said(await heavy)).toBe(STALLED_MESSAGE);
    expect(said(await other)).toBe(LOST_MESSAGE);
    expect((await heavy).isError).toBe(true);
    expect(threads[0]?.terminate).toHaveBeenCalledOnce();
    expect(reports).toHaveLength(1);

    threads[0]?.emit('exit', 1);
    const next = run('a', {}, 'ja');
    expect(threads).toHaveLength(2);
    threads[1]?.say({ type: 'done', id: 3, result: ok('直った') });
    expect(said(await next)).toBe('直った');
  });

  it('点呼に答えているあいだは、1 回の呼び出しが長くても止めない', async () => {
    const { run, threads } = setup(40);
    const slow = run('fence_render', {}, 'ja');
    for (let i = 0; i < 10; i += 1) {
      await tick(10);
      threads[0]?.say({ type: 'pong' });
    }
    expect(threads[0]?.terminate).not.toHaveBeenCalled();
    threads[0]?.say({ type: 'done', id: 1, result: ok('描けた') });
    expect(said(await slow)).toBe('描けた');
  });

  it('受け口のほうが詰まっていただけなら、止めない', async () => {
    const { run, threads } = setup(100);
    const call = run('a', {}, 'ja');
    await tick(20);
    const until = Date.now() + 200;
    while (Date.now() < until); // 受け口を塞ぐ
    await tick(15);
    expect(threads[0]?.terminate).not.toHaveBeenCalled();
    threads[0]?.say({ type: 'done', id: 1, result: ok('無事') });
    expect(said(await call)).toBe('無事');
  });

  it('待てる数を越えた呼び出しは、すぐ断る', async () => {
    const { run, threads } = setup(60_000, 1);
    const first = run('a', {}, 'ja');
    expect(said(await run('b', {}, 'ja'))).toBe(CROWDED_MESSAGE);
    threads[0]?.say({ type: 'done', id: 1, result: ok('a') });
    expect(said(await first)).toBe('a');
  });

  it('本物のスレッドが止まらない計算に入っても、受け口は動き続け、打ち切って答える', async () => {
    const run = createToolThread({
      spawn: () => new Worker("const { parentPort } = require('node:worker_threads'); parentPort.on('message', ({ id }) => { parentPort.postMessage({ type: 'started', id }); for (;;); });", { eval: true }),
      drawers, stallMs: 300, beatMs: 20,
    });
    expect(said(await run('fence_check', {}, 'ja'))).toBe(STALLED_MESSAGE);
  });

  it('スレッドが落ちたら、待っている呼び出しに答えて、次は立て直す', async () => {
    const { run, threads } = setup();
    const lost = run('a', {}, 'ja');
    threads[0]?.emit('error', new Error('out of memory'));
    threads[0]?.emit('exit', 1);
    expect(said(await lost)).toBe(CRASHED_MESSAGE);
    void run('a', {}, 'ja');
    expect(threads).toHaveLength(2);
    threads[1]?.emit('exit', 0);
  });
});
