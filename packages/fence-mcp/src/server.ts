import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { KINDS, KIND_READING } from './core/kinds.ts';
import { VERSION } from './core/version.ts';
import { toolsOf } from './tools.ts';
import type { Host } from './tools.ts';

/**
 * 道具の表を MCP のサーバーに登録する。**SDK を知っているのはここと入口だけ** — 入口
 * (stdio・後で HTTP) は、できたサーバーを自分の伝え方につなぐ。
 */

const INSTRUCTIONS = [
  'tommie-fence は、Markdown のフェンスに YAML を書くと電子工作の図 (回路図・ブレッドボード図・ユニバーサル基板・銅張り基板・測定器の画面) になる道具です。',
  '文法は独自なので、書く前に fence_guide で手引きを読み、fence_examples で近い例を見ます。',
  '書いたら fence_check で確かめ (ネットリスト・読めなかった所・検査)、fence_render で図にして目で確かめます。',
  'どの道具も読むだけで、何も書き換えません。',
].join('');

/** どの道具も読むだけ。同じ入力には同じ結果を返し、外の世界に手を出さない。 */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export function createServer(host: Host): McpServer {
  const server = new McpServer({ name: 'tommie-fence', title: 'tommie-fence', version: VERSION }, { instructions: INSTRUCTIONS });
  for (const tool of toolsOf(host)) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(tool.outputSchema === undefined ? {} : { outputSchema: tool.outputSchema }),
      annotations: { title: tool.title, ...READ_ONLY },
    }, async (args: unknown) => {
      const { content, structuredContent, isError } = await tool.run(args);
      return {
        content: content.map((part) => ({ ...part })),
        ...(structuredContent === undefined ? {} : { structuredContent: { ...structuredContent } }),
        ...(isError === true ? { isError } : {}),
      };
    });
  }
  // 同じ手引きを「リソース」にも載せる。人が会話に添えるための物で、AI が自分で引く本筋は fence_guide。
  for (const kind of KINDS) {
    for (const doc of host.library[kind].docs) {
      const uri = `fence://${kind}/${doc.id}`;
      server.registerResource(`${kind}-${doc.id}`, uri, {
        title: `${kind}: ${doc.title}`,
        description: `${KIND_READING[kind]} (${kind}) の手引き`,
        mimeType: 'text/markdown',
      }, () => ({ contents: [{ uri, mimeType: 'text/markdown', text: doc.text }] }));
    }
  }
  return server;
}
