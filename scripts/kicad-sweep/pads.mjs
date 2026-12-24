#!/usr/bin/env node
// KiCad の公式の記号のピンの番号を、その記号が指すフットプリントのパッドの番号と突き合わせる (Docker は要らない)。
//
//   npm run kicad:pads                       全数
//   npm run kicad:pads -- Timer Device/R     名指しした物だけ
//   npm run kicad:pads -- --list=out.tsv     見つけた物を全部、1 行ずつ書き出す
//   npm run kicad:pads -- --update           既知の表 (known-pads.json) を書き直す
//
// ピンの番号の読み違いを、記号とは別に作られた資料 (フットプリント) で確かめる。表に載っているのは KiCad のデータの側の
// 食い違いで、**こちらでは直さない** (記号はそのまま描く)。
import { readKicadSymbol } from '../../packages/fence-kit/src/index.ts';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { batchesOf } from './batches.mjs';
import { loadFootprints } from './footprints.mjs';
import { matchPads, PADDING } from './padding.mjs';
import { parseArgs } from './report.mjs';
import { runMain, settle } from './settle.mjs';

const USAGE = '使い方: npm run kicad:pads -- [ライブラリか ライブラリ/記号 …] [--list=<ファイル>] [--update]';

await runMain(async () => {
  const { only, update, list } = parseArgs(process.argv.slice(2), 1, ['update', 'list']);
  const started = performance.now();
  const [{ libraries }, footprints] = await Promise.all([loadArchive({ said: console.error }), loadFootprints(console.error)]);
  let [unread, without] = [0, 0];
  const results = batchesOf(libraries, only).flatMap(({ library, names, symbols }) => names.flatMap((name) => {
    const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
    if (!read.ok) {
      unread += 1;
      return [];
    }
    const result = matchPads(`${library}/${name}`, read.value, footprints);
    if (result === null) without += 1;
    return result === null ? [] : [result];
  }));
  console.log(`記号 ${results.length} 個のピンを、フットプリント ${new Set(results.map(({ footprint }) => footprint)).size} 個のパッドと比べました (${((performance.now() - started) / 1000).toFixed(1)} 秒)`);
  console.log(`比べていない記号: フットプリントの書かれていない物 ${without} 個・読めない物 ${unread} 個 (ピンの無い記号など)\n`);
  settle({ results, checks: PADDING, known: new URL('./known-pads.json', import.meta.url), command: 'npm run kicad:pads', isPartial: only.length > 0, update, list });
}, USAGE);
