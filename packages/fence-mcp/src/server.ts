import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { KINDS, KIND_READING } from './core/kinds.ts';
import { VIEW_META, VIEW_MIME, VIEW_TOOL, VIEW_TOOL_META, VIEW_URI } from './core/view.ts';
import { VERSION } from './core/version.ts';
import { toolsOf } from './tools.ts';
import type { Host } from './tools.ts';
import type { ToolRunner } from './host/toolThread.ts';
import { wordsOf } from './words/index.ts';
import type { ServerLang } from './words/index.ts';

/**
 * 道具の表を MCP のサーバーに登録する。**SDK を知っているのはここと入口だけ** — 入口
 * (stdio・後で HTTP) は、できたサーバーを自分の伝え方につなぐ。
 */

/** どの道具も読むだけ。同じ入力には同じ結果を返し、外の世界に手を出さない。 */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

/** 道具もリソースも動いている間に変わらない。変わると名乗ると、相手が知らせを待つ要求を開いたままにする。 */
const UNCHANGING = { tools: { listChanged: false }, resources: { listChanged: false } } as const;

/**
 * `lang` は AI が読む言葉 (道具の題と説明・サーバーの案内)。道具の名前と結果は変わらない。
 * `run` を渡すと、道具をその口で動かす (公開版は別のスレッドへ渡す)。省けばここで動かす。
 */
export function createServer(host: Host, lang: ServerLang = 'ja', run?: ToolRunner): McpServer {
  const words = wordsOf(lang);
  const server = new McpServer({ name: 'tommie-fence', title: 'tommie-fence', version: VERSION }, { instructions: words.instructions(host.simulator !== undefined), capabilities: UNCHANGING });
  for (const tool of toolsOf(host, lang)) {
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: z.object(tool.inputSchema),
      ...(tool.outputSchema === undefined ? {} : { outputSchema: z.object(tool.outputSchema) }),
      annotations: { title: tool.title, ...READ_ONLY },
      // 画面を持っていれば、図を描く道具に「結果はこの画面で見せる」と書き添える (画面を知らない相手は読み飛ばす)。
      ...(host.view !== undefined && tool.name === VIEW_TOOL ? { _meta: VIEW_TOOL_META } : {}),
    }, async (args: unknown) => {
      const { content, structuredContent, isError } = await (run === undefined ? tool.run(args) : run(tool.name, args, lang));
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
        description: words.guideResource(KIND_READING[kind], kind),
        mimeType: 'text/markdown',
      }, () => ({ contents: [{ uri, mimeType: 'text/markdown', text: doc.text }] }));
    }
  }
  const { view } = host;
  if (view !== undefined) {
    server.registerResource('figure-view', VIEW_URI, {
      title: words.view.title,
      description: words.view.description,
      mimeType: VIEW_MIME,
      _meta: VIEW_META,
    }, () => ({ contents: [{ uri: VIEW_URI, mimeType: VIEW_MIME, text: view, _meta: VIEW_META }] }));
  }
  return server;
}
