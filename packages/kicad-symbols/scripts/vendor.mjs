// KiCad の公式の記号ライブラリ (kicad-symbols) の手元の写しから、symbols.json の記号と
// `extends` の親を **1 文字も変えずに** symbols/ へ写す。写したら gen.mjs を回す。
//
//   node scripts/vendor.mjs <kicad-symbols を展開したディレクトリ>
//
// 取る版は symbols.json の commit。展開した物がその版かどうかは、呼ぶ人が確かめる
// (`git archive` の tar なら `git get-tar-commit-id` で分かる)。
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const from = process.argv[2];
if (from === undefined || !existsSync(from)) {
  console.error('使い方: node scripts/vendor.mjs <kicad-symbols を展開したディレクトリ>');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(join(here, 'symbols.json'), 'utf8'));
const SAFE = /^[A-Za-z0-9_.+\-#]+$/;
const out = join(here, 'symbols');
rmSync(out, { recursive: true, force: true });

let count = 0;
const copy = (lib, name, depth = 0) => {
  if (!SAFE.test(lib) || !SAFE.test(name) || depth > 4) throw new Error(`読めない名前: ${lib}/${name}`);
  const relative = join(`${lib}.kicad_symdir`, `${name}.kicad_sym`);
  const target = join(out, relative);
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(from, relative), target);
  count += 1;
  const parent = /\(extends "([^"]+)"\)/.exec(readFileSync(target, 'utf8'))?.[1];
  if (parent !== undefined) copy(lib, parent, depth + 1);
};
for (const { ref } of manifest.symbols) {
  const [lib, name] = ref.split('/');
  copy(lib, name);
}
console.log(`${count} 個のファイルを写しました (記号 ${manifest.symbols.length} 個と、その親)`);
