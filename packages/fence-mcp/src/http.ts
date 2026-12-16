import { existsSync, realpathSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { dirname, join } from 'node:path';
import { renderTex } from 'circuit-fence/tex';
import { VERSION } from './core/version.ts';
import { ConfigError, HTTP_LIMITS, configOf } from './host/config.ts';
import type { HttpConfig } from './host/config.ts';
import { libraryNear } from './host/library.ts';
import { bakePng } from './host/png.ts';
import { createTexQueue } from './host/tex.ts';
import { createTimedRenderer } from './host/texWorker.ts';
import { viewNear } from './host/view.ts';
import { createListener } from './httpServer.ts';

/**
 * 公開版の入口 (Streamable HTTP)。`node dist/http.cjs` で待ち受けを始める。設定は環境変数 (`host/config.ts`)。
 *
 * **図の中身をログに出さない。** TeX のエンジン (node-tikzjax) は落ちたときのログ (図の中身を含む) を
 * `console.log` に書くことがあるので、`console.log` は捨てる。標準出力に出すのは、要求 1 つにつき 1 行の
 * 記録 (JSON) だけ。始まりと終わりの知らせ、設定の誤りは標準エラーに出す。
 */
console.log = (): void => undefined;

/** この入口が置いてある場所 (束ねた後は `dist/`、ソースのままなら `src/`)。 */
const here = dirname(realpathSync(process.argv[1] ?? '.'));

function config(): HttpConfig {
  try {
    return configOf(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`fence-mcp: 設定を読めませんでした。${error.message}`);
    process.exit(2);
  }
}

const settings = config();

// 回路図は別のスレッドで描き、長くかかったらスレッドごと止める。スレッドの入口は束ねたときに隣に出る。
// 無ければ (ソースのまま動かしているとき) 同じスレッドで描く — こちらは打ち切れない。
const workerPath = join(here, 'tex-worker.cjs');
const tex = existsSync(workerPath)
  ? createTimedRenderer({ workerPath, fallback: renderTex, timeoutMs: HTTP_LIMITS.texTimeoutMs })
  : renderTex;

/** 会話の中に図を出す画面 (束ねたときに隣に出る)。 */
const view = viewNear(here);

const server = createHttpServer(createListener({
  host: {
    library: libraryNear(here),
    drawers: { tex: createTexQueue(tex, { maxWaiting: HTTP_LIMITS.texWaiting }), png: bakePng },
    ...(settings.view && view !== undefined ? { view } : {}),
  },
  config: settings,
  log: (entry) => {
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  },
}));
server.requestTimeout = HTTP_LIMITS.requestTimeoutMs;
server.headersTimeout = HTTP_LIMITS.headersTimeoutMs;

server.on('error', (error) => {
  console.error(`fence-mcp: 待ち受けを始められませんでした。${error.message}`);
  process.exit(1);
});

server.listen(settings.port, settings.host, () => {
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : settings.port;
  console.error(`fence-mcp ${VERSION}: http://${settings.host}:${port}/mcp で待っています`);
});

/** 止めるときは、返している途中の要求を返し終えてから終わる (10 秒待っても終わらなければ切る)。 */
function stop(): void {
  console.error('fence-mcp: 終わります');
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
