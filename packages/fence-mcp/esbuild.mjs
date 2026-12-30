import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild';
import { bundleSimWorker } from 'fence-sim/bundle';

const production = process.argv.includes('--production');
const here = dirname(fileURLToPath(import.meta.url));

/**
 * 手元のビルド (--production でないもの) は、始めに fence-mcp の版の末尾 (patch) を +1 する。
 * 公開版の Docker ビルド (--production) は上げない (52 の deploy/fence-mcp/doDeploy.sh が先に上げて積む)。
 * 上げたくないとき (bench・試験など) は FENCE_MCP_NO_BUMP=1。
 * **CI でも上げない** (`CI` は GitHub Actions が置く)。CI のビルドは束ねられることを見るだけで、
 * 上げた版はどこにも積まれず、作業ツリーに差分だけが残る。
 */
if (!production && !process.env.FENCE_MCP_NO_BUMP && !process.env.CI) {
  execFileSync(join(here, '..', '..', 'doVersion.sh'), ['fence-mcp'], { stdio: ['ignore', 'ignore', 'inherit'] });
}

/**
 * 束に刻む git ハッシュ。Docker のように .git が無い所では環境変数 FENCE_MCP_GIT_HASH で受ける。
 * 取れなければ 'unknown'。作業ツリーに未コミットの変更があれば末尾に '-dirty'。
 */
function gitHash() {
  if (process.env.FENCE_MCP_GIT_HASH) return process.env.FENCE_MCP_GIT_HASH;
  try {
    const run = (...args) => execFileSync('git', args, { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return run('rev-parse', '--short=9', 'HEAD') + (run('status', '--porcelain', '--', '.') === '' ? '' : '-dirty');
  } catch {
    return 'unknown';
  }
}
const GIT_HASH = gitHash();

/**
 * 束に刻むコミットの日時 (ISO 8601)。**ビルドした日時ではない** — 古いソースを今日組んでも新しく見えないように、
 * 中身がいつの物かを刻む (同じコミットからは同じ束になる)。.git の無い所では環境変数 FENCE_MCP_GIT_DATE で受ける。
 * 取れなければ空 (版の行に日時を出さない)。ハッシュだけを渡されたときに、別のコミットの日時を付けない。
 */
function gitDate() {
  if (process.env.FENCE_MCP_GIT_DATE || process.env.FENCE_MCP_GIT_HASH) return process.env.FENCE_MCP_GIT_DATE ?? '';
  try {
    return execFileSync('git', ['show', '-s', '--format=%cI', 'HEAD'], { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}
/** 版の埋め込み。束ねる所の全部に同じ物を渡す。 */
const BUILD = { __GIT_HASH__: JSON.stringify(GIT_HASH), __GIT_DATE__: JSON.stringify(gitDate()) };

/**
 * 束ねない 1 つ。sharp は OS ごとのネイティブ実装を持つ。dependencies に載せて、呼ぶ側の node_modules に任せる。
 */
const NATIVE = ['sharp'];

/**
 * 入口は 3 つ。手元版 (stdio)・公開版 (Streamable HTTP)・npm から手元版を起こす役 (ほかに、公開版のための道具が 2 つ)。CommonJS で出すのは、依存の yaml が CJS 実装を
 * 持ち込むため (circuit-fence の esbuild.mjs と同じ事情)。package.json は "type": "module" なので拡張子は .cjs。
 */
const ENTRIES = [
  { entry: 'src/stdio.ts', outfile: 'dist/server.cjs', bin: true },
  { entry: 'src/start.ts', outfile: 'dist/start.cjs', bin: true },
  { entry: 'src/http.ts', outfile: 'dist/http.cjs', bin: true },
  // 道具を動かすスレッド (公開版が使う)。`worker_threads` は入口をパスで受け取るので、別のファイルとして出す。
  { entry: 'src/toolWorker.ts', outfile: 'dist/tool-worker.cjs', bin: false },
  // 公開版が引く KiCad の公式の記号の置き場を作る (公開版のイメージを作るときに 1 度回す。Dockerfile)。
  { entry: 'src/kicadLibrary.ts', outfile: 'dist/kicad-library.cjs', bin: true },
];

for (const { entry, outfile, bin } of ENTRIES) {
  await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    external: NATIVE,
    ...(bin ? { banner: { js: '#!/usr/bin/env node' } } : {}),
    // CommonJS には import.meta が無い。
    define: { 'import.meta.url': 'undefined', ...BUILD },
    sourcemap: !production,
    minify: production,
    logLevel: 'info',
  });
}

/** 回路図を回す WebAssembly 版の ngspice (スレッドの入口)。約 8 MB あるので、使うまで読まれないように別のファイルにする。 */
await bundleSimWorker(join(here, 'dist', 'sim-worker.mjs'), { minify: production });
console.log('  dist/sim-worker.mjs  回路図を回す ngspice (WebAssembly 版)');

/**
 * 手引きと例を 1 つの JSON にして、束の隣に置く。集める関数は TypeScript なので、
 * いったん一時のモジュールに束ねてから呼ぶ (書き出すのは JSON だけ)。
 */
const collector = join(here, 'dist', 'collect.tmp.cjs');
await esbuild.build({
  entryPoints: ['src/host/library.ts'],
  outfile: collector,
  bundle: true,
  // 入口と同じ理由で CommonJS (yaml の CJS 実装を束に入れても落ちない)。
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  define: BUILD,
  logLevel: 'warning',
});
const { collectLibrary } = await import(pathToFileURL(collector).href);
rmSync(collector);

/**
 * 会話の中に図を出す画面を 1 つの HTML にして、束の隣に置く。束ねる関数は TypeScript なので、手引きと同じく
 * 一時のモジュールに束ねてから呼ぶ (esbuild そのものは束に入れない)。
 */
const viewBuilder = join(here, 'src', 'host', 'viewBuild.tmp.mjs');
await esbuild.build({
  entryPoints: ['src/host/viewBuild.ts'],
  outfile: viewBuilder,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  external: ['esbuild'],
  logLevel: 'warning',
});
let viewHtml;
try {
  const { buildView } = await import(pathToFileURL(viewBuilder).href);
  viewHtml = await buildView({ minify: true });
} finally {
  rmSync(viewBuilder);
}

// フォントの設定 (start.cjs が Windows で渡す)。デスクトップ拡張と同じ物。
copyFileSync(join(here, 'mcpb', 'fonts.conf'), join(here, 'dist', 'fonts.conf'));

const library = collectLibrary(join(here, '..', '..'));
mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist', 'library.json'), JSON.stringify(library));
const count = Object.values(library).reduce((sum, { docs, examples }) => sum + docs.length + examples.length, 0);
console.log(`  dist/library.json  手引きと例 ${count} 本`);
writeFileSync(join(here, 'dist', 'figure-view.html'), viewHtml);
console.log(`  dist/figure-view.html  会話の中に図を出す画面 ${(Buffer.byteLength(viewHtml) / 1024).toFixed(1)} KB`);
