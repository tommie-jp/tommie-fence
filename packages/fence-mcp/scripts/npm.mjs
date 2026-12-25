#!/usr/bin/env node
// npm に出す中身 (パッケージ名は `tommie-fence-mcp`) を、1 つのフォルダに揃える。
//
//   npm run build --workspace=fence-mcp -- --production
//   npm run npm:stage --workspace=fence-mcp
//   npm publish .build/npm/tommie-fence-mcp      (release.yml が回す)
//
// `packages/fence-mcp` をそのまま出さないのは、次の 3 つのため。
//
// - 名前。モノレポの中の `fence-mcp` はタグ・コンテナ・ワークスペースの指定に使っているので変えず、出す物だけ別の名前にする
// - 中身。公開版の入口 (http.cjs・tool-worker.cjs) は要らず、束の中の他者の物 (ngspice・KiCad の記号) の表示は要る
// - 取り違え。元の package.json は `private: true` のままなので、うっかり `npm publish` しても出ない
//
//   --out <フォルダ>   揃える先。既定はリポジトリ直下の .build/npm/tommie-fence-mcp
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..');
const root = join(pkgDir, '..', '..');

const NAME = 'tommie-fence-mcp';
/** 手元版が動くのに要る物 (`dist/` から)。デスクトップ拡張 (mcpb.mjs の SERVER_FILES) の物と、起こす役・フォントの設定。 */
const SERVER_FILES = ['start.cjs', 'fonts.conf', 'server.cjs', 'library.json', 'figure-view.html', 'sim-worker.mjs'];
/** 文書とライセンス (packages/ から見た場所 → 出す物の中の場所)。 */
const DOCUMENTS = {
  'fence-mcp/README.md': 'README.md',
  'fence-mcp/README.ja.md': 'README.ja.md',
  'fence-mcp/LICENSE': 'LICENSE',
  // sim-worker.mjs の中の ngspice と eecircuit-engine。
  'fence-sim/THIRD_PARTY.md': 'THIRD_PARTY.md',
  // server.cjs の中の KiCad の記号 (CC-BY-SA 4.0)。
  'kicad-symbols/NOTICE.md': 'licenses/kicad-symbols/NOTICE.md',
  'kicad-symbols/LICENSE.md': 'licenses/kicad-symbols/LICENSE.md',
};

function fail(message) {
  console.error(`npm: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length > 0 && (args.length !== 2 || args[0] !== '--out')) fail(`知らない引数です: ${args.join(' ')} (書けるのは --out <フォルダ>)`);
const out = args.length > 0 ? resolve(args[1]) : join(root, '.build', 'npm', NAME);

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

for (const file of SERVER_FILES) {
  if (!existsSync(join(pkgDir, 'dist', file))) {
    fail(`dist/${file} がありません。先に npm run build --workspace=fence-mcp -- --production を回します`);
  }
}

// 消すのは「空か、前にここが作った物」だけ (mcpb.mjs と同じ)。
if (existsSync(out) && readdirSync(out).length > 0) {
  const manifest = join(out, 'package.json');
  if (!existsSync(manifest) || readJson(manifest).name !== NAME) fail(`${out} は空でなく、前に揃えた物でもありません。消さずに止めます`);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const file of SERVER_FILES) cpSync(join(pkgDir, 'dist', file), join(out, 'dist', file));
for (const [from, to] of Object.entries(DOCUMENTS)) cpSync(join(root, 'packages', from), join(out, to));

const { version, license, engines, dependencies } = readJson(join(pkgDir, 'package.json'));
const manifest = {
  name: NAME,
  version,
  description: 'MCP server that checks, draws and simulates electronics diagrams (schematic, breadboard, perfboard and more) written as Markdown fences',
  keywords: ['mcp', 'mcp-server', 'electronics', 'schematic', 'circuit', 'breadboard', 'perfboard', 'ngspice', 'markdown'],
  license,
  // 来歴 (provenance) の検査が、ここと GitHub のリポジトリを突き合わせる。directory は README の相対リンクの基準。
  repository: { type: 'git', url: 'git+https://github.com/tommie-jp/tommie-fence.git', directory: 'packages/fence-mcp' },
  homepage: 'https://github.com/tommie-jp/tommie-fence/tree/main/packages/fence-mcp#readme',
  bugs: 'https://github.com/tommie-jp/tommie-fence/issues',
  engines,
  bin: { [NAME]: 'dist/start.cjs' },
  files: ['dist', 'licenses', 'README.ja.md', 'THIRD_PARTY.md'],
  dependencies,
};
writeFileSync(join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`  ${out}  ${NAME}@${version}`);
