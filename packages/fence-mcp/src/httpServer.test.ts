import { createServer as createHttpServer, request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client as ModernClient, StreamableHTTPClientTransport as ModernTransport } from '@modelcontextprotocol/client';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, describe, expect, it } from 'vitest';
import { collectLibrary } from './host/library.ts';
import { VERSION } from './core/version.ts';
import { CLIENT_BUSY_MESSAGE } from './host/fairRunner.ts';
import { createListener } from './httpServer.ts';
import type { AccessEntry, HttpOptions } from './httpServer.ts';
import { MODERN_PROTOCOL_VERSIONS } from './mcpHttp.ts';

/**
 * 公開版の受け口を、同じプロセスの中で本物の HTTP に載せて呼ぶ (TeX と PNG は偽物)。
 * 束ねた物を起こして本物の TeX を通すのは `e2e.test.ts`。
 */
const library = collectLibrary(fileURLToPath(new URL('../../..', import.meta.url)));
const host: HttpOptions['host'] = {
  library,
  drawers: {
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
};

const opened: Server[] = [];

type Opened = { readonly url: string; readonly log: AccessEntry[]; readonly clock: { now: number } };

/** 受け口を空いているポートで開く。時計は試験が進める (回数の上限は 1 分の窓で数える)。 */
async function open(over: Partial<Pick<HttpOptions, 'limits' | 'host' | 'run'>> & Partial<HttpOptions['config']> = {}): Promise<Opened> {
  const log: AccessEntry[] = [];
  const clock = { now: Date.parse('2026-12-16T00:00:00Z') };
  const { limits, host: mine = host, run, ...config } = over;
  const server = createHttpServer(createListener({
    host: mine,
    config: { allowedHosts: [], trustProxy: false, ratePerMinute: 1000, ...config },
    log: (entry) => log.push(entry),
    now: () => clock.now,
    ...(limits === undefined ? {} : { limits }),
    ...(run === undefined ? {} : { run }),
  }));
  opened.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, log, clock };
}

afterAll(async () => {
  await Promise.all(opened.map((server) => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  })));
});

const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`${url}/mcp`, { method: 'POST', headers: { ...HEADERS, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

const callTool = (name: string, args: Record<string, unknown>, id = 1): unknown => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

/** ログは応答を返し終えた後に書かれる。書かれるまで少し待つ。 */
async function logged(log: readonly AccessEntry[], count: number): Promise<readonly AccessEntry[]> {
  for (let tries = 0; tries < 100 && log.length < count; tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  return log;
}

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');
/** ログに出てはいけない字。図の中身に 1 つだけ入れる。 */
const SECRET = 'HIMITSU1234';

describe('公開版の受け口 (Streamable HTTP)', () => {
  it('/ は fence-mcp と ngspice の版を言う。ngspice の版が分からなくても答える', async () => {
    const withEngine = (engine: () => Promise<{ name: 'process'; version: string } | null>) =>
      ({ ...host, simulator: Object.assign(() => Promise.resolve('busy' as const), { engine }) });
    const about = async (mine: HttpOptions['host']): Promise<string> => (await fetch((await open({ host: mine })).url)).text();
    expect(await about(withEngine(() => Promise.resolve({ name: 'process', version: '44.2' })))).toContain(`fence-mcp ${VERSION}、ngspice 44.2)`);
    expect(await about(withEngine(() => Promise.reject(new Error('無い'))))).toContain(`fence-mcp ${VERSION})`);
    expect(await about(host)).not.toContain('ngspice');
  });

  it('MCP のクライアントからつながる。計算の口を渡さなければ道具は 6 つで、path は現れない', async () => {
    const { url } = await open();
    const client = new Client({ name: 'fence-mcp-test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));

    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(['fence_guide', 'fence_examples', 'fence_check', 'fence_compare', 'fence_parts', 'fence_render']);
    for (const tool of tools) expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain('path');

    const result = await client.callTool({ name: 'fence_check', arguments: { markdown: PERF } });
    expect(result.isError).toBeFalsy();
    expect((result.structuredContent as { ok: boolean }).ok).toBe(true);
    // 状態を持たない: セッションの番号を配らない。
    expect(client.transport?.sessionId).toBeUndefined();
    await client.close();
  });

  it('握手なしの 1 回きりの要求にも答える (状態を持たない)', async () => {
    const { url } = await open();
    const response = await post(url, callTool('fence_guide', {}));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('mcp-session-id')).toBeNull();
    const { result } = (await response.json()) as { result: { content: { text: string }[] } };
    expect(result.content[0]?.text).toContain('circuit');
  });

  it('描いた図の刻印に、fence-mcp の版と、User-Agent から読んだ AI のアプリの名前を入れる', async () => {
    const { url } = await open();
    const stampOf = async (headers: Record<string, string>): Promise<string | undefined> => {
      const response = await post(url, callTool('fence_render', { markdown: PERF, format: 'svg' }), headers);
      const { result } = (await response.json()) as { result: { content: { text: string }[] } };
      return />(perfboard-fence [^<]*)<\/text>/.exec(result.content[1]?.text ?? '')?.[1];
    };
    expect(await stampOf({ 'user-agent': 'claude-code/2.1.355 (cli)' })).toMatch(new RegExp(` · fence-mcp ${VERSION} · Claude Code$`));
    expect(await stampOf({ 'user-agent': 'node' })).toMatch(new RegExp(` · fence-mcp ${VERSION}$`));
  });

  it('path を書いても読まない (サーバーの上のファイルを開く口が無い)', async () => {
    const { url } = await open();
    const response = await post(url, callTool('fence_check', { path: '/etc/passwd' }));
    const { result } = (await response.json()) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).not.toContain('root:');
  });

  it('POST のほかは受け付けない (送り続ける口も、セッションを閉じる口も無い)', async () => {
    const { url } = await open();
    for (const method of ['GET', 'DELETE']) {
      const response = await fetch(`${url}/mcp`, { method, headers: { accept: 'text/event-stream' } });
      expect(response.status).toBe(405);
      expect(response.headers.get('allow')).toBe('POST, OPTIONS');
    }
  });

  it('生きているかを答える道と、何のサーバーかを言う道がある。ほかの道は無い', async () => {
    const { url } = await open();
    const health = await fetch(`${url}/healthz`);
    expect([health.status, await health.text()]).toEqual([200, 'ok\n']);
    const about = await (await fetch(url)).text();
    expect(about).toContain('/mcp');
    // 手前の中継でキーを確かめて公開することがある。どの置き方でも正しいことだけを言う。
    expect(about).not.toContain('認証なし');
    expect((await fetch(`${url}/admin`)).status).toBe(404);
  });

  it('ブラウザーの中のクライアントからも呼べる (CORS)', async () => {
    const { url } = await open();
    const preflight = await fetch(`${url}/mcp`, { method: 'OPTIONS', headers: { origin: 'https://example.com', 'access-control-request-method': 'POST' } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');
    const allowed = preflight.headers.get('access-control-allow-headers');
    for (const header of ['mcp-protocol-version', 'mcp-method', 'mcp-name']) expect(allowed).toContain(header);
    const response = await post(url, callTool('fence_guide', {}), { origin: 'https://example.com' });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('大きすぎる要求は 413 で断る (長さを名乗った要求も、名乗らずに送り続ける要求も)', async () => {
    const { url, log } = await open({ limits: { bodyBytes: 1000, inFlight: 16 } });
    const big = callTool('fence_check', { markdown: 'x'.repeat(2000) });
    expect((await post(url, big)).status).toBe(413);

    const chunks = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 4; index += 1) controller.enqueue(new TextEncoder().encode('y'.repeat(500)));
        controller.close();
      },
    });
    const streamed = await fetch(`${url}/mcp`, { method: 'POST', headers: HEADERS, body: chunks, duplex: 'half' } as RequestInit);
    expect(streamed.status).toBe(413);
    expect((await logged(log, 2)).map(({ status }) => status)).toEqual([413, 413]);
  });

  it('JSON でない本文は 400 で断る', async () => {
    const { url } = await open();
    const response = await post(url, '{"jsonrpc": ');
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: number } }).error.code).toBe(-32700);
  });

  it('回数の上限: 1 分の数を越えたら 429 で断り、1 分たてばまた受ける', async () => {
    const { url, clock } = await open({ ratePerMinute: 3 });
    const statuses: number[] = [];
    for (let index = 0; index < 4; index += 1) statuses.push((await post(url, callTool('fence_guide', {}))).status);
    expect(statuses).toEqual([200, 200, 200, 429]);

    const refused = await post(url, callTool('fence_guide', {}));
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    // 生きているかの道は数えない。
    expect((await fetch(`${url}/healthz`)).status).toBe(200);

    clock.now += 60_000;
    expect((await post(url, callTool('fence_guide', {}))).status).toBe(200);
  });

  it('回数の上限: まとめて送られた要求は、入っている数だけ数える', async () => {
    const { url } = await open({ ratePerMinute: 3 });
    const batch = [1, 2, 3, 4].map((id) => callTool('fence_guide', {}, id));
    expect((await post(url, batch)).status).toBe(429);
  });

  it('回数の上限: 手前に中継がいるときは、中継が教える住所ごとに数える', async () => {
    const { url } = await open({ ratePerMinute: 1, trustProxy: true });
    const from = (address: string): Promise<Response> => post(url, callTool('fence_guide', {}), { 'x-forwarded-for': `203.0.113.99, ${address}` });
    expect((await from('198.51.100.1')).status).toBe(200);
    expect((await from('198.51.100.1')).status).toBe(429);
    // 左側は相手が自由に書ける。右端 (中継が足した 1 つ) が違えば別の相手。
    expect((await from('198.51.100.2')).status).toBe(200);
  });

  it('同時に抱える数の上限を越えたら 503 で断る', async () => {
    const { url } = await open({ limits: { bodyBytes: 1_000_000, inFlight: 0 } });
    const response = await post(url, callTool('fence_guide', {}));
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('1');
  });

  it('名前を決めてあるときは、ほかの名前 (Host) で来た要求を断る。生きているかの道は断らない', async () => {
    const { url } = await open({ allowedHosts: ['mcp.example.com'] });
    expect((await post(url, callTool('fence_guide', {}))).status).toBe(403);
    expect((await fetch(`${url}/healthz`)).status).toBe(200);

    const { url: local } = await open({ allowedHosts: ['127.0.0.1'] });
    expect((await post(local, callTool('fence_guide', {}))).status).toBe(200);
  });

  it('AI が読む言葉は、アドレスの ?lang= が先、無ければ設定、それも無ければ日本語', async () => {
    const titleAt = async (address: string): Promise<string | undefined> => {
      const client = new Client({ name: 'fence-mcp-test', version: '0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(address)));
      const { tools } = await client.listTools();
      await client.close();
      return tools[0]?.title;
    };
    const { url } = await open();
    expect(await titleAt(`${url}/mcp`)).toBe('tommie-fence の書き方');
    expect(await titleAt(`${url}/mcp?lang=en`)).toBe('How to write tommie-fence');
    // 知らない言葉は無かったことにする (断らない — アドレスに余分な字が付いても動く)。
    expect(await titleAt(`${url}/mcp?lang=fr`)).toBe('tommie-fence の書き方');

    const { url: english, log } = await open({ lang: 'en' });
    expect(await titleAt(`${english}/mcp`)).toBe('How to write tommie-fence');
    expect(await titleAt(`${english}/mcp?lang=ja`)).toBe('tommie-fence の書き方');
    // 記録の道には ?lang= を書かない (決まった語だけ)。
    expect(new Set((await logged(log, 2)).map(({ path }) => path))).toEqual(new Set(['/mcp']));
  });

  it('400 で断った要求には、理由を決まった語で残す (版の探り・知らない版・読めない JSON・ほか)', async () => {
    const { url, log } = await open();
    const future = { 'mcp-protocol-version': '2099-01-01' };
    const statuses = [
      await post(url, { jsonrpc: '2.0', id: 1, method: 'server/discover', params: {} }, future),
      await post(url, callTool('fence_guide', {}), future),
      await post(url, '{"jsonrpc": ', future),
      await post(url, { hello: SECRET }),
      await post(url, callTool('fence_guide', {})),
    ].map(({ status }) => status);
    expect(statuses).toEqual([400, 400, 400, 400, 200]);

    const entries = await logged(log, 5);
    expect(entries.map(({ rpc, refused }) => ({ rpc, refused }))).toEqual([
      { rpc: 'server/discover', refused: 'version' },
      { rpc: 'tools/call', refused: 'version' },
      { rpc: undefined, refused: 'json' },
      { rpc: 'other', refused: 'other' },
      { rpc: 'tools/call', refused: undefined },
    ]);
    // 相手が書いた版の字は残さない。
    expect(JSON.stringify(entries)).not.toContain('2099');
    expect(JSON.stringify(entries)).not.toContain(SECRET);
  });

  it('ログに残すのは決まった語と数だけ。図の中身も、要求の中の字も、相手の住所も書かない', async () => {
    const { url, log } = await open();
    const markdown = PERF.replace('R1: resistor c3 c7 330', `R1: resistor c3 c7 330 "${SECRET}"`);
    await post(url, callTool('fence_check', { markdown, name: SECRET }), { 'x-forwarded-for': '203.0.113.7' });
    await post(url, callTool(SECRET, {}));
    await post(url, { jsonrpc: '2.0', id: 1, method: SECRET });
    await post(url, `{"${SECRET}": `);
    await fetch(`${url}/${SECRET}?q=${SECRET}`, { method: 'PUT' });

    const entries = await logged(log, 5);
    expect(entries.map(({ method, path, status, rpc, tool }) => ({ method, path, status, rpc, tool }))).toEqual([
      { method: 'POST', path: '/mcp', status: 200, rpc: 'tools/call', tool: 'fence_check' },
      { method: 'POST', path: '/mcp', status: 200, rpc: 'tools/call', tool: undefined },
      { method: 'POST', path: '/mcp', status: 200, rpc: 'other', tool: undefined },
      { method: 'POST', path: '/mcp', status: 400, rpc: undefined, tool: undefined },
      { method: 'PUT', path: 'other', status: 404, rpc: undefined, tool: undefined },
    ]);
    expect(entries[0]?.bytesIn).toBeGreaterThan(markdown.length);
    const written = JSON.stringify(entries);
    expect(written).not.toContain(SECRET);
    expect(written).not.toContain('203.0.113.7');
    expect(written).not.toContain('127.0.0.1');
    expect(written).not.toContain('resistor');
  });
});

/** 2026-07-28 版の要求。握手が無く、要求 1 つずつが版と自分の名前を名乗る。 */
const modern = (url: string, method: string, params: Record<string, unknown> = {}): Promise<Response> => post(url, {
  jsonrpc: '2.0',
  id: 1,
  method,
  params: {
    ...params,
    _meta: {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'fence-mcp-test', version: '0' },
      'io.modelcontextprotocol/clientCapabilities': {},
    },
  },
}, { 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, ...(typeof params.name === 'string' ? { 'mcp-name': params.name } : {}) });

describe('2026-07-28 版の相手', () => {
  it('公式のクライアントが、握手なしでつながり、道具を呼べる。断った要求は残らない', async () => {
    const { url, log } = await open();
    const client = new ModernClient({ name: 'fence-mcp-test', version: '0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(new ModernTransport(new URL(`${url}/mcp`)));
    expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28');
    expect((await client.listTools()).tools).toHaveLength(6);
    const result = await client.callTool({ name: 'fence_check', arguments: { markdown: PERF } });
    expect(result.isError).not.toBe(true);
    expect((await client.listResources()).resources.length).toBeGreaterThan(0);
    await client.close();

    const entries = await logged(log, 4);
    expect(entries.map(({ status, rpc }) => [status, rpc])).toEqual([
      [200, 'server/discover'], [200, 'tools/list'], [200, 'tools/call'], [200, 'resources/list'],
    ]);
  });

  it('答えられると言う版は、記録の判定に使う一覧と同じ', async () => {
    const { url } = await open();
    const { result } = await (await modern(url, 'server/discover')).json() as { result: { supportedVersions: string[]; capabilities: unknown } };
    expect(result.supportedVersions).toEqual(MODERN_PROTOCOL_VERSIONS);
    // 変わったことを知らせると名乗ると、相手が知らせを待つ要求を開いたままにする。
    expect(JSON.stringify(result.capabilities)).not.toContain('"listChanged":true');
  });

  it('知らせを待つ要求 (subscriptions/listen) は、開いたままにせずに断る', async () => {
    const { url, log } = await open({ limits: { bodyBytes: 1_000_000, inFlight: 1 } });
    const refused = await modern(url, 'subscriptions/listen', { notifications: { toolsListChanged: true } });
    expect(await refused.text()).toContain('"error"');
    expect((await logged(log, 1))[0]?.rpc).toBe('subscriptions/listen');
    // 枠は 1 つだけ。空いていなければ 503 になる。
    expect((await modern(url, 'tools/call', { name: 'fence_guide', arguments: {} })).status).toBe(200);
  });

  it.each(['新しい版', '古い版'])('中の失敗は 500 で返し、文面でなく場所を記録に残す (%s)', async (era) => {
    let broken = false;
    const log: AccessEntry[] = [];
    const failing: HttpOptions['host'] = {
      ...host,
      get library() {
        if (broken) throw new TypeError(SECRET);
        return library;
      },
    };
    const server = createHttpServer(createListener({
      host: failing,
      config: { allowedHosts: [], trustProxy: false, ratePerMinute: 1000 },
      log: (entry) => log.push(entry),
    }));
    opened.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    broken = true;
    const response = era === '新しい版' ? await modern(url, 'tools/list') : await post(url, callTool('fence_guide', {}));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain(SECRET);
    const [entry] = await logged(log, 1);
    expect(entry?.error).toContain('TypeError');
    expect(JSON.stringify(entry)).not.toContain(SECRET);
  });
});

/** 本文を送りかけたまま止める相手。 */
function stall(url: string, from: string): { readonly status: Promise<number>; readonly stop: () => void } {
  const req = request(`${url}/mcp`, { method: 'POST', headers: { ...HEADERS, 'content-length': '1000', 'x-forwarded-for': from } });
  const status = new Promise<number>((resolve) => {
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', () => resolve(0));
  });
  req.write('{');
  return { status, stop: () => req.destroy() };
}

describe('ゆっくり送る相手と、中の失敗', () => {
  it('受け取り中の要求は、道具を動かす枠を使わない。相手 1 人の数には上限がある', async () => {
    const { url } = await open({ trustProxy: true, limits: { bodyBytes: 10_000, inFlight: 1, receiving: 10, receivingPerClient: 2 } });
    const slow = [stall(url, '192.0.2.1'), stall(url, '192.0.2.1')];
    await new Promise((resolve) => setTimeout(resolve, 50));

    // 同じ相手の 3 本めは断り、ほかの相手はふつうに使える。
    expect(await stall(url, '192.0.2.1').status).toBe(503);
    const other = await post(url, callTool('fence_check', { markdown: PERF }), { 'x-forwarded-for': '192.0.2.2' });
    expect(other.status).toBe(200);

    for (const { stop } of slow) stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const again = await post(url, callTool('fence_check', { markdown: PERF }), { 'x-forwarded-for': '192.0.2.1' });
    expect(again.status).toBe(200);
  });

  it('道具を動かす口を渡すと、そこで動かす (道具の名前・引数・言葉を渡す)', async () => {
    const calls: unknown[] = [];
    const server = createHttpServer(createListener({
      host,
      config: { allowedHosts: [], trustProxy: false, ratePerMinute: 1000 },
      run: (name, args, lang) => {
        calls.push([name, args, lang]);
        return Promise.resolve({ content: [{ type: 'text', text: '別の所' }] });
      },
    }));
    opened.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp?lang=en`, {
      method: 'POST', headers: HEADERS, body: JSON.stringify(callTool('fence_guide', { kind: 'vna' })),
    });
    expect(await res.text()).toContain('別の所');
    expect(calls).toEqual([['fence_guide', { kind: 'vna' }, 'en']]);
  });
});

/** 条件が成り立つまで少し待つ。 */
async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 400 && !done(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  expect(done()).toBe(true);
}

const countOf = (text: string, word: string): number => text.split(word).length - 1;

describe('道具の順番待ちを、相手 1 人に埋めさせない', () => {
  it('相手 1 人が同時に頼める数を切り、まとめて送った分も 1 つずつ数える。ほかの相手は通す', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let started = 0;
    const { url } = await open({
      trustProxy: true,
      limits: { bodyBytes: 100_000, inFlight: 16, toolsPerClient: 2 },
      run: async () => {
        started += 1;
        await held;
        return { content: [{ type: 'text', text: '動かした' }] };
      },
    });
    const batch = post(url, [1, 2, 3, 4, 5].map((id) => callTool('fence_guide', {}, id)), { 'x-forwarded-for': '192.0.2.1' });
    await until(() => started === 2);
    const other = post(url, callTool('fence_guide', {}), { 'x-forwarded-for': '192.0.2.2' });
    await until(() => started === 3);
    release();
    const text = await (await batch).text();
    expect([countOf(text, '動かした'), countOf(text, CLIENT_BUSY_MESSAGE)]).toEqual([2, 3]);
    expect(await (await other).text()).toContain('動かした');
    // 返し終えたら、同じ相手もまた頼める。
    expect(await (await post(url, callTool('fence_guide', {}), { 'x-forwarded-for': '192.0.2.1' })).text()).toContain('動かした');
  });

  it('中継が名前を教えるなら、同じ住所でも名前ごとに数える。中継を信じない設定では読まない', async () => {
    const from = (url: string, name: string): Promise<Response> => post(url, callTool('fence_guide', {}), { 'x-forwarded-for': '192.0.2.1', 'x-fence-client': name });
    const named = await open({ trustProxy: true, clientHeader: 'x-fence-client', ratePerMinute: 1 });
    expect([(await from(named.url, 'alice')).status, (await from(named.url, 'alice')).status, (await from(named.url, 'bob')).status]).toEqual([200, 429, 200]);
    // 相手が先に書いた名前に、中継が足したとき (上書きしない中継) は、最後の 1 つで数える。
    expect((await from(named.url, 'mallory, bob')).status).toBe(429);
    // 長すぎる名前と空の名前は読まず、住所で数える。
    expect([(await from(named.url, 'x'.repeat(81))).status, (await from(named.url, '')).status]).toEqual([200, 429]);

    const untrusted = await open({ trustProxy: false, clientHeader: 'x-fence-client', ratePerMinute: 1 });
    expect([(await from(untrusted.url, 'alice')).status, (await from(untrusted.url, 'bob')).status]).toEqual([200, 429]);
  });
});
