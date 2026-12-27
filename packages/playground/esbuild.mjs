import { createRequire } from 'node:module';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { writeExamples } from './scripts/examples.mjs';
import { iconPng } from './scripts/icon.mjs';
import { writeKicad } from './scripts/kicad.mjs';

/**
 * ページ 1 枚ぶんの組み立て。**外部から取ってくるのは KiCad の記号だけ** (下) —
 * 3 つの描画コアも例も、ここで 1 つのディレクトリに収める
 * (GitHub Pages に置くだけで動く形にするため)。
 *
 * 3 つのコアは external にせず束ねる (fence-kit と同じ流儀)。
 * circuit は `circuit-fence/src/core` から入れる — `./core` は dist を指す
 * ライブラリの出口なので、先にあちらを build しないと型も中身も無い。
 */
const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');

// **前の組み立ての残りを消してから作る。** そのまま置いておくと、
// production で作り直したあとも開発版の .map (2 MB) が残り、
// Pages にはそれごと上がる。
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

// 例はビルド時に集める。**`.md` をそのまま写す** (52 の docs/43)。
// 取りこぼしたら writeExamples が止める。
const examples = await writeExamples();
console.log(`examples: ${examples.length} 本の .md`);

/**
 * KiCad の公式の記号 (52 の docs/197 の段 C5)。**既定で入れる** — 手元で組んだ頁でも探せるように。
 * 公式ライブラリ (12 MB) は初回だけ取り、次からは控え (`~/.cache/tommie-fence`) を使う。
 * 網に頼りたくない所 (CI の試験) は `--no-kicad` で省く。省いた頁は、探す窓で「探せません」と言う。
 */
if (!process.argv.includes('--no-kicad')) {
  try {
    console.log(`kicad: 記号 ${await writeKicad('dist/kicad')} 個`);
  } catch (error) {
    throw new Error('KiCad の記号を用意できませんでした。無しで組むなら `npm run build -w playground -- --no-kicad`', { cause: error });
  }
}
await cp(fileURLToPath(new URL('sqlite3.wasm', import.meta.resolve('@sqlite.org/sqlite-wasm'))), 'dist/sqlite3.wasm');

for (const name of ['index.html', 'style.css', 'sign.webp']) {
  await cp(`src/${name}`, `dist/${name}`);
}

/**
 * スマホの入口 (PWA)。**絵札はここで焼く** — 外から持ってこない決めなので、
 * ラスタライザは足さず favicon と同じ図案を zlib で PNG に詰める
 * (52 の docs/35)。
 *
 * 道は相対で書く。**置き場が 2 つある** — GitHub Pages の
 * `/tommie-fence/` と、手元の `/` (`doPlayground.sh`)。相対なら
 * どちらでも同じ manifest が効く。
 */
for (const size of [180, 192, 512]) {
  await writeFile(`dist/icon-${size}.png`, iconPng(size));
}

/**
 * 組んだ時刻を **JST で**。読むのは手元の人なので、手元の時計と揃っていないと
 * 「新しいほうか」を目で比べられない (実機で頼まれた)。
 *
 * **CI は UTC で回る**ので、機械の時計に任せず時間帯を指定する。
 * `sv-SE` を選ぶのは、その綴りが `YYYY-MM-DD HH:MM:SS` になるため
 * (ISO と同じ並びを、時間帯を変えたまま得られる唯一の手軽な道)。
 */
const builtAt = () =>
  `${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 16)} JST`;

const icon = (size, purpose) => ({
  src: `icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose,
});
await writeFile('dist/manifest.webmanifest', `${JSON.stringify({
  name: 'tommie-fence playground',
  short_name: 'tommie-fence',
  description: 'Markdown のフェンスで電子工作の図を描く',
  lang: 'ja',
  start_url: '.',
  scope: '.',
  display: 'standalone',
  background_color: '#f6f8fa',
  theme_color: '#f6f8fa',
  icons: [icon(192, 'any'), icon(512, 'any'), icon(512, 'maskable')],
  // **`.md` を開けるアプリとして名乗る** (52 の docs/43)。Chromium の PC では
  // 「このアプリで開く」に出る。iOS は見ないので、あちらは「開く」釦のまま。
  file_handlers: [{
    action: '.',
    accept: { 'text/markdown': ['.md', '.markdown'] },
  }],
}, null, 2)}\n`);

const require = createRequire(import.meta.url);

/**
 * 拡張の版。**頁の頭に出す** (実機で「tommie-fence の後にバージョンを表示する」)。
 * ここで焼き込むのは、頁が版を知る手立てがこれしか無いため — 実行時に
 * `package.json` を読ませると、Pages に置くファイルが 1 つ増える。
 */
const version = require('../tommie-fence/package.json').version;
/**
 * 控え役 (service worker)。**版を差し込む** — 版が変わると控えの名前が変わり、
 * 古い控えは捨てられる。開発では組み立てのたびに変えたいので時刻も混ぜる。
 */
const build = production ? version : `${version}-${Date.now()}`;
await writeFile('dist/sw.js', (await readFile('src/sw.js', 'utf8')).replace('__BUILD__', build));
/**
 * `import()` で呼ぶ物は esbuild が別のかたまりに切り離す (切り離しには ESM が要る。だから頁は
 * `<script type="module">` で読む)。
 */
const options = {
  entryPoints: ['src/main.ts'],
  outdir: 'dist',
  entryNames: 'app',
  chunkNames: 'chunk-[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: !production,
  minify: production,
  /**
   * **いつ組んだか**も焼き込む。配りかたが終わる前に見て「直っていない」と
   * 読む取り違えを 3 度踏んだので、頁の側で見分けが付くようにする
   * (ログの 1 行目に出る。52 の docs/46)。秒までは要らない。
   */
  define: {
    __VERSION__: JSON.stringify(version),
    __BUILT__: JSON.stringify(builtAt()),
  },
  logLevel: 'info',
};

/**
 * マップの中 (iframe) で動く 1 本。**拡張と同じ形** — 束ねた 1 本を
 * webview が読む。頁の側 (module) とは別の世界なので iife で出す。
 *
 * **入口は fence-kit の web 版** (送り口と色の肩代わり込み)。QR ノートも
 * 同じものを `fence-kit/map.web.js` として受け取る (52 の docs/59)。
 * 頁の中では src を束ねる — dist を読むと、先に fence-kit を build しないと
 * 組めなくなる (3 つのコアの `./src/core` と同じ考え方)。
 */
const mapOptions = {
  entryPoints: ['../fence-kit/src/editor/webview/web.ts'],
  outfile: 'dist/map.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
};

if (watch) {
  // 見張るのは束ねるものだけ。HTML と CSS と例と TeX の資材は build のたびに写す。
  for (const one of [options, mapOptions]) {
    const context = await esbuild.context(one);
    await context.watch();
  }
} else {
  await esbuild.build(options);
  await esbuild.build(mapOptions);
}
