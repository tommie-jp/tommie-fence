#!/usr/bin/env node
// 目印が「TeX に書いた順」で SVG に出てくるかを、実機 (WASM の TeX) で確かめる。
//
//   npm run build --workspace=circuit-fence
//   node packages/circuit-fence/scripts/mark-order.mjs <.md かディレクトリ...>
//
// なぜ要るか: フェンスは図の字を TeX に組ませず、目印の 1 文字を置かせて、描き上がった SVG で
// **目印の出てくる順**に字を差し込む (src/core/tex/marks.ts)。差し込む字の並びは目印を書いた順に
// 作るので、TeX が目印を書いた順のまま SVG に出すことが前提になる。circuitikz はラベルを
// 記号より後に描いたりするので、この前提は記号ごとに実機で確かめるしかない。
//
// 確かめ方: 目印の色を、書いた順の番号を埋めた色に 1 つずつ塗り替えてから TeX に通す。
// SVG に出てきた色を並べ、番号が 0, 1, 2, … の順になっていれば合っている。
//
// 開発時だけの道具。新しい記号や、字を置く新しい道を足したら回す。順が違った図があれば 1 で終わる。

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

const require = createRequire(import.meta.url);
const core = require('../dist/core.cjs');
const tikz = require('node-tikzjax');
const tex2svg = typeof tikz.default === 'function' ? tikz.default : tikz.default.default;

/** 目印 1 つ。箱に入れた目印は色を直に書き、素の目印はノードのオプションに色の名前を書く。 */
const MARK = /\\textcolor\[HTML\]\{FE00FE\}|circuitnotemark(?=[,\]])/g;

/** 番号を埋めた色。赤を fd に固定して、目印の色 (fe00fe) とも図のほかの色とも重ならないようにする。 */
const hexOf = (index) => `FD${index.toString(16).toUpperCase().padStart(4, '0')}`;

/** 目印を、書いた順の番号の色に塗り替える。 */
function numbered(tex) {
  let index = 0;
  const painted = tex.replace(MARK, (found) => {
    const hex = hexOf(index);
    index += 1;
    return found.startsWith('\\textcolor')
      ? `\\textcolor[HTML]{${hex}}`
      : `text={rgb,255:red,253;green,${parseInt(hex.slice(2, 4), 16)};blue,${parseInt(hex.slice(4, 6), 16)}}`;
  });
  return { tex: painted, count: index };
}

/** SVG に出てきた目印の番号 (文書の順)。 */
const seenIn = (svg) =>
  [...svg.matchAll(/<text\b[^>]*\bfill="#fd([0-9a-f]{4})"[^>]*>X<\/text>/g)].map((found) => parseInt(found[1], 16));

const filesOf = (path) =>
  statSync(path).isDirectory()
    ? readdirSync(path).sort().flatMap((name) => filesOf(join(path, name)))
    : extname(path) === '.md' ? [path] : [];

const paths = process.argv.slice(2).flatMap(filesOf);
if (paths.length === 0) {
  console.error('使い方: node scripts/mark-order.mjs <.md かディレクトリ...>');
  process.exit(2);
}

let figures = 0;
let marks = 0;
const wrong = [];

for (const path of paths) {
  const fences = core.extractCircuitFences(readFileSync(path, 'utf8'));
  for (const [at, fence] of fences.entries()) {
    const compiled = core.compileCircuit(fence.source);
    if (compiled.tex === null || compiled.tex === undefined) continue;
    const { tex, count } = numbered(compiled.tex);
    const where = `${path} (${at + 1} 枚め)`;
    if (count !== compiled.notes.length) {
      wrong.push(`${where}: 目印 ${count} 個に、差し込む字 ${compiled.notes.length} 個`);
      continue;
    }
    let svg;
    try {
      svg = await tex2svg(tex);
    } catch {
      wrong.push(`${where}: TeX が止まった`);
      continue;
    }
    const seen = seenIn(svg);
    // 色を塗り替えない本物の TeX も通す。同じノードに並んだ目印はエンジンが 1 つの器にまとめるので
    // (番号の色では色が違ってまとまらない)、本物の差し込みで目印が残らないことも見る。
    const filled = core.finishSvg(await tex2svg(compiled.tex), { notes: compiled.notes, theme: compiled.theme, width: null });
    const left = [...filled.matchAll(/<text\b[^>]*>X<\/text>/g)].length;
    const typed = compiled.notes.filter((note) => note.text === 'X').length;
    if (left !== typed) wrong.push(`${where}: 差し込んだあとに目印が ${left - typed} 個残った`);
    figures += 1;
    marks += count;
    const moved = seen.findIndex((index, position) => index !== position);
    if (seen.length !== count) {
      wrong.push(`${where}: 目印 ${count} 個のうち SVG に出たのは ${seen.length} 個`);
    } else if (moved !== -1) {
      const texts = compiled.notes.map((note) => note.text);
      wrong.push(`${where}: ${moved} 番めに ${seen[moved]} 番の目印が出た`
        + ` (書いた順: ${texts.slice(Math.max(0, moved - 1), moved + 3).join(' / ')})`);
    }
  }
}

console.log(`${figures} 枚・目印 ${marks} 個を見た`);
for (const line of wrong) console.log(`  順が違う: ${line}`);
process.exit(wrong.length === 0 ? 0 : 1);
