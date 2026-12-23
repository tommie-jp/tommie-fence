// symbols/ の写しから、束ねる表 (src/bundled.gen.ts) と SHA256SUMS を作る。
// **字は変えない** — JSON の字として包むだけで、読み出せば元のファイルと同じ字になる。
//   node scripts/gen.mjs          作り直す
//   node scripts/gen.mjs --check  今の物が写しと合っているかだけ見る
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(here, 'symbols.json'), 'utf8'));
const root = join(here, 'symbols');

const files = readdirSync(root).sort().flatMap((dir) =>
  readdirSync(join(root, dir)).sort().map((file) => ({
    key: `${dir.replace(/\.kicad_symdir$/, '')}/${file.replace(/\.kicad_sym$/, '')}`,
    path: `symbols/${dir}/${file}`,
    text: readFileSync(join(root, dir, file), 'utf8'),
  })));

const sums = files.map((file) => `${createHash('sha256').update(file.text).digest('hex')}  ${file.path}\n`).join('');
const source = [
  '// 自動で書き出したファイル。手で直さない。書き出すのは `npm run gen --workspace=kicad-symbols`。',
  '// **中の字は KiCad の公式の記号ライブラリの写し (CC-BY-SA 4.0)。** 出どころと帰属は NOTICE.md、条文は LICENSE.md。',
  '/*! KiCad Symbol Libraries (https://gitlab.com/kicad/libraries/kicad-symbols), verbatim copies of selected symbols.',
  ` *  Commit ${manifest.commit}. Copyright the KiCad Libraries contributors.`,
  ' *  Licensed under CC-BY-SA 4.0 with the KiCad library exception: https://www.kicad.org/libraries/license/ */',
  `export const KICAD_COMMIT = ${JSON.stringify(manifest.commit)};`,
  '',
  '/** `ライブラリ/記号` → `.kicad_sym` の字 (1 文字も変えていない)。`extends` の親も入っている。 */',
  'export const KICAD_FILES: Readonly<Record<string, string>> = {',
  ...files.map((file) => `  ${JSON.stringify(file.key)}: ${JSON.stringify(file.text)},`),
  '};',
  '',
  '/** 図に書ける記号 (`extends` の親だけの物は入らない) と、ピンの名前を借りる同梱カードの型番。 */',
  'export const KICAD_REFS: Readonly<Record<string, string | null>> = {',
  ...manifest.symbols.map((symbol) => `  ${JSON.stringify(symbol.ref)}: ${JSON.stringify(symbol.card ?? null)},`),
  '};',
  '',
].join('\n');

const targets = [[join(here, 'src/bundled.gen.ts'), source], [join(here, 'SHA256SUMS'), sums]];
if (process.argv.includes('--check')) {
  const stale = targets.filter(([path, text]) => { try { return readFileSync(path, 'utf8') !== text; } catch { return true; } });
  if (stale.length > 0) {
    console.error(`作り直しが要ります: ${stale.map(([path]) => path).join(', ')} (npm run gen --workspace=kicad-symbols)`);
    process.exit(1);
  }
} else {
  for (const [path, text] of targets) writeFileSync(path, text);
  console.log(`${files.length} 個のファイルを束ねました (${Math.round(source.length / 1024)} KB)`);
}
