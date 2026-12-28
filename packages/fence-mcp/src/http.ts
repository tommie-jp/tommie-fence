import { existsSync, realpathSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { dirname, join } from 'node:path';
import { VERSION } from './core/version.ts';
import { ConfigError, HTTP_LIMITS, configOf } from './host/config.ts';
import type { HttpConfig } from './host/config.ts';
import { kicadSymbolsIn, serverKicad } from './host/kicad.ts';
import { libraryNear } from './host/library.ts';
import { bakePng, inTurn } from './host/png.ts';
import type { PngBaker } from './host/png.ts';
import { simulatorNear } from './host/simulator.ts';
import { createToolThread, spawnToolThread } from './host/toolThread.ts';
import { viewNear } from './host/view.ts';
import { whereOf } from './host/where.ts';
import { createListener } from './httpServer.ts';

/**
 * 公開版の入口 (Streamable HTTP)。`node dist/http.cjs` で待ち受けを始める。設定は環境変数 (`host/config.ts`)。
 *
 * **図の中身をログに出さない。** 束ねたライブラリが `console.log` に何かを書いても図の中身が漏れないよう、
 * `console.log` は捨てる。標準出力に出すのは、要求 1 つにつき 1 行の記録 (JSON) だけ。始まりと終わりの知らせ、設定の誤りは標準エラーに出す。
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

/**
 * KiCad の公式の記号を置いたフォルダ (`FENCE_MCP_KICAD`) を書いたのに引けなければ、始めない。
 * 起きてしまうと `/healthz` は答えるので、ライブラリの欠けた版が気付かれずに動き続ける。
 */
function kicad(): { readonly kicad: ReturnType<typeof serverKicad> } | Record<string, never> {
  if (settings.kicad === null) return {};
  try {
    console.error(`fence-mcp: KiCad の公式の記号 ${kicadSymbolsIn(settings.kicad)} 個を引けます (FENCE_MCP_KICAD)`);
    return { kicad: serverKicad(settings.kicad) };
  } catch (error) {
    console.error(`fence-mcp: FENCE_MCP_KICAD のフォルダから KiCad の記号を引けません。${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  }
}
const kicadHost = kicad();

/**
 * PNG を焼く。失敗の文面はサーバーの中の話なので、相手に返さず、種類と場所だけを標準エラーに書く。
 * **同時には 1 枚だけ焼く** (`inTurn`)。大きな基板図は 1 枚で 100 MB を越えるメモリを使い、何枚も同時に焼くとコンテナの上限を越える。
 */
const png: PngBaker = inTurn(async (svg, options) => {
  try {
    return await bakePng(svg, options);
  } catch (error) {
    console.error(`fence-mcp: PNG に焼けませんでした: ${whereOf(error)}`);
    throw new Error('画像にする所で失敗しました');
  }
});
const drawers = { png };

// 道具も別のスレッドで動かす。重い図が来ても受け口は答え続け、返事が途絶えたらスレッドごと止める。
const toolPath = join(here, 'tool-worker.cjs');
const run = existsSync(toolPath)
  ? createToolThread({
    spawn: () => spawnToolThread(toolPath),
    drawers,
    stallMs: HTTP_LIMITS.toolStallMs,
    maxWaiting: HTTP_LIMITS.toolWaiting,
    report: (message) => console.error(`fence-mcp: ${message}`),
  })
  : undefined;
if (!existsSync(toolPath)) console.error(`fence-mcp: ${toolPath} がありません。重い図を打ち切れないまま動きます (npm run build で作ります)`);

/** 会話の中に図を出す画面 (束ねたときに隣に出る)。 */
const view = viewNear(here);

const server = createHttpServer(createListener({
  host: {
    library: libraryNear(here),
    drawers,
    // 回すのは道具のスレッドの側 (同じ設定を読む)。こちらは、道具を並べるのと、スレッドが無いときのため。
    ...simulatorNear(here, settings.sim, HTTP_LIMITS.simulateMemoryKb),
    // 引くのも道具のスレッドの側 (同じ環境変数を読む)。こちらは、スレッドが無いときのため。
    ...kicadHost,
    onFailure: (error) => console.error(`fence-mcp: 道具の中で失敗しました: ${whereOf(error)}`),
    ...(settings.view && view !== undefined ? { view } : {}),
  },
  config: settings,
  ...(run === undefined ? {} : { run }),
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
