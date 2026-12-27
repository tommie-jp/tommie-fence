#!/usr/bin/env node
// KiCad の公式の記号の**全部のピンに線を引いて**、ネットリストと図の線の端を確かめる (Docker は要らない)。
//
//   npm run kicad:nets                       全数
//   npm run kicad:nets -- Timer Device/R     名指しした物だけ
//   npm run kicad:nets -- --shard=2/3        全数を 3 組に分けたうちの 2 組め (CI が別々のジョブで並べて回す)
//   npm run kicad:nets -- --list=out.tsv     見つけた物を全部、1 行ずつ書き出す
//   npm run kicad:nets -- --update           既知の表 (known-nets.json) を書き直す
//
// 正解は記号の字から数える (wiring.mjs)。KiCad のネットリストと同じ決め: 同じ場所に重なったピンはつながり、ほかとは混ざらない。
import { availableParallelism } from 'node:os';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { HEAVY, batchesOf, shardOf } from './batches.mjs';
import { runPool } from './pool.mjs';
import { parseArgs } from './report.mjs';
import { runMain, settle } from './settle.mjs';
import { WIRING } from './wiring.mjs';

const USAGE = '使い方: npm run kicad:nets -- [ライブラリか ライブラリ/記号 …] [--list=<ファイル>] [--update] [--shard=<番>/<組の数>] [--jobs=<数>]';

await runMain(async () => {
  const { only, update, list, jobs, shard } = parseArgs(process.argv.slice(2), availableParallelism(), ['update', 'list', 'jobs', 'shard']);
  const started = performance.now();
  const { libraries } = await loadArchive({ said: console.error });
  const { mine, elsewhere } = shardOf(batchesOf(libraries, only, HEAVY), shard);
  const results = await runPool(new URL('./nets-worker.mjs', import.meta.url), mine, { jobs });
  const sum = (key) => results.reduce((total, one) => total + one[key], 0);
  if (shard !== null) console.log(`${shard.count} 組に分けたうちの ${shard.index} 組め (ほかの組の記号 ${elsewhere.size} 個は見ていません)`);
  console.log(`記号 ${results.length} 個・図 ${sum('figures')} 枚に線 ${sum('wires')} 本を引きました (${((performance.now() - started) / 1000).toFixed(1)} 秒)`);
  console.log(`線を引いていない記号 ${results.filter(({ figures }) => figures === 0).length} 個 (ピンの無い記号など。断り方は kicad:sweep が見る)`);
  console.log(`線を引けないピン ${sum('left')} 本 (番号を同じ番号の別のピンに譲り、名前も無い物)\n`);
  settle({ results, checks: WIRING, known: new URL('./known-nets.json', import.meta.url), command: 'npm run kicad:nets', isPartial: only.length > 0, update, list, elsewhere });
}, USAGE);
