import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { collectLibrary } from '../host/library.ts';
import { createServer } from '../server.ts';
import { toolsOf } from '../tools.ts';
import type { Host } from '../tools.ts';
import { SERVER_LANGS, isServerLang, wordsOf } from './index.ts';

/**
 * AI が読む言葉 (道具の説明) は日本語と英語の 2 通り。**変わるのは説明の字だけ** — 道具の名前・引数・結果の形は同じ。
 */
const host: Host = {
  library: collectLibrary(fileURLToPath(new URL('../../../..', import.meta.url))),
  drawers: {
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
  view: '<!doctype html>',
};

const JAPANESE = /[぀-ヿ一-鿿]/;

/** 言葉の表の字を全部並べる (関数は呼んでから)。 */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return stringsOf((value as (...args: string[]) => unknown)('cheatsheet', 'circuit'));
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(stringsOf);
  return [];
}

async function connect(lang?: 'ja' | 'en'): Promise<Client> {
  const client = new Client({ name: 'words', version: '0' });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer(host, lang).connect(far), client.connect(near)]);
  return client;
}

const PERF = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```'].join('\n');

/** 部品表 (見出しが図の中の固定の字) を出す基板図。 */
const LISTED = ['```perf', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', 'notes:', '  - parts', '```'].join('\n');

const svgOf = async (lang: 'ja' | 'en', args: Record<string, unknown> = {}): Promise<string> => {
  const render = toolsOf(host, lang).find(({ name }) => name === 'fence_render');
  const result = await render?.run({ markdown: LISTED, format: 'svg', ...args });
  const drawn = result?.content[1];
  return drawn?.type === 'text' ? drawn.text : '';
};

describe('AI が読む言葉', () => {
  it('言葉は ja と en の 2 つ', () => {
    expect(SERVER_LANGS).toEqual(['ja', 'en']);
    expect(isServerLang('en')).toBe(true);
    expect(isServerLang('fr')).toBe(false);
    expect(isServerLang(null)).toBe(false);
  });

  it('日本語と英語の表は、同じ場所に同じ数だけ字を持ち、空の字が無い', () => {
    const ja = stringsOf(wordsOf('ja'));
    const en = stringsOf(wordsOf('en'));
    expect(en).toHaveLength(ja.length);
    for (const said of [...ja, ...en]) expect(said.trim().length).toBeGreaterThan(3);
  });

  it('英語の表に日本語が残っていない (題の頭の書き方の例だけは別)', () => {
    for (const said of stringsOf(wordsOf('en'))) {
      expect(said.replace('"回路図03" / "図03"', ''), said).not.toMatch(JAPANESE);
    }
    // 日本語の表は、どの字も日本語で書いてある。
    for (const said of stringsOf(wordsOf('ja'))) expect(said, said).toMatch(JAPANESE);
  });

  it('英語のサーバーは、名前・引数・結果の形が日本語のサーバーと同じで、説明だけが英語', async () => {
    const [ja, en] = await Promise.all([connect(), connect('en')]);
    const [left, right] = await Promise.all([ja.listTools(), en.listTools()]);
    expect(right.tools.map(({ name }) => name)).toEqual(left.tools.map(({ name }) => name));
    for (const [position, tool] of right.tools.entries()) {
      const other = left.tools[position];
      expect(Object.keys(tool.inputSchema.properties ?? {})).toEqual(Object.keys(other?.inputSchema.properties ?? {}));
      expect(tool.outputSchema?.properties === undefined ? [] : Object.keys(tool.outputSchema.properties))
        .toEqual(other?.outputSchema?.properties === undefined ? [] : Object.keys(other.outputSchema.properties));
      // 読むだけ・何も壊さない、の名乗りは同じ (題だけが言葉で変わる)。
      expect({ ...tool.annotations, title: '' }).toEqual({ ...other?.annotations, title: '' });
      expect(tool.annotations?.title).not.toMatch(JAPANESE);
      expect(tool._meta).toEqual(other?._meta);
      expect(tool.description).not.toMatch(/[぀-ヿ]/);
      expect(other?.description).toMatch(JAPANESE);
      for (const property of Object.values(tool.inputSchema.properties ?? {})) {
        expect((property as { description?: string }).description ?? '').not.toMatch(/[぀-ヿ]/);
      }
    }
    expect(en.getInstructions()).toMatch(/^tommie-fence turns YAML/);
    expect(en.getInstructions()).toContain('Japanese');
    expect(ja.getInstructions()).toMatch(JAPANESE);

    const [jaResources, enResources] = await Promise.all([ja.listResources(), en.listResources()]);
    expect(enResources.resources.map(({ uri }) => uri)).toEqual(jaResources.resources.map(({ uri }) => uri));
    // 書き方の文書そのものは日本語 (題も日本語のまま)。英語のサーバーは、説明でそう断る。
    for (const resource of enResources.resources) {
      if (resource.uri.startsWith('ui://')) expect(`${resource.title} ${resource.description}`).not.toMatch(JAPANESE);
      else expect(resource.description).toMatch(/^Guide for [a-z]+ \(.+\), in Japanese$/);
    }
    await Promise.all([ja.close(), en.close()]);
  });

  it('結果の文面は、どちらのサーバーでも CLI と同じ日本語', async () => {
    const [ja, en] = await Promise.all([connect('ja'), connect('en')]);
    const args = { name: 'fence_check', arguments: { markdown: `${PERF}\n\n\`\`\`perf\nparts:\n  R9: nothing z99\n\`\`\`` } };
    const [left, right] = await Promise.all([ja.callTool(args), en.callTool(args)]);
    expect(right.content).toEqual(left.content);
    expect(right.structuredContent).toEqual(left.structuredContent);
    await Promise.all([ja.close(), en.close()]);
  });

  it('図の中の言葉は、引数の lang が先。無ければ英語のサーバーは英語、日本語のサーバーは日本語', async () => {
    const [ja, en, asked] = await Promise.all([svgOf('ja'), svgOf('en'), svgOf('en', { lang: 'ja' })]);
    expect(ja).toMatch(JAPANESE);
    expect(en).not.toMatch(JAPANESE);
    expect(en).toContain('Value');
    expect(asked).toBe(ja);
    expect(await svgOf('ja', { lang: 'en' })).toBe(en);
  });
});

describe('サーバーの案内', () => {
  it.each(['ja', 'en'] as const)('%s: 回路図を回す道具が無いときは、その名前を出さない', (lang) => {
    expect(wordsOf(lang).instructions(true)).toContain('fence_simulate');
    expect(wordsOf(lang).instructions(false)).not.toContain('fence_simulate');
  });
});
