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
  it('引数と結果の形に、型の配列 (`type: ["string", "null"]`) を書かない (型を 1 つしか受けない相手が断る)', async () => {
    const { tools } = await client.listTools();
    const arrays: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (Array.isArray(node)) {
        node.forEach((item, index) => walk(item, `${path}[${index}]`));
        return;
      }
      if (typeof node !== 'object' || node === null) return;
      for (const [key, value] of Object.entries(node)) {
        if (key === 'type' && Array.isArray(value)) arrays.push(path);
        walk(value, `${path}.${key}`);
      }
    };
    for (const tool of tools) {
      walk(tool.inputSchema, `${tool.name}.inputSchema`);
      walk(tool.outputSchema, `${tool.name}.outputSchema`);
    }
    expect(arrays).toEqual([]);
    // 直した 6 か所は anyOf の 2 本で出る。
    const parts = tools.find(({ name }) => name === 'fence_parts')?.outputSchema?.properties?.['parts'] as unknown as { items: { properties: Record<string, unknown> } };
    expect(parts.items.properties['note']).toMatchObject({ anyOf: [{ type: 'string' }, { type: 'null' }] });
  });

  it('道具は読むだけと名乗り、引数と結果の形を言う。手元の口が無ければ path は無い', async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(6);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(tool.description?.length).toBeGreaterThan(20);
    }
    const check = tools.find(({ name }) => name === 'fence_check');
    expect(Object.keys(check?.inputSchema.properties ?? {})).toEqual(['markdown', 'kind', 'source', 'name', 'files', 'cards', 'lang', 'layout']);
    const compare = tools.find(({ name }) => name === 'fence_compare');
    expect(Object.keys(compare?.inputSchema.properties ?? {})).toEqual(['markdown', 'name', 'cards', 'figures', 'base', 'same']);
    expect(Object.keys(check?.outputSchema?.properties ?? {})).toEqual(['ok', 'notes', 'figures', 'layout', 'versions']);
  });

  it('fence_check の構造化した結果は、名乗った形に合う (SDK が確かめる)', async () => {
    const result = await client.callTool({ name: 'fence_check', arguments: { markdown: PERF } });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ ok: true, notes: [], figures: [{ index: 1, kind: 'perfboard' }] });
  });

  it('足した道具と引数の構造化した結果も、名乗った形に合う (SDK が確かめる)', async () => {
    const board = ['```perf', 'board:', '  size: 16x6', 'parts:', '  R1: resistor c3 c7 330', '  R2: resistor c9 c13 1k', 'wires:', '  - c7 -- c9', '```'].join('\n');
    const twice = `${board}\n\n${board}`;
    const compared = await client.callTool({ name: 'fence_compare', arguments: { markdown: twice, figures: [1, 2] } });
    expect(compared.isError).toBeFalsy();
    expect(compared.structuredContent).toMatchObject({ ok: true, pairs: [{ base: 1, here: 2, complete: true, mismatches: [] }] });

    const found = await client.callTool({ name: 'fence_parts', arguments: { query: '2SC1815' } });
    expect(found.isError).toBeFalsy();
    expect(found.structuredContent).toMatchObject({ parts: [{ table: 'discrete', local: false }] });

    const laid = await client.callTool({ name: 'fence_check', arguments: { markdown: PERF, layout: true } });
    expect(laid.isError).toBeFalsy();
    expect(laid.structuredContent).toMatchObject({ layout: { checked: 1 } });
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
