#!/usr/bin/env node
// KiCad の回路図 (.kicad_sch) のフォルダから、使っている公式の記号の名前と、使っている枚数を数えて表 (JSON) にする。
//
//   node --experimental-transform-types scripts/kicad-reach/names/count.mjs <.kicad_sch のフォルダ> <出力.json> "<出どころの 1 行>"
//
// - 数えるのは**枚数** (1 枚に何個置いても 1)。1 枚に 200 個置いた抵抗が、表を占めないようにする
// - 公式のライブラリの名前だけを載せる。作者のライブラリは、どの宿主も引けないので載せない
// - `absent` は、ライブラリは公式なのに、版を固定した書庫に無い名前 (古い名前か、作者が書き足した記号)
// - **回路図そのものと、その出どころの一覧は載せない** (名前と数だけ)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSafeKicadName } from '../../../packages/fence-kit/src/index.ts';
import { loadArchive } from '../../../packages/part-index/src/node.ts';
import { runMain } from '../../kicad-sweep/settle.mjs';
import { countNames } from './tables.mjs';

const USAGE = '使い方: count.mjs <.kicad_sch のフォルダ> <出力.json> "<出どころの 1 行>"';

await runMain(async () => {
  const [root, out, from, ...rest] = process.argv.slice(2);
  if (from === undefined || rest.length > 0) throw new Error('フォルダ・出力・出どころの 3 つを書きます');
  const { libraries } = await loadArchive({ said: console.error });
  const texts = readdirSync(root, { recursive: true }).filter((path) => path.endsWith('.kicad_sch')).sort().map((path) => readFileSync(join(root, path), 'utf8'));
  const counted = countNames(texts, new Map(libraries.map(({ library, symbols }) => [library, symbols])), isSafeKicadName);
  writeFileSync(out, `${JSON.stringify({ from, sheets: texts.length, ...counted }, null, 1)}\n`);
  console.log(`${texts.length} 枚: 公式の記号 ${Object.keys(counted.names).length} 個・書庫に無い名前 ${Object.keys(counted.absent).length} 個 → ${out}`);
}, USAGE);
