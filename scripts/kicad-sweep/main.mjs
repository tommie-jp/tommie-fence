#!/usr/bin/env node
// KiCad の公式の記号 (約 23,000 個) を**全部描いて**、崩れを機械で探す (52 の docs/204 の段 1)。
//
//   npm run kicad:sweep                         全数を、全ユニット × 8 通りの向きで
//   npm run kicad:sweep -- Timer Device/R       名指しした物だけ
//   npm run kicad:sweep -- --no-turns           向きを回さずに (速い)
//   npm run kicad:sweep -- --html=out.html --sample=300    落ちた物と、無作為の 300 個を 1 頁に並べて人が見る
//   npm run kicad:sweep -- --update             既知の不合格の表を書き直す
//
// - 見る物は checks.mjs の `CHECKS`。**KiCad の図と同じ形かは見ない** (正解が要るので別の試験)
// - 既に分かっている不合格は known.json に数で載せ、**増えたら落とし、減ったら表を直させる** (ラチェット)。
//   わざとそうしている物 (ピンの無い記号を断る) も同じ表に入る
// - 記号は版を固定した公式ライブラリを控えから読む。無ければ 12 MB を取る (part-index)。
//   **リポジトリには記号の字も図も入れない** (CC-BY-SA)。表に入るのは参照の名前と数だけ
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { kicadParentOf } from '../../packages/fence-kit/src/index.ts';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { CHECKS, TURNED_CHECKS, pictureOf } from './checks.mjs';
import { USAGE, compare, knownOf, pageOf, parseArgs, pick, totals } from './report.mjs';

const KNOWN = new URL('./known.json', import.meta.url);
/** 働き手に 1 度に渡す記号の数。大きいと、終わりぎわに 1 人だけが働く。 */
const BATCH = 60;
/** 端末に並べる件数。 */
const SHOWN = 30;

/** 名前と、その `extends` の親だけの字 (ライブラリ全部を働き手へ写さない)。 */
function textsFor(names, symbols) {
  const texts = new Map();
  for (const name of names) {
    for (let wanted = name; wanted !== undefined && symbols.has(wanted) && !texts.has(wanted);) {
      const text = symbols.get(wanted);
      texts.set(wanted, text);
      wanted = kicadParentOf(text);
    }
  }
  return texts;
}

function batchesOf(libraries, only) {
  const wanted = new Set(only);
  const batches = libraries.flatMap(({ library, symbols }) => {
    const names = [...symbols.keys()].filter((name) => only.length === 0 || wanted.has(library) || wanted.has(`${library}/${name}`)).sort();
    return Array.from({ length: Math.ceil(names.length / BATCH) }, (_, index) => names.slice(index * BATCH, (index + 1) * BATCH))
      .map((part) => ({ library, names: part, symbols: textsFor(part, symbols) }));
  });
  const known = new Set(libraries.flatMap(({ library, symbols }) => [library, ...[...symbols.keys()].map((name) => `${library}/${name}`)]));
  const unknown = only.filter((ref) => !known.has(ref));
  if (unknown.length > 0) throw new Error(`公式ライブラリに無い名前です: ${unknown.join(', ')}`);
  return batches;
}

/** 束を働き手に順に配る。1 人でも倒れたら全体を失敗にする (調べ残しを「見つからなかった」にしない)。 */
async function sweep(batches, { turns, jobs }) {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: Math.min(jobs, batches.length) }, () => new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { turns } }));
  try {
    await Promise.all(workers.map((worker) => new Promise((done, fail) => {
      const give = () => {
        const batch = batches[next];
        next += 1;
        if (batch === undefined) done();
        else worker.postMessage(batch);
      };
      worker.on('message', (some) => {
        results.push(...some);
        give();
      });
      worker.on('error', fail);
      worker.on('exit', (code) => fail(new Error(`働き手が途中で終わりました (${code})`)));
      give();
    })));
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
  return results.sort((a, b) => (a.ref < b.ref ? -1 : 1));
}

function writePage(path, libraries, groups) {
  const texts = new Map(libraries.map(({ library, symbols }) => [library, symbols]));
  const drawn = groups.map(({ heading, items }) => ({
    heading,
    pictures: items.map(({ ref, note, at }) => {
      const { svg, why } = pictureOf(ref, texts.get(ref.split('/')[0]), at);
      return { title: `${ref}${at === null || at === undefined ? '' : ` ${at.id} ${at.words}`}`, note: why ?? note, svg };
    }),
  }));
  writeFileSync(path, pageOf(drawn));
}

async function main() {
  const options = parseArgs(process.argv.slice(2), availableParallelism());
  const started = performance.now();
  const { libraries } = await loadArchive({ said: console.error });
  const batches = batchesOf(libraries, options.only);
  const results = await sweep(batches, options);

  const sum = (key) => results.reduce((total, one) => total + one[key], 0);
  console.log(`記号 ${results.length} 個・ユニット ${sum('units')}・図 ${sum('figures')} 枚 (${((performance.now() - started) / 1000).toFixed(1)} 秒)\n`);
  for (const { check, symbols, count, example } of totals(results)) {
    console.log(`${String(symbols).padStart(6)} 個 ${String(count).padStart(7)} 件  ${check.padEnd(11)}${CHECKS[check]}${example === '' ? '' : `\n${' '.repeat(22)}例: ${JSON.stringify(example)}`}`);
  }

  if (options.update) {
    writeFileSync(KNOWN, `${JSON.stringify(knownOf(results), null, 1)}\n`);
    console.log('\nknown.json を書き直しました');
  }
  const known = JSON.parse(readFileSync(KNOWN, 'utf8'));
  const { worse, stale } = compare(results, known, { isPartial: options.only.length > 0, turns: options.turns });

  if (options.html !== null) {
    const isNamed = options.only.length > 0;
    const failed = isNamed ? results.flatMap(({ ref, findings }) => findings.map((one) => ({ ...one, ref }))) : worse;
    const clean = results.filter(({ findings }) => findings.length === 0).map(({ ref }) => ({ ref, note: '', at: null }));
    writePage(options.html, libraries, [
      ...Object.entries(CHECKS).map(([check, what]) => ({
        heading: `${check}: ${what}`, items: failed.filter((one) => one.check === check).map((one) => ({ ref: one.ref, at: one.at, note: `${one.count} 件: ${one.detail}` })),
      })),
      { heading: `無作為に選んだ物 (種 ${options.seed})`, items: pick(clean, options.sample, options.seed) },
    ].filter(({ items }) => items.length > 0));
    console.log(`\n図の一覧: ${options.html}`);
  }

  if (worse.length > 0) {
    console.error(`\n**表 (known.json) より増えた不合格: ${worse.length} 件**`);
    for (const { ref, check, was, count, detail, at } of worse.slice(0, SHOWN)) {
      console.error(`  ${check} ${ref}${at ? ` (${[at.id, at.words].filter(Boolean).join(' ')})` : ''}: ${was} → ${count} 件。${JSON.stringify(detail)}`);
    }
    if (worse.length > SHOWN) console.error(`  ほか ${worse.length - SHOWN} 件`);
  }
  if (stale.length > 0) {
    console.error(`\n表より減った不合格: ${stale.length} 件。直ったなら npm run kicad:sweep -- --update で表を書き直します`);
    for (const { ref, check, was, count } of stale.slice(0, SHOWN)) console.error(`  ${check} ${ref}: ${was} → ${count} 件`);
    if (stale.length > SHOWN) console.error(`  ほか ${stale.length - SHOWN} 件`);
  }
  if (worse.length > 0 || stale.length > 0) process.exitCode = 1;
  else if (options.turns) console.log('\n表 (known.json) と同じです');
  else console.log(`\n向きに依らない検査は表 (known.json) と同じです。${TURNED_CHECKS.join('・')} は、向きを回さないと比べ切れません (コミットの前は --no-turns を外して回します)`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (process.argv.length > 2) console.error(`\n${USAGE}`);
  process.exitCode = 2;
}
