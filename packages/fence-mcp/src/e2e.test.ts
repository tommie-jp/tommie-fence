import { execFileSync, spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIMITS } from './core/limits.ts';

/**
 * 束ねたサーバー (手元版の `dist/server.cjs` と公開版の `dist/http.cjs`) を実際に起こして、MCP のクライアントから話す。
 * **本物の TeX と本物の PNG を通すのはここだけ。** 束ね方の誤り (束に入れてはいけない物・
 * 標準出力に混ざる字) は、束ねた物を動かさないと見つからない。
 */
const home = fileURLToPath(new URL('..', import.meta.url));
const root = fileURLToPath(new URL('../../..', import.meta.url));

type Part = { readonly type: string; readonly text?: string; readonly data?: string; readonly mimeType?: string };
type Result = { readonly content: readonly Part[]; readonly structuredContent?: unknown; readonly isError?: boolean };

let client: Client;

/** 公開版のプロセスと、その出力 (標準出力は要求ごとの記録、標準エラーは始まりの知らせ)。 */
let web: ChildProcess;
let webUrl = '';
let remote: Client;
const webOut: string[] = [];

/** 公開版を空いているポートで起こし、「待っています」の行からアドレスを読む。 */
function startWeb(): Promise<string> {
  web = spawn(process.execPath, ['dist/http.cjs'], { cwd: home, env: { ...process.env, FENCE_MCP_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  web.stdout?.on('data', (chunk: Buffer) => webOut.push(chunk.toString('utf8')));
  return new Promise((resolve, reject) => {
    let said = '';
    web.stderr?.on('data', (chunk: Buffer) => {
      said += chunk.toString('utf8');
      const found = /(http:\/\/127\.0\.0\.1:\d+)\/mcp/.exec(said);
      if (found?.[1] !== undefined) resolve(found[1]);
    });
    web.once('exit', (code) => {
      reject(new Error(`公開版が始まらずに終わりました (${code}): ${said}`));
    });
  });
}

beforeAll(async () => {
  execFileSync(process.execPath, ['esbuild.mjs'], { cwd: home, stdio: 'pipe' });
  client = new Client({ name: 'fence-mcp-test', version: '0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'pipe' }));
  webUrl = await startWeb();
  remote = new Client({ name: 'fence-mcp-test', version: '0' });
  await remote.connect(new StreamableHTTPClientTransport(new URL(`${webUrl}/mcp`)));
});

afterAll(async () => {
  await client.close();
  await remote.close();
  web.kill();
});

const call = async (name: string, args: Record<string, unknown>): Promise<Result> =>
  (await client.callTool({ name, arguments: args })) as unknown as Result;

const textOf = (result: Result): string => result.content.flatMap(({ type, text }) => (type === 'text' && text !== undefined ? [text] : [])).join('\n');

/** PNG の頭 8 バイトと、IHDR に書いてある幅・高さ。 */
function pngSize(data: string): { readonly width: number; readonly height: number } {
  const bytes = Buffer.from(data, 'base64');
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('束ねたサーバー (stdio)', () => {
  it('道具が 6 つ並び、どれも読むだけと名乗る', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(['fence_guide', 'fence_examples', 'fence_check', 'fence_compare', 'fence_parts', 'fence_render']);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
    // 手元版は path を受ける。
    expect(Object.keys(tools[2]?.inputSchema.properties ?? {})).toContain('path');
  });

  it('束に手引きと例が入っている', async () => {
    expect(textOf(await call('fence_guide', { kind: 'circuit' }))).toContain('[circuit / cheatsheet]');
    expect(textOf(await call('fence_examples', { kind: 'logic' }))).toContain('logic (');
  });

  it('手引きはリソースとしても読める', async () => {
    const { resources } = await client.listResources();
    expect(resources.map(({ uri }) => uri)).toContain('fence://circuit/cheatsheet');
    const { contents } = await client.readResource({ uri: 'fence://logic/syntax' });
    const [first] = contents;
    expect(first !== undefined && 'text' in first ? first.text : '').toContain('# ');
  });

  it('会話の中に図を出す画面が束に入っていて、図を描く道具がそれを指す', async () => {
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === 'fence_render')?._meta).toMatchObject({ ui: { resourceUri: 'ui://tommie-fence/figure.html' } });
    const { contents } = await client.readResource({ uri: 'ui://tommie-fence/figure.html' });
    const [page] = contents;
    expect(page?.mimeType).toBe('text/html;profile=mcp-app');
    const html = page !== undefined && 'text' in page ? page.text : '';
    expect(html).toContain('<main id="app"></main>');
    expect(html).toContain('ui/initialize');
    expect(Buffer.byteLength(html)).toBeLessThan(40_000);
  });

  it('設定で、説明を英語にし、画面を止められる。読めない設定は、どの変数かを言って始めない', async () => {
    const english = new Client({ name: 'fence-mcp-test', version: '0' });
    await english.connect(new StdioClientTransport({
      command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'pipe',
      env: { ...(process.env as Record<string, string>), FENCE_MCP_LANG: 'en', FENCE_MCP_VIEW: '0' },
    }));
    const { tools } = await english.listTools();
    expect(tools.map(({ title }) => title)).toContain('Check fences');
    expect(tools.every(({ _meta }) => _meta === undefined)).toBe(true);
    const { resources } = await english.listResources();
    expect(resources.some(({ uri }) => uri.startsWith('ui://'))).toBe(false);
    await english.close();

    const refused = spawnSync(process.execPath, ['dist/server.cjs'], { cwd: home, env: { ...process.env, FENCE_MCP_LANG: 'fr' }, encoding: 'utf8' });
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('FENCE_MCP_LANG: ja か en を書きます');
  });

  it('fence_check: 手元のファイルを path で確かめる', async () => {
    const result = await call('fence_check', { path: `${root}/packages/perfboard-fence/examples/00-led.md` });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain('ネットリスト:');
    expect((result.structuredContent as { ok: boolean }).ok).toBe(true);
  });

  it('fence_compare と fence_parts: 束ねた姿でも、突き合わせと部品の表が返る (手元の部品カードも読む)', async () => {
    const compared = await call('fence_compare', { path: `${root}/packages/perfboard-fence/examples/00-led.md` });
    expect(compared.isError).toBeFalsy();
    expect(textOf(compared)).toContain('同じ回路です');
    expect((compared.structuredContent as { ok: boolean }).ok).toBe(true);

    const found = await call('fence_parts', { query: 'NE555' });
    expect(textOf(found)).toContain('TRIG');
  });

  it('fence_render: 基板図を本物の PNG で返す (長い辺は上限まで)', async () => {
    const result = await call('fence_render', { path: `${root}/packages/perfboard-fence/examples/00-led.md`, figure: 2 });
    const image = result.content.find(({ type }) => type === 'image');
    expect(image?.mimeType).toBe('image/png');
    const { width, height } = pngSize(image?.data ?? '');
    expect(Math.max(width, height)).toBeGreaterThan(200);
    expect(Math.max(width, height)).toBeLessThanOrEqual(LIMITS.maxSide);
  });

  it('fence_render: 回路図を本物の TeX で描いて PNG で返す', async () => {
    const source = ['parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3'].join('\n');
    const result = await call('fence_render', { kind: 'circuit', source });
    expect(textOf(result)).toMatch(/図 1: PNG \d+×\d+/);
    const image = result.content.find(({ type }) => type === 'image');
    const { width, height } = pngSize(image?.data ?? '');
    expect(width).toBeGreaterThan(100);
    expect(height).toBeGreaterThan(50);
    expect((result.structuredContent as { ok: boolean }).ok).toBe(true);
  });

  it('引数の誤りは、話を壊さずに isError で返る', async () => {
    const result = await call('fence_check', {});
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('markdown');
  });
});

const CIRCUIT = ['parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 470', '  D1: led 3,1 3,3 green', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3'].join('\n');

describe('束ねたサーバー (公開版・Streamable HTTP)', () => {
  it('道具が 6 つ並ぶ。path は受けない', async () => {
    const { tools } = await remote.listTools();
    expect(tools).toHaveLength(6);
    for (const tool of tools) expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain('path');
    expect(textOf((await remote.callTool({ name: 'fence_guide', arguments: { kind: 'vna' } })) as unknown as Result)).toContain('[vna / cheatsheet]');
  });

  it('公開版も画面を配り、アドレスに ?lang=en を付けると説明が英語になる', async () => {
    const { contents } = await remote.readResource({ uri: 'ui://tommie-fence/figure.html' });
    expect(contents[0]?.mimeType).toBe('text/html;profile=mcp-app');
    const english = new Client({ name: 'fence-mcp-test', version: '0' });
    await english.connect(new StreamableHTTPClientTransport(new URL(`${webUrl}/mcp?lang=en`)));
    const { tools } = await english.listTools();
    expect(tools.map(({ title }) => title)).toContain('Draw fences');
    expect(tools.find(({ name }) => name === 'fence_render')?._meta).toMatchObject({ ui: { resourceUri: 'ui://tommie-fence/figure.html' } });
    await english.close();
  });

  it('回路図を別のスレッドの本物の TeX で描く。描いているあいだも、ほかの要求に答える', async () => {
    let healthAt = 0;
    let drawnAt = 0;
    const drawing = remote.callTool({ name: 'fence_render', arguments: { kind: 'circuit', source: CIRCUIT } }).then((result) => {
      drawnAt = performance.now();
      return result as unknown as Result;
    });
    // 図の要求が届いて TeX が回り始めるのを少し待ってから、生きているかを聞く。
    await new Promise((resolve) => setTimeout(resolve, 100));
    const health = await fetch(`${webUrl}/healthz`);
    healthAt = performance.now();
    const result = await drawing;

    expect(health.status).toBe(200);
    expect(healthAt).toBeLessThan(drawnAt);
    expect(textOf(result)).toMatch(/図 1: PNG \d+×\d+/);
    const { width, height } = pngSize(result.content.find(({ type }) => type === 'image')?.data ?? '');
    expect(width).toBeGreaterThan(100);
    expect(height).toBeGreaterThan(50);
  });

  it('要求ごとの記録は 1 行の JSON で、図の中身を含まない', async () => {
    await remote.callTool({ name: 'fence_check', arguments: { kind: 'circuit', source: CIRCUIT } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const lines = webOut.join('').trim().split('\n');
    const entries = lines.map((line) => JSON.parse(line) as { path: string; rpc?: string; tool?: string });
    expect(entries.some(({ rpc, tool }) => rpc === 'tools/call' && tool === 'fence_render')).toBe(true);
    for (const word of ['vsource', 'resistor', 'green', '127.0.0.1']) expect(webOut.join('')).not.toContain(word);
  });
});
