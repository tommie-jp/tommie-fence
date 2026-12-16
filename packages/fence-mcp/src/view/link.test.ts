import { fileURLToPath } from 'node:url';
import { AppBridge } from '@modelcontextprotocol/ext-apps/app-bridge';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VIEW_MIME, VIEW_URI } from '../core/view.ts';
import { collectLibrary } from '../host/library.ts';
import { createServer } from '../server.ts';
import { UI_PROTOCOL_VERSION, createLink } from './link.ts';
import type { Bag, Link } from './link.ts';
import { modelOf } from './model.ts';

/**
 * 画面の決まり (`link.ts`) を、**公式の宿主側の実装** (`@modelcontextprotocol/ext-apps` の `AppBridge`) と直につないで試す。
 * 宿主の後ろには本物のサーバー (TeX と PNG は偽物) がいて、画面からの `tools/call` はそこまで届く。
 */
const library = collectLibrary(fileURLToPath(new URL('../../../..', import.meta.url)));
const server = createServer({
  library,
  drawers: {
    tex: () => Promise.resolve({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>' }),
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
  view: '<!doctype html><main id="app"></main>',
});
const client = new Client({ name: 'fence-mcp-host', version: '0' });

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');

const seen = {
  inputs: [] as Bag[],
  results: [] as Bag[],
  contexts: [] as Bag[],
  cancelled: 0,
};

let bridge: AppBridge;
let link: Link;

beforeAll(async () => {
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);

  bridge = new AppBridge(client, { name: 'host', version: '0' }, { openLinks: {}, serverTools: {} }, {
    hostContext: { theme: 'dark', locale: 'ja-JP' },
  });
  /** 宿主と画面をつなぐ道 (本物は枠どうしの postMessage)。 */
  const wire: Transport = {
    start: () => Promise.resolve(),
    close: () => Promise.resolve(),
    send: (message) => {
      queueMicrotask(() => link.receive(message));
      return Promise.resolve();
    },
  };
  link = createLink((message) => {
    queueMicrotask(() => wire.onmessage?.(message as JSONRPCMessage));
  }, { name: 'tommie-fence-figure', version: '0' }, {
    onInput: (args) => seen.inputs.push(args),
    onResult: (result) => seen.results.push(result),
    onContext: (context) => seen.contexts.push(context),
    onCancelled: () => {
      seen.cancelled += 1;
    },
  });
  await bridge.connect(wire);
});

afterAll(async () => {
  await bridge.close();
  await client.close();
});

describe('会話の中に図を出す画面 (サーバーの側)', () => {
  it('図を描く道具だけに「結果はこの画面で見せる」と書き添える', async () => {
    const { tools } = await client.listTools();
    const marked = tools.filter(({ _meta }) => _meta !== undefined).map(({ name }) => name);
    expect(marked).toEqual(['fence_render']);
    const render = tools.find(({ name }) => name === 'fence_render');
    expect(render?._meta).toEqual({ ui: { resourceUri: VIEW_URI }, 'ui/resourceUri': VIEW_URI });
  });

  it('画面は MCP Apps の MIME タイプのリソースで、外への申告を書かない (外からは何も読まない)', async () => {
    const { resources } = await client.listResources();
    const listed = resources.find(({ uri }) => uri === VIEW_URI);
    expect(listed).toMatchObject({ mimeType: VIEW_MIME, _meta: { ui: { prefersBorder: true } } });
    const { contents } = await client.readResource({ uri: VIEW_URI });
    expect(contents).toEqual([{ uri: VIEW_URI, mimeType: VIEW_MIME, text: '<!doctype html><main id="app"></main>', _meta: { ui: { prefersBorder: true } } }]);
  });

  it('画面を渡さないサーバーは、書き添えもリソースも出さない', async () => {
    const plain = createServer({ library, drawers: { tex: () => Promise.reject(new Error('x')), png: () => Promise.reject(new Error('x')) } });
    const other = new Client({ name: 'plain', version: '0' });
    const [near, far] = InMemoryTransport.createLinkedPair();
    await Promise.all([plain.connect(far), other.connect(near)]);
    const { tools } = await other.listTools();
    expect(tools.every(({ _meta }) => _meta === undefined)).toBe(true);
    const { resources } = await other.listResources();
    expect(resources.some(({ uri }) => uri.startsWith('ui://'))).toBe(false);
    await other.close();
  });
});

describe('画面の決まり (公式の宿主側の実装を相手に)', () => {
  it('握手をして、宿主にできることとまわりの様子を受け取る', async () => {
    const initialized = vi.fn();
    bridge.oninitialized = initialized;
    const welcome = await link.start();
    expect(welcome.capabilities).toMatchObject({ openLinks: {}, serverTools: {} });
    expect(welcome.context).toMatchObject({ theme: 'dark', locale: 'ja-JP' });
    await vi.waitFor(() => expect(initialized).toHaveBeenCalledTimes(1));
    expect(bridge.getAppVersion()).toEqual({ name: 'tommie-fence-figure', version: '0' });
    expect(UI_PROTOCOL_VERSION).toBe('2026-01-26');
  });

  it('道具の引数と結果が届き、結果から図と画像が読める', async () => {
    const args = { markdown: PERF };
    const result = await client.callTool({ name: 'fence_render', arguments: args });
    await bridge.sendToolInput({ arguments: args });
    await bridge.sendToolResult(result as Parameters<AppBridge['sendToolResult']>[0]);
    await vi.waitFor(() => expect(seen.results).toHaveLength(1));
    expect(seen.inputs).toEqual([args]);
    const [got] = seen.results;
    const model = modelOf(got ?? {});
    expect(model.figures).toHaveLength(1);
    expect(model.figures[0]).toMatchObject({ index: 1, kind: 'perfboard', ok: true, rendered: true, image: `data:image/png;base64,${Buffer.from('png').toString('base64')}` });
    expect(model.figures[0]?.link).toMatch(/^https:\/\/tommie-jp\.github\.io\/tommie-fence\/#perfboard\//);
    expect(model.missingImages).toBe(false);
  });

  it('画面から道具を呼ぶと、宿主を通ってサーバーまで届く', async () => {
    const result = await link.callTool('fence_render', { markdown: PERF, format: 'png' });
    expect(modelOf(result).figures[0]).toMatchObject({ rendered: true });
    expect(modelOf(result).missingImages).toBe(false);
  });

  it('リンクを開く頼みと、大きさの知らせが宿主に届く', async () => {
    const opened = vi.fn((_asked: { url: string }) => Promise.resolve({}));
    bridge.onopenlink = opened;
    const sized = vi.fn();
    bridge.onsizechange = sized;
    await link.openLink('https://tommie-jp.github.io/tommie-fence/#perfboard/eA');
    expect(opened.mock.calls[0]?.[0]).toEqual({ url: 'https://tommie-jp.github.io/tommie-fence/#perfboard/eA' });
    link.sizeChanged(320.4, 480.2);
    await vi.waitFor(() => expect(sized).toHaveBeenCalledWith({ width: 321, height: 481 }));
  });

  it('宿主が断ったら、頼みは失敗として返る', async () => {
    bridge.onopenlink = () => Promise.reject(new Error('not allowed'));
    await expect(link.openLink('https://tommie-jp.github.io/tommie-fence/#x')).rejects.toThrow('not allowed');
  });

  it('まわりの様子が変わった・取り消された、の知らせを受け取り、終わる前の合図に答える', async () => {
    await bridge.sendHostContextChange({ theme: 'light' });
    await bridge.sendToolCancelled({ reason: 'user' });
    await vi.waitFor(() => expect(seen.cancelled).toBe(1));
    expect(seen.contexts).toEqual([{ theme: 'light' }]);
    await expect(bridge.teardownResource({})).resolves.toEqual({});
  });
});

describe('画面の決まり (決まりに合わない字)', () => {
  it('決まりに合わない物は捨て、知らない頼みごとには「知らない」と答える', () => {
    const posted: Bag[] = [];
    const lone = createLink((message) => posted.push(message), { name: 'x', version: '0' });
    lone.receive(null);
    lone.receive('text');
    lone.receive({ jsonrpc: '1.0', method: 'ping', id: 1 });
    lone.receive({ jsonrpc: '2.0', id: 99, result: {} });
    lone.receive({ jsonrpc: '2.0', method: 'ui/notifications/unknown' });
    expect(posted).toEqual([]);
    lone.receive({ jsonrpc: '2.0', id: 'a', method: 'ping' });
    lone.receive({ jsonrpc: '2.0', id: 7, method: 'tools/list' });
    expect(posted).toEqual([
      { jsonrpc: '2.0', id: 'a', result: {} },
      { jsonrpc: '2.0', id: 7, error: { code: -32601, message: 'Method not found: tools/list' } },
    ]);
  });

  it('返事が来なければ、待つのをやめる', async () => {
    vi.useFakeTimers();
    const lone = createLink(() => undefined, { name: 'x', version: '0' });
    const waiting = lone.start();
    const failed = expect(waiting).rejects.toThrow('ui/initialize: no answer');
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    vi.useRealTimers();
  });
});
