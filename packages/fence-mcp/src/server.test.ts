import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { collectLibrary } from './host/library.ts';
import { createServer } from './server.ts';

/**
 * 道具の表を SDK に登録した所を、同じプロセスの中でクライアントから呼ぶ (TeX と PNG は偽物)。
 * **手元の口を渡さないサーバー** — 公開版と同じ形 — で試す。
 */
const library = collectLibrary(fileURLToPath(new URL('../../..', import.meta.url)));
const server = createServer({
  library,
  drawers: {
    tex: () => Promise.resolve({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>' }),
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
});
const client = new Client({ name: 'fence-mcp-test', version: '0' });

beforeAll(async () => {
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);
});

afterAll(async () => {
  await client.close();
});

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');

describe('MCP のサーバー', () => {
  it('道具は読むだけと名乗り、引数と結果の形を言う。手元の口が無ければ path は無い', async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(4);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(tool.description?.length).toBeGreaterThan(20);
    }
    const check = tools.find(({ name }) => name === 'fence_check');
    expect(Object.keys(check?.inputSchema.properties ?? {})).toEqual(['markdown', 'kind', 'source', 'name', 'files', 'lang']);
    expect(Object.keys(check?.outputSchema?.properties ?? {})).toEqual(['ok', 'notes', 'figures', 'versions']);
  });

  it('fence_check の構造化した結果は、名乗った形に合う (SDK が確かめる)', async () => {
    const result = await client.callTool({ name: 'fence_check', arguments: { markdown: PERF } });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ ok: true, notes: [], figures: [{ index: 1, kind: 'perfboard' }] });
  });

  it('fence_render は文面・画像・構造化した結果を返す', async () => {
    const result = await client.callTool({ name: 'fence_render', arguments: { markdown: PERF } });
    expect((result.content as { type: string }[]).map(({ type }) => type)).toEqual(['text', 'image']);
    expect(result.structuredContent).toMatchObject({ ok: true, total: 1, figures: [{ rendered: true, problems: [], width: 1 }] });
  });

  it('引数の誤りは isError で返る', async () => {
    const result = await client.callTool({ name: 'fence_check', arguments: { source: 'x' } });
    expect(result.isError).toBe(true);
  });

  it('手引きはリソースにも載る', async () => {
    const { resources } = await client.listResources();
    const count = Object.values(library).reduce((sum, { docs }) => sum + docs.length, 0);
    expect(resources).toHaveLength(count);
    const { contents } = await client.readResource({ uri: 'fence://perfboard/syntax' });
    const [first] = contents;
    expect(first !== undefined && 'text' in first ? first.text : '').toBe(library.perfboard.docs.find(({ id }) => id === 'syntax')?.text);
  });
});
