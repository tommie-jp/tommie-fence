import { execFileSync, spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client as ModernClient } from '@modelcontextprotocol/client';
import { StdioClientTransport as ModernStdioTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { indexDirectory } from 'part-index/node';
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
  // **試験は版を上げない。** 上げると追跡しているファイル (package.json・version.ts・lock) が書き換わり、
  // 同じ実行の中の版の試験 (version.test.ts) が、上がる前の version.ts と上がった後の package.json を比べて落ちる。
  execFileSync(process.execPath, ['esbuild.mjs'], { cwd: home, stdio: 'pipe', env: { ...process.env, FENCE_MCP_NO_BUMP: '1' } });
  client = new Client({ name: 'fence-mcp-test', version: '0' });
  // 読める範囲はリポジトリの全体にする (既定は起こしたフォルダの下だけで、ほかのパッケージの例は読めない)。
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'pipe',
    env: { ...(process.env as Record<string, string>), FENCE_MCP_ROOT: root },
  }));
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

const LOW_PASS = ['parts:', '  V1: sine 1,1 1,3 1', '  R1: resistor 1,1 3,1 1k', '  C1: capacitor 3,1 3,3 0.1u', '  out: port 4,1', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3', '  - 3,1 -- 4,1', 'spice:', '  analysis: ac dec 50 10 1M'].join('\n');
type SimReport = { readonly ok: boolean; readonly graph?: string; readonly measured: readonly { readonly key: string; readonly value?: number; readonly unit: string; readonly text: string }[] };

describe('束ねたサーバー (stdio)', () => {
  it('道具が 7 つ並び、どれも読むだけと名乗る', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(['fence_guide', 'fence_examples', 'fence_check', 'fence_compare', 'fence_parts', 'fence_render', 'fence_simulate']);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
    // 手元版は path を受ける。
    expect(Object.keys(tools[2]?.inputSchema.properties ?? {})).toContain('path');
  });

  it('2026-07-28 版の相手にも、同じ束が答える', async () => {
    const modern = new ModernClient({ name: 'fence-mcp-test', version: '0' }, { versionNegotiation: { mode: 'auto' } });
    await modern.connect(new ModernStdioTransport({ command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'ignore' }));
    expect(modern.getNegotiatedProtocolVersion()).toBe('2026-07-28');
    expect((await modern.listTools()).tools).toHaveLength(7);
    await modern.close();
  });

  it('束に手引きと例が入っている', async () => {
    expect(textOf(await call('fence_guide', { kind: 'circuit' }))).toContain('[circuit / quickstart]');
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

    // 読める範囲を書いていなければ、起こしたフォルダの下だけ。外のファイルは、あっても読まない。
    const outside = await english.callTool({ name: 'fence_check', arguments: { path: `${root}/packages/perfboard-fence/examples/00-led.md` } });
    expect(outside.isError).toBe(true);
    expect(JSON.stringify(outside.content)).toContain('FENCE_MCP_ROOT');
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

  it('fence_render: 回路図を描いて本物の PNG で返す', async () => {
    const source = ['parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3'].join('\n');
    const result = await call('fence_render', { kind: 'circuit', source });
    expect(textOf(result)).toMatch(/図 1: PNG \d+×\d+/);
    const image = result.content.find(({ type }) => type === 'image');
    const { width, height } = pngSize(image?.data ?? '');
    expect(width).toBeGreaterThan(100);
    expect(height).toBeGreaterThan(50);
    expect((result.structuredContent as { ok: boolean }).ok).toBe(true);
  });

  it('fence_render: 刻印に、つないできたアプリの名乗りを入れる (新しい版の相手も)', async () => {
    const args = { kind: 'circuit', source: LOW_PASS, format: 'svg' };
    const stamp = /fence-mcp [\d.]+(?: · |<\/text><text [^>]*>)fence-mcp-test<\/text>/;
    expect(textOf(await call('fence_render', args))).toMatch(stamp);
    const modern = new ModernClient({ name: 'fence-mcp-test', version: '0' }, { versionNegotiation: { mode: 'auto' } });
    await modern.connect(new ModernStdioTransport({ command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'ignore' }));
    expect(textOf(await modern.callTool({ name: 'fence_render', arguments: args }) as unknown as Result)).toMatch(stamp);
    await modern.close();
  });

  it('fence_simulate: 束の中の ngspice で本当に回し、結果の graph フェンスをそのまま描ける', async () => {
    const result = await call('fence_simulate', { source: LOW_PASS });
    expect(result.isError).toBeFalsy();
    const report = result.structuredContent as SimReport;
    expect(report.ok).toBe(true);
    // 手計算の折れ点は 1 / (2π × 1 kΩ × 0.1 µF) = 1592 Hz (−3.01 dB)。ちょうど −3 dB で読むので、わずかに下。
    const cutoffs = report.measured.flatMap(({ unit, value }) => (unit === 'Hz' && value !== undefined ? [value] : []));
    expect(cutoffs.some((hz) => Math.abs(hz - 1588) < 5)).toBe(true);
    const drawn = await call('fence_render', { kind: 'graph', source: report.graph });
    expect((drawn.structuredContent as { ok: boolean }).ok).toBe(true);
    expect(drawn.content.some(({ type }) => type === 'image')).toBe(true);
  });

  it('引数の誤りは、話を壊さずに isError で返る', async () => {
    const result = await call('fence_check', {});
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('markdown');
  });
});

const CIRCUIT = ['parts:', '  V1: vsource 1,1 1,3 5', '  R1: resistor 1,1 3,1 470', '  D1: led 3,1 3,3 green', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3'].join('\n');

describe('束ねたサーバー (公開版・Streamable HTTP)', () => {
  it('道具が 7 つ並ぶ。path は受けない', async () => {
    const { tools } = await remote.listTools();
    expect(tools).toHaveLength(7);
    for (const tool of tools) expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain('path');
    expect(textOf((await remote.callTool({ name: 'fence_guide', arguments: { kind: 'vna' } })) as unknown as Result)).toContain('[vna / cheatsheet]');
  });

  it('fence_simulate: 道具のスレッドの中からも回る。回しているあいだも、ほかの要求に答える', async () => {
    let doneAt = 0;
    const running = remote.callTool({ name: 'fence_simulate', arguments: { source: LOW_PASS, sweep: { R1: ['1k', '2.2k', '4.7k'] } } }).then((result) => {
      doneAt = performance.now();
      return result as unknown as Result;
    });
    const guided = remote.callTool({ name: 'fence_guide', arguments: { kind: 'vna' } }).then(() => performance.now());
    expect(await guided).toBeLessThan((await running.then(() => doneAt)));
    const report = (await running).structuredContent as { ok: boolean; rows: unknown[] };
    expect(report.ok).toBe(true);
    expect(report.rows).toHaveLength(3);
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

  it('回路図を別のスレッドで描く。描いているあいだも、ほかの要求に答える', async () => {
    let healthAt = 0;
    let drawnAt = 0;
    const drawing = remote.callTool({ name: 'fence_render', arguments: { kind: 'circuit', source: CIRCUIT } }).then((result) => {
      drawnAt = performance.now();
      return result as unknown as Result;
    });
    // 図の要求を出したまま、生きているかを聞く。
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

  it('刻印の AI の名前は、道具のスレッドまで届く', async () => {
    const response = await fetch(`${webUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': 'codex-mcp-client/0.180.0' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fence_render', arguments: { kind: 'circuit', source: LOW_PASS, format: 'svg' } } }),
    });
    expect(await response.text()).toMatch(/fence-mcp [\d.]+(?: · |<\/text><text [^>]*>)Codex</);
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

/**
 * デスクトップ拡張 (.mcpb) に詰める中身を揃えて、**揃えた物だけで**動かす。置き場所はリポジトリの外の一時フォルダなので、
 * 依存を入れ忘れていれば、リポジトリの node_modules に助けられずに落ちる。
 * OS ごとの実装は、この機械の分だけ (`--targets host`。取りに行かない)。
 */
describe('束ねたサーバー (公開版・KiCad の記号の置き場つき)', () => {
  /** `FENCE_MCP_KICAD` に書くフォルダ。手で書いた記号 1 つから、公開版のイメージを作るときと同じ形に作る。 */
  let placed = '';
  beforeAll(() => {
    placed = mkdtempSync(join(tmpdir(), 'mcp-e2e-kicad-'));
    mkdirSync(join(placed, 'symbols'));
    writeFileSync(join(placed, 'symbols', 'My.kicad_sym'),
      '(kicad_symbol_lib (symbol "UJT1" (property "Description" "Unijunction transistor") (symbol "UJT1_1_1" (pin input line (at 0 0 0) (length 2.54) (name "E") (number "1")))))');
    indexDirectory(join(placed, 'symbols'), placed);
  });
  afterAll(() => {
    rmSync(placed, { recursive: true, force: true });
  });
  const start = (dir: string) => spawn(process.execPath, ['dist/http.cjs'], { cwd: home, env: { ...process.env, FENCE_MCP_PORT: '0', FENCE_MCP_KICAD: dir }, stdio: ['ignore', 'ignore', 'pipe'] });

  it('内蔵に無い記号を探して、写さずに描く (道具のスレッドの中から引く)', async () => {
    const server = start(placed);
    const urlOf = new Promise<string>((resolve, reject) => {
      let said = '';
      server.stderr?.on('data', (chunk: Buffer) => {
        said += chunk.toString('utf8');
        const found = /(http:\/\/127\.0\.0\.1:\d+)\/mcp/.exec(said);
        if (found?.[1] !== undefined) resolve(found[1]);
      });
      server.once('exit', (code) => reject(new Error(`公開版が始まらずに終わりました (${code}): ${said}`)));
    });
    const asked = new Client({ name: 'fence-mcp-test', version: '0' });
    try {
      await asked.connect(new StreamableHTTPClientTransport(new URL(`${await urlOf}/mcp`)));
      const parts = (await asked.callTool({ name: 'fence_parts', arguments: { query: 'unijunction' } })) as unknown as Result;
      expect(textOf(parts)).toContain('My/UJT1 — Unijunction transistor');
      const drawn = (await asked.callTool({ name: 'fence_render', arguments: { kind: 'circuit', source: 'parts:\n  Q1: kicad 5,4 My/UJT1\n' } })) as unknown as Result;
      expect(textOf(drawn)).toContain('このサーバーに置いた KiCad の公式ライブラリから読みました');
      expect(drawn.content.some(({ type }) => type === 'image')).toBe(true);
    } finally {
      await asked.close();
      server.kill();
    }
  });

  it('置き場を引けなければ、起きずに止まる (欠けたまま動かない)', () => {
    const refused = spawnSync(process.execPath, ['dist/http.cjs'], { cwd: home, env: { ...process.env, FENCE_MCP_PORT: '0', FENCE_MCP_KICAD: join(placed, 'none') }, encoding: 'utf8' });
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('FENCE_MCP_KICAD');
  });
});

describe('デスクトップ拡張 (.mcpb) の中身', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'fence-mcpb-test-'));
  const stage = join(scratch, 'stage');
  const pack = (...args: string[]): { readonly status: number | null; readonly stderr: string } => {
    const done = spawnSync(process.execPath, ['scripts/mcpb.mjs', ...args], { cwd: home, encoding: 'utf8' });
    return { status: done.status, stderr: done.stderr };
  };

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  it('揃えた物だけで起きて、回路図を本物の PNG で返す', async () => {
    expect(pack('--targets', 'host', '--out', stage)).toEqual({ status: 0, stderr: '' });

    const manifest = JSON.parse(readFileSync(join(stage, 'manifest.json'), 'utf8')) as {
      version: string;
      icon: string;
      server: { entry_point: string };
      tools: { name: string }[];
      compatibility: { platforms: string[] };
    };
    expect(manifest.version).toBe((JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')) as { version: string }).version);
    expect(manifest.compatibility.platforms).toEqual([process.platform]);
    expect(existsSync(join(stage, manifest.icon))).toBe(true);
    // 公開版の入口と .map は入れない。
    expect(readdirSync(join(stage, 'server')).sort()).toEqual(['figure-view.html', 'fonts.conf', 'library.json', 'server.cjs', 'sim-worker.mjs']);

    const packed = new Client({ name: 'fence-mcp-test', version: '0' });
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(stage, manifest.server.entry_point)], cwd: scratch, stderr: 'pipe' });
    const logged: string[] = [];
    transport.stderr?.on('data', (chunk: Buffer) => {
      logged.push(chunk.toString('utf8'));
    });
    await packed.connect(transport);
    try {
      const { tools } = await packed.listTools();
      expect(tools.map(({ name }) => name).sort()).toEqual(manifest.tools.map(({ name }) => name).sort());
      const result = (await packed.callTool({ name: 'fence_render', arguments: { kind: 'circuit', source: CIRCUIT } })) as Result;
      expect(textOf(result)).toMatch(/図 1: PNG \d+×\d+/);
      expect(pngSize(result.content.find(({ type }) => type === 'image')?.data ?? '').width).toBeGreaterThan(100);
      const { contents } = await packed.readResource({ uri: 'ui://tommie-fence/figure.html' });
      expect(contents[0]?.mimeType).toBe('text/html;profile=mcp-app');
      // Claude Desktop のログに残る字。版と、入っているスキルが分かる。
      expect(logged.join('')).toContain(`fence-mcp ${manifest.version} (`);
      expect(logged.join('')).toMatch(/drawing skills: .*readable-schematic \d/);
    } finally {
      await packed.close();
    }
  });

  it('知らない OS と、よその物が入ったフォルダは、何も消さずに断る', () => {
    const foreign = join(scratch, 'foreign');
    mkdirSync(foreign);
    writeFileSync(join(foreign, 'keep.txt'), 'x');
    const refused = pack('--targets', 'host', '--out', foreign);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('消さずに止めます');
    expect(readdirSync(foreign)).toEqual(['keep.txt']);

    // 綴りの誤りは、揃えてあった物に触る前に言う (取りにも行かない)。
    const unknown = pack('--targets', 'mars-x64', '--out', stage);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain('@img/sharp-mars-x64');
    expect(existsSync(join(stage, 'manifest.json'))).toBe(true);
  });
});

/**
 * npm に出す中身 (`tommie-fence-mcp`) を揃えて、**揃えた物だけで**動かす。依存は package.json に書いた物だけを置くので、
 * 書き忘れがあれば落ちる (npm から入れる所は通さない)。
 */
describe('npm に出す中身', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'fence-npm-test-'));
  const stage = join(scratch, 'stage');
  const pack = (out: string): { readonly status: number | null; readonly stderr: string } => {
    const done = spawnSync(process.execPath, ['scripts/npm.mjs', '--out', out], { cwd: home, encoding: 'utf8' });
    return { status: done.status, stderr: done.stderr };
  };

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  it('揃えた物だけで起きて、回路図を本物の PNG で返す', async () => {
    expect(pack(stage)).toEqual({ status: 0, stderr: '' });

    type Manifest = { name: string; version: string; private?: boolean; bin: Record<string, string>; dependencies: Record<string, string> };
    const manifest = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8')) as Manifest;
    const own = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')) as Manifest;
    expect(manifest.name).toBe('tommie-fence-mcp');
    expect(manifest.version).toBe(own.version);
    expect(manifest.dependencies).toEqual(own.dependencies);
    // 出してよいのは、揃えた物だけ。元のほうは、うっかり出ないようにしてある。
    expect(manifest.private).toBeUndefined();
    expect(own.private).toBe(true);
    // 公開版の入口と .map は入れない。
    expect(readdirSync(join(stage, 'dist')).sort()).toEqual(['figure-view.html', 'fonts.conf', 'library.json', 'server.cjs', 'sim-worker.mjs', 'start.cjs']);
    // 束の中の他者の物の表示。
    for (const file of ['LICENSE', 'THIRD_PARTY.md', 'licenses/kicad-symbols/NOTICE.md', 'licenses/kicad-symbols/LICENSE.md']) {
      expect(existsSync(join(stage, file)), file).toBe(true);
    }

    mkdirSync(join(stage, 'node_modules'));
    for (const name of Object.keys(manifest.dependencies)) symlinkSync(join(root, 'node_modules', name), join(stage, 'node_modules', name), 'junction');
    const entry = join(stage, manifest.bin['tommie-fence-mcp'] ?? '');
    expect(readFileSync(entry, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
    const packed = new Client({ name: 'fence-mcp-test', version: '0' });
    await packed.connect(new StdioClientTransport({ command: process.execPath, args: [entry], cwd: scratch, stderr: 'ignore' }));
    try {
      expect((await packed.listTools()).tools).toHaveLength(7);
      const result = (await packed.callTool({ name: 'fence_render', arguments: { kind: 'circuit', source: CIRCUIT } })) as Result;
      expect(pngSize(result.content.find(({ type }) => type === 'image')?.data ?? '').width).toBeGreaterThan(100);
      const simulated = (await packed.callTool({ name: 'fence_simulate', arguments: { source: LOW_PASS } })) as Result;
      expect(simulated.isError ?? false).toBe(false);
    } finally {
      await packed.close();
    }
  });

  it('よその物が入ったフォルダは、何も消さずに断る', () => {
    const foreign = join(scratch, 'foreign');
    mkdirSync(foreign);
    writeFileSync(join(foreign, 'package.json'), '{"name":"other"}');
    const refused = pack(foreign);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('消さずに止めます');
    expect(readdirSync(foreign)).toEqual(['package.json']);
  });
});
