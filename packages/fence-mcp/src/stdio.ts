import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { bannerOf } from './core/banner.ts';
import { ConfigError, rootOf, serverLangOf, viewWanted } from './host/env.ts';
import { localKicad } from './host/kicad.ts';
import { libraryNear } from './host/library.ts';
import { readLocal } from './host/local.ts';
import { bakePng } from './host/png.ts';
import { viewNear } from './host/view.ts';
import { createServer } from './server.ts';
import type { ServerLang } from './words/index.ts';

/**
 * 手元版の入口 (stdio)。Claude Code や Claude Desktop が、このプロセスを起こして標準入出力で話す。
 *
 * **標準出力は MCP の通り道。** 束ねたライブラリが `console.log` に書くと通り道に字が混ざって話が壊れるので、
 * `console.log` を標準エラーへ回す。
 */
console.log = (...args: unknown[]): void => {
  console.error(...args);
};

/** この入口が置いてある場所 (束ねた後は `dist/`、ソースのままなら `src/`)。 */
const here = dirname(realpathSync(process.argv[1] ?? '.'));

/** 言葉と画面の設定 (`host/env.ts`)。読めなければ、理由を標準エラーに書いて終わる。 */
function settings(): { readonly lang: ServerLang; readonly view: boolean } {
  try {
    return { lang: serverLangOf(process.env), view: viewWanted(process.env) };
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`fence-mcp: 設定を読めませんでした。${error.message}`);
    process.exit(2);
  }
}

const { lang, view: wanted } = settings();
const root = rootOf(process.env);
const view = wanted ? viewNear(here) : undefined;
const library = libraryNear(here);

console.error(bannerOf(library, `Node ${process.version}, ${process.platform} ${process.arch}, lang ${lang}`));

const server = createServer({
  library,
  drawers: { png: bakePng },
  local: (path, kind) => readLocal(path, kind, root),
  kicad: localKicad,
  ...(view === undefined ? {} : { view }),
}, lang);

// CommonJS で束ねるので、最上段では待てない。つなげなかったら、理由を標準エラーに書いて終わる。
server.connect(new StdioServerTransport()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
