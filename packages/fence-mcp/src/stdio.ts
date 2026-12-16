import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { renderTex } from 'circuit-fence/tex';
import { libraryNear } from './host/library.ts';
import { readLocal } from './host/local.ts';
import { bakePng } from './host/png.ts';
import { createTexQueue } from './host/tex.ts';
import { createServer } from './server.ts';

/**
 * 手元版の入口 (stdio)。Claude Code や Claude Desktop が、このプロセスを起こして標準入出力で話す。
 *
 * **標準出力は MCP の通り道。** TeX のエンジン (node-tikzjax) は落ちたときのログを `console.log` に
 * 書くので、そのままだと通り道に字が混ざって話が壊れる。`console.log` を標準エラーへ回す。
 */
console.log = (...args: unknown[]): void => {
  console.error(...args);
};

/** この入口が置いてある場所 (束ねた後は `dist/`、ソースのままなら `src/`)。 */
const here = dirname(realpathSync(process.argv[1] ?? '.'));

const server = createServer({
  library: libraryNear(here),
  drawers: { tex: createTexQueue(renderTex), png: bakePng },
  local: readLocal,
});

// CommonJS で束ねるので、最上段では待てない。つなげなかったら、理由を標準エラーに書いて終わる。
server.connect(new StdioServerTransport()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
