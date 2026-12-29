import { parentPort } from 'node:worker_threads';
import type { Png } from './core/render.ts';
import { libraryNear } from './host/library.ts';
import { HTTP_LIMITS } from './host/config.ts';
import { kicadDirOf, simOf } from './host/env.ts';
import { serverKicad } from './host/kicad.ts';
import { simulatorNear } from './host/simulator.ts';
import type { FromThread, ToThread } from './host/toolThread.ts';
import { whereOf } from './host/where.ts';
import { toolsOf } from './tools.ts';
import type { Tool } from './tools.ts';
import type { ServerLang } from './words/index.ts';

/**
 * 道具のスレッドの入口 (公開版)。束ねると `dist/tool-worker.cjs`。立てる・止めるのは `host/toolThread.ts`。
 * 絵は受け口の側に頼む。**手元のファイルを読む口 (`local`) は渡さない。** KiCad の記号は、置き場を名指ししたとき (`FENCE_MCP_KICAD`) だけ引く。
 */
if (parentPort === null) throw new Error('道具のスレッドとして起こしてください');
const port = parentPort;
const say = (message: FromThread): void => port.postMessage(message);

type Asked = { readonly resolve: (value: unknown) => void; readonly reject: (error: Error) => void };
const asked = new Map<number, Asked>();
let lastDraw = 0;

function ask<T>(message: (id: number) => FromThread): Promise<T> {
  lastDraw += 1;
  const id = lastDraw;
  return new Promise<T>((resolve, reject) => {
    asked.set(id, { resolve: (value) => resolve(value as T), reject });
    say(message(id));
  });
}

const library = libraryNear(__dirname);
// 日本語と英語の表で、同じ 1 つの順番待ちを使う。
const simulating = simulatorNear(__dirname, simOf(process.env), HTTP_LIMITS.simulateMemoryKb);
// 引けるかは、受け口が始まる前に確かめてある (http.ts)。
const kicadDir = kicadDirOf(process.env);
const tools = (lang: ServerLang): ReadonlyMap<string, Tool> => new Map(toolsOf({
  library,
  drawers: {
    // 便りで渡すと Buffer は Uint8Array になる。
    png: async (svg, options) => {
      const png = await ask<Omit<Png, 'data'> & { readonly data: Uint8Array }>((id) => ({ type: 'png', id, svg, options }));
      return { ...png, data: Buffer.from(png.data) };
    },
  },
  ...simulating,
  ...(kicadDir === null ? {} : { kicad: serverKicad(kicadDir) }),
  onFailure: (error) => {
    console.error(`fence-mcp: 道具の中で失敗しました: ${whereOf(error)}`);
  },
}, lang).map((tool) => [tool.name, tool]));
const tables: Readonly<Record<ServerLang, ReadonlyMap<string, Tool>>> = { ja: tools('ja'), en: tools('en') };

async function call({ id, name, args, lang, caller }: Extract<ToThread, { type: 'call' }>): Promise<void> {
  say({ type: 'started', id });
  const tool = tables[lang].get(name);
  const result = tool === undefined
    ? { content: [{ type: 'text' as const, text: 'その名前の道具はありません' }], isError: true }
    : await tool.run(args, caller);
  say({ type: 'done', id, result });
}

port.on('message', (message: ToThread) => {
  if (message.type === 'ping') {
    say({ type: 'pong' });
  } else if (message.type === 'call') {
    void call(message);
  } else {
    const waiting = asked.get(message.id);
    asked.delete(message.id);
    if (message.ok) waiting?.resolve(message.value);
    else waiting?.reject(new Error(message.message));
  }
});
