import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { toolsOf } from './tools.ts';
import type { Host } from './tools.ts';

/**
 * プラグイン (`plugin/`) と、それを配る棚 (リポジトリ直下の `.claude-plugin/marketplace.json`) が、
 * 互いに、そしてサーバーと、ずれていないこと。形そのものの検査は `claude plugin validate` がする。
 */
const pathOf = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const json = <T>(path: string): T => JSON.parse(readFileSync(pathOf(path), 'utf8')) as T;

type Plugin = { readonly name: string; readonly version?: string; readonly userConfig: Record<string, { readonly type: string; readonly required?: boolean; readonly sensitive?: boolean }> };
type Market = { readonly plugins: readonly { readonly name: string; readonly source: string }[] };
type Mcp = { readonly mcpServers: Record<string, { readonly type: string; readonly url: string }> };

const plugin = json<Plugin>('../plugin/.claude-plugin/plugin.json');

describe('プラグイン', () => {
  it('棚が指す場所に、同じ名前のプラグインがある', () => {
    const entry = json<Market>('../../../.claude-plugin/marketplace.json').plugins.find(({ name }) => name === plugin.name);
    expect(entry?.source).toBe('./packages/fence-mcp/plugin');
    expect(existsSync(pathOf(`../../../${entry?.source}/.claude-plugin/plugin.json`))).toBe(true);
  });

  it('つなぐ先は公開版で、入れる人がアドレスを替えられる', () => {
    const servers = json<Mcp>('../plugin/.mcp.json').mcpServers;
    expect(servers).toEqual({
      'tommie-fence': { type: 'http', url: '${user_config.server_url}', headers: { Authorization: 'Bearer ${user_config.access_key}' } },
    });
    // アクセスキーは画面や記録に出さない (sensitive)。公開版にだけ要るので、必須にはしない。
    expect(plugin.userConfig['access_key']).toMatchObject({ type: 'string', sensitive: true });
    expect(plugin.userConfig['access_key']?.required).toBeUndefined();
    expect(plugin.userConfig['server_url']).toMatchObject({ type: 'string', default: 'https://fence-mcp.tommie.jp/mcp' });
    // 必須にすると、既定があっても「必須の設定が未設定」と言われる。
    expect(plugin.userConfig['server_url']?.required).toBeUndefined();
    // 版は書かない (書くと、変えるまで入れた人の手元が更新されない)。
    expect(plugin.version).toBeUndefined();
  });

  it('スキルは、サーバーの道具を全部、その名前で呼ぶ', () => {
    const skill = readFileSync(pathOf('../plugin/skills/tommie-fence/SKILL.md'), 'utf8');
    expect(skill).toMatch(/^---\nname: tommie-fence\n/);
    const host = { library: {}, drawers: {}, simulator: () => Promise.resolve('busy') } as unknown as Host;
    for (const { name } of toolsOf(host)) expect(skill).toContain(`\`${name}\``);
  });
});
