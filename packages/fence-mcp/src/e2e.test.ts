import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIMITS } from './core/limits.ts';

/**
 * 束ねたサーバー (`dist/server.cjs`) を実際に起こして、MCP のクライアントから話す。
 * **本物の TeX と本物の PNG を通すのはここだけ。** 束ね方の誤り (束に入れてはいけない物・
 * 標準出力に混ざる字) は、束ねた物を動かさないと見つからない。
 */
const home = fileURLToPath(new URL('..', import.meta.url));
const root = fileURLToPath(new URL('../../..', import.meta.url));

type Part = { readonly type: string; readonly text?: string; readonly data?: string; readonly mimeType?: string };
type Result = { readonly content: readonly Part[]; readonly structuredContent?: unknown; readonly isError?: boolean };

let client: Client;

beforeAll(async () => {
  execFileSync(process.execPath, ['esbuild.mjs'], { cwd: home, stdio: 'pipe' });
  client = new Client({ name: 'fence-mcp-test', version: '0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'pipe' }));
});

afterAll(async () => {
  await client.close();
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
