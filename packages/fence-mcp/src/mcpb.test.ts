import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { toolsOf } from './tools.ts';
import type { Host } from './tools.ts';

/**
 * デスクトップ拡張の定義 (`mcpb/manifest.json`) が、サーバーとずれていないこと。
 * 定義は手で書く 1 枚なので、道具を足したのに定義を直し忘れる、が起きる。揃えて動かす試験は `e2e.test.ts`。
 */
type Manifest = {
  readonly version?: string;
  readonly description: string;
  readonly long_description: string;
  readonly server: { readonly entry_point: string; readonly mcp_config: { readonly args: readonly string[]; readonly env: Record<string, string> } };
  readonly tools: readonly { readonly name: string; readonly description: string }[];
  readonly user_config: Record<string, { readonly type: string; readonly default?: unknown; readonly required?: boolean }>;
  readonly compatibility: { readonly platforms?: readonly string[] };
};

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const manifest = JSON.parse(read('../mcpb/manifest.json')) as Manifest;

describe('デスクトップ拡張の定義', () => {
  it('並べた道具は、サーバーの道具と同じ', () => {
    const host = { library: {}, drawers: {}, simulator: () => Promise.resolve('busy') } as unknown as Host;
    expect(manifest.tools.map(({ name }) => name).sort()).toEqual(toolsOf(host, 'en').map(({ name }) => name).sort());
    for (const { description } of manifest.tools) expect(description).toMatch(/^[\x20-\x7e]+$/);
  });

  it('画面に出る説明は、英語のあとに日本語を並べる (公開で配るので英語の読み手もいる)', () => {
    for (const text of [manifest.description, manifest.long_description]) {
      expect(text).toMatch(/^[\x20-\x7e]/);
      expect(text).toMatch(/[\u3040-\u30ff]/);
      // 英語が先。日本語の字が出るより前に、英語の文が 1 つ終わっている。
      expect(text.slice(0, text.search(/[\u3040-\u30ff]/))).toMatch(/[A-Za-z][^.]*\./);
    }
  });

  it('起こすのは束ねた手元版で、言葉の設定は環境変数で渡す', () => {
    const bin = (JSON.parse(read('../package.json')) as { bin: Record<string, string> }).bin['fence-mcp'];
    expect(`server/${bin?.split('/').pop()}`).toBe(manifest.server.entry_point);
    expect(manifest.server.mcp_config.args).toEqual([`\${__dirname}/${manifest.server.entry_point}`]);
    expect(manifest.server.mcp_config.env).toEqual({
      FENCE_MCP_LANG: '${user_config.lang}',
      FENCE_MCP_ROOT: '${user_config.root}',
      // Windows では、起動した後に決めても効かない (mcpb/fonts.conf)。
      FONTCONFIG_FILE: '${__dirname}/server/fonts.conf',
      PANGOCAIRO_BACKEND: 'fontconfig',
    });
    // ほかにファイルを読む道具が無い所で動くので、読める範囲を必ず絞る。
    expect(manifest.user_config['root']).toMatchObject({ type: 'directory', required: true });
    // 既定は書かなくても動く値 (空のままだと、サーバーは日本語で始まる)。
    expect(manifest.user_config['lang']).toMatchObject({ type: 'string', default: 'ja', required: false });
  });

  it('版と動く OS は書かない (揃えるときに package.json と --targets から入れる)', () => {
    expect(manifest.version).toBeUndefined();
    expect(manifest.compatibility.platforms).toBeUndefined();
  });
});
