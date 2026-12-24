#!/usr/bin/env node
// KiCad の公式の記号の**全部**を回路に入れて、全部のピンが正しくつながるかを確かめる。
//
//   npm run kicad:every                      全数 (Docker が動いていれば、同じ図を KiCad にも渡す)
//   npm run kicad:every -- Timer Device/R    名指しした物だけ
//   npm run kicad:every -- --no-kicad        KiCad に渡さない (Docker が要らない)
//   npm run kicad:every -- --list=out.tsv    見つけた物を全部、1 行ずつ書き出す
//   npm run kicad:every -- --update          既知の表 (known-every.json) を書き直す
//
// ピンの役割は記号から取る (autoPart.mjs)。**資料との突き合わせと計算は、しない** — それは kicad:circuits の仕事。
import { availableParallelism } from 'node:os';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { batchesOf } from '../kicad-sweep/batches.mjs';
import { hasDocker, pullKicad } from '../kicad-sweep/container.mjs';
import { runPool } from '../kicad-sweep/pool.mjs';
import { parseArgs } from '../kicad-sweep/report.mjs';
import { runMain, settle } from '../kicad-sweep/settle.mjs';
import { CIRCUIT_CHECKS } from './judge.mjs';
import { AROUND, withKicad } from './kicad.mjs';

/** 働き手に 1 度に渡す記号の字の長さの目安。大きい FPGA ばかりの束を 1 人に持たせない。 */
const HEAVY = 1_000_000;
/** KiCad を同時に動かす数の上限 (1 つで数百 MB 使う)。 */
const KICAD_JOBS = 16;

const USAGE = '使い方: npm run kicad:every -- [ライブラリか ライブラリ/記号 …] [--no-kicad] [--list=<ファイル>] [--update] [--jobs=<数>]';

await runMain(async () => {
  const { only, kicad, update, list, jobs } = parseArgs(process.argv.slice(2), availableParallelism(), ['no-kicad', 'update', 'list', 'jobs']);
  const skipped = !kicad ? '--no-kicad' : hasDocker() ? null : 'Docker が動いていない';
  if (update && skipped !== null) throw new Error(`KiCad に渡さずに表は書き直せません (${skipped})`);
  if (skipped === null) pullKicad();
  const started = performance.now();
  const { libraries } = await loadArchive({ said: console.error });
  const shared = new Map(AROUND.map((ref) => ref.split('/')).map(([book, name]) => [book, new Map([[name, libraries.find(({ library }) => library === book).symbols.get(name)]])]));
  const results = await runPool(new URL('./every-worker.mjs', import.meta.url), batchesOf(libraries, only, HEAVY), { jobs: skipped === null ? Math.min(jobs, KICAD_JOBS) : jobs, workerData: { kicad: skipped === null, shared } });
  const sum = (key) => results.reduce((total, one) => total + one[key], 0);
  const bare = results.filter(({ figures }) => figures === 0);
  const all = libraries.reduce((total, { symbols }) => total + symbols.size, 0);
  console.log(`記号 ${results.length} 個 (KiCad の公式の記号 ${all.toLocaleString('en-US')} 個の ${(results.length / all * 100).toFixed(1)}%) を、回路 ${sum('figures')} 枚に入れて、ピン ${sum('wired')} 本をつなぎました (${((performance.now() - started) / 1000).toFixed(1)} 秒)`);
  console.log(`  つなぐピンが無い記号 ${bare.length} 個 (絵だけの記号や、NC だけの記号)`);
  console.log(`  KiCad との突き合わせ: ${skipped === null ? '回した' : `飛ばした (${skipped})`}\n`);
  settle({ results, checks: withKicad(CIRCUIT_CHECKS, skipped === null), known: new URL('./known-every.json', import.meta.url), command: 'npm run kicad:every', isPartial: only.length > 0 || skipped !== null, update, list });
}, USAGE);
