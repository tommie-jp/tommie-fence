#!/usr/bin/env node
// 正しい図をわざと 1 か所壊し、`fence_check` が気づくかを数える。AI は使わない。
//
//   npm run bench -- misses                          例の図 (packages/*/examples) で
//   npm run bench -- misses <ファイルかディレクトリ…>   ほかの Markdown の図で (教科書など)
//   npm run bench -- misses --only=circuit           フェンスを選ぶ (circuit,bread,perf)
//   npm run bench -- misses --show=20                見逃した図の中身を並べる数 (既定 10)
//
// 正しい図 (壊す前に何も言われない図) だけを壊す。部品と線が同じ図は 1 枚に数える。
// 結果は `.build/bench/misses-2.json` に置き、同じ場所で測った前の回との差を出す。
import { availableParallelism } from 'node:os';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runPool } from '../kicad-sweep/pool.mjs';
import { runMain } from '../kicad-sweep/settle.mjs';
import { collectJobs, loadFences } from '../profile/fences.mjs';
import { coreOf } from './breakages.mjs';
import { FULL, HOWS, LEAST, scoreOf, tallyOf } from './judge.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = new URL('../../.build/bench/', import.meta.url);
const KIND = { circuit: 'circuit', bread: 'breadboard', perf: 'perfboard' };
const USAGE = '使い方: npm run bench -- misses [ファイルかディレクトリ …] [--only=circuit,bread,perf] [--show=10]';

const examples = () => readdirSync(`${ROOT}packages`).map((name) => `${ROOT}packages/${name}/examples`).filter((path) => existsSync(path));
/** 働き手に 1 度に渡す図の数。 */
const BATCH = 1;
const percent = (caught, all) => (all === 0 ? '—' : `${(caught / all * 100).toFixed(1)}%`);

/** 前の回を読み、今の回で上書きする。同じ場所・同じフェンスで測った物どうしだけを比べる。 */
function swap(key, tallies) {
  const file = new URL('misses-2.json', OUT);
  const kept = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  mkdirSync(OUT, { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...kept, [key]: tallies }, null, 1)}\n`);
  return kept[key] ?? null;
}

await runMain(async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, show: { type: 'string', default: '10' } } });
  const only = values.only?.split(',') ?? Object.keys(KIND);
  const unknown = only.filter((name) => KIND[name] === undefined);
  if (unknown.length > 0) throw new Error(`知らないフェンスです: ${unknown.join(', ')} (書けるのは ${Object.keys(KIND).join(', ')})`);
  const show = Number(values.show);
  if (!Number.isInteger(show) || show < 0) throw new Error('--show には 0 以上の整数を書きます');

  const seen = new Set();
  const all = collectJobs(positionals.length > 0 ? positionals : examples(), await loadFences({ only }))
    .map(({ fence, file, line, source }) => ({ ref: `${file}:${line}`, name: fence.name, kind: KIND[fence.name], source }));
  const jobs = all.filter(({ kind, source }) => {
    const key = `${kind}\n${coreOf(source)}`;
    return !seen.has(key) && seen.add(key);
  });
  if (jobs.length === 0) throw new Error('図が 1 枚もありません');
  const batches = Array.from({ length: Math.ceil(jobs.length / BATCH) }, (_, at) => jobs.slice(at * BATCH, (at + 1) * BATCH));
  const measured = await runPool(new URL('./worker.mjs', import.meta.url), batches, { jobs: Math.min(8, Math.max(1, availableParallelism() - 1)) });
  const missed = measured.flatMap(({ ref, name, missed: some }) => some.map((one) => ({ ...one, name, where: ref })));
  const loud = measured.filter(({ complaint }) => complaint !== null);
  const tallies = Object.fromEntries(only.map((name) => {
    const own = measured.filter((one) => one.name === name);
    return [name, { figures: own.length, warned: own.filter(({ complaint }) => complaint !== null).length, same: own.reduce((sum, one) => sum + one.same, 0), tally: tallyOf(own.flatMap(({ results }) => results)) }];
  }));

  console.log(`図 ${all.length} 枚のうち、部品と線が同じ図を 1 枚に数えて ${jobs.length} 枚`);
  const before = swap([only.join(), ...positionals].join(' '), tallies);
  for (const [name, one] of Object.entries(tallies)) {
    const [score, was] = [scoreOf(one), before?.[name] === undefined ? null : scoreOf(before[name])];
    console.log(`\n${name}: ${score === null ? '点なし (図か、壊した数が足りない)' : `**${score.total.toFixed(1)} 点** / 100`}${was === null ? '' : ` (前の回 ${was.total.toFixed(1)})`}`);
    if (score !== null) console.log(`  気づく ${score.found.toFixed(1)}/${FULL.found}・黙っている ${score.quiet.toFixed(1)}/${FULL.quiet}・場所を言う ${score.placed.toFixed(1)}/${FULL.placed}。図 ${one.figures} 枚、うち壊す前から文句を言われる図 ${one.warned} 枚 (壊さない)。壊しても回路が変わらず数えなかった物 ${one.same} 個`);
    for (const [kind, { all, caught }] of Object.entries(one.tally)) {
      const note = !HOWS[kind].isTold ? '(参考) ' : all < LEAST ? '(数が足りないので点に入れない) ' : '';
      console.log(`  ${percent(caught, all).padStart(6)}  ${String(caught).padStart(4)} / ${String(all).padEnd(4)}  ${note}${HOWS[kind].about}`);
    }
  }
  if (missed.length > 0 && show > 0) {
    const picked = Object.keys(HOWS).flatMap((kind) => missed.filter((one) => one.kind === kind).slice(0, show));
    console.log(`\n見逃した図 ${missed.length} 件 (壊し方ごとに ${show} 件まで)`);
    for (const { name, kind, where, what } of picked) console.log(`  ${name} ${kind}  ${where}  ${what}`);
  }
  if (loud.length > 0 && show > 0) console.log(`\n壊す前から文句を言われる図 ${loud.length} 枚 (${show} 枚まで)\n${loud.slice(0, show).map(({ name, ref, complaint }) => `  ${name}  ${ref}  ${complaint}`).join('\n')}`);
}, USAGE);
