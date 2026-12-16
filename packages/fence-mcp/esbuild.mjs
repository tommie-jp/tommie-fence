import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const production = process.argv.includes('--production');
const here = dirname(fileURLToPath(import.meta.url));

/**
 * 束ねない 2 つ。node-tikzjax は WASM とフォントを実ファイルとして持ち歩き、sharp は OS ごとの
 * ネイティブ実装を持つ。どちらも dependencies に載せて、呼ぶ側の node_modules に任せる。
 */
const NATIVE = ['node-tikzjax', 'sharp'];

/**
 * 手元版の入口 (stdio)。CommonJS で出すのは、依存の yaml が CJS 実装を持ち込むため
 * (circuit-fence の esbuild.mjs と同じ事情)。package.json は "type": "module" なので拡張子は .cjs。
 */
await esbuild.build({
  entryPoints: ['src/stdio.ts'],
  outfile: 'dist/server.cjs',
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  external: NATIVE,
  banner: { js: '#!/usr/bin/env node' },
  // CommonJS には import.meta が無い (circuit-fence の texFonts.ts は require があればそちらを使う)。
  define: { 'import.meta.url': 'undefined' },
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
});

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
  logLevel: 'warning',
});
const { collectLibrary } = await import(pathToFileURL(collector).href);
rmSync(collector);

const library = collectLibrary(join(here, '..', '..'));
mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist', 'library.json'), JSON.stringify(library));
const count = Object.values(library).reduce((sum, { docs, examples }) => sum + docs.length + examples.length, 0);
console.log(`  dist/library.json  手引きと例 ${count} 本`);
