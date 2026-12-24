#!/usr/bin/env node
// KiCad の公式の記号を、**KiCad 自身が描いた図**と全数で突き合わせる (52 の docs/204 の段 2・3)。
//
//   npm run kicad:compare                       全数 (Docker が要る)
//   npm run kicad:compare -- Timer              名指しした冊だけ
//   npm run kicad:compare -- --no-turns         回さない向きだけ (速い)
//   npm run kicad:compare -- --html=out.html    違う記号を、KiCad の図と並べた頁にする
//   npm run kicad:compare -- --update           既知の違いの表 (known-kicad.json) を書き直す
//
// - 比べるのは線の通る点と、番号・名前の字とその置き場 (against.mjs)
// - 回さない向きは記号の書き出しと、残る 7 つの向きは回路図に並べて描かせた図 (sheet.mjs) と比べる
// - 読み手か描き手を変えたときと、書庫の版を上げたときに回す。毎回の CI には入れない (コンテナが 800 MB ある)
// - 正解の版も固定する。上げるときは IMAGE を替え、--update の差分を見る
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { kicadParentOf } from '../../packages/fence-kit/src/index.ts';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { AGAINST } from './against.mjs';
import { runPool } from './pool.mjs';
import { compare, knownOf, pageOf, parseArgs, totals } from './report.mjs';

const KNOWN = new URL('./known-kicad.json', import.meta.url);
const IMAGE = 'kicad/kicad:10.0.9@sha256:a76312572fee46b01e877c387935de542c5715d5c538ae7a6b3557663e92cc10';
const SHOWN = 30;
/** 回路図 1 枚に並べる記号のピンの数の合計。1 枚の SVG が 20 MB ほどになる所。 */
const SHEET_PINS = 1000;

const USAGE = `使い方: npm run kicad:compare -- [ライブラリ …] [--no-turns] [--html=<ファイル>] [--update] [--jobs=<数>]`;

function run(command, args) {
  const { status, error, stderr } = spawnSync(command, args, { encoding: 'utf8' });
  if (error !== undefined || status !== 0) throw new Error(`${command} ${args[0]} が動きません: ${(error?.message ?? stderr).trim()}`);
}

function options() {
  const parsed = parseArgs(process.argv.slice(2), availableParallelism());
  if (parsed.sample > 0) throw new Error('--sample は kicad:sweep だけの指定です');
  return parsed;
}

/** 回した図の束: 派生でない記号を、ピンの数で切り分ける。 */
function sheetsOf({ library, symbols }) {
  const sheets = [];
  let pins = Infinity;
  for (const [name, text] of symbols) {
    if (kicadParentOf(text) !== undefined) continue;
    const count = text.split('(pin ').length;
    if (pins + count > SHEET_PINS) {
      sheets.push({ library, names: [], symbols: new Map(), isTurned: true });
      pins = 0;
    }
    pins += count;
    const sheet = sheets.at(-1);
    sheet.names.push(name);
    sheet.symbols.set(name, text);
  }
  return sheets;
}

/** 同じ記号の、回さない向きと回した向きの結果を 1 つにまとめる。 */
function merged(results) {
  const all = new Map();
  for (const one of results) {
    const was = all.get(one.ref);
    if (was === undefined) {
      all.set(one.ref, one);
      continue;
    }
    const findings = Object.keys(AGAINST).flatMap((check) => {
      const some = [...was.findings, ...one.findings].filter((finding) => finding.check === check);
      return some.length === 0 ? [] : [{ ...some[0], count: some.reduce((sum, { count }) => sum + count, 0) }];
    });
    all.set(one.ref, { ...was, ...one, figures: was.figures + one.figures, findings });
  }
  return [...all.values()];
}

async function main() {
  const { only, turns, html, update, jobs } = options();
  const started = performance.now();
  run('docker', ['pull', '--quiet', IMAGE]);
  const { path, libraries } = await loadArchive({ said: console.error });
  const unknown = only.filter((name) => !libraries.some(({ library }) => library === name));
  if (unknown.length > 0) throw new Error(`公式ライブラリに無い冊です: ${unknown.join(', ')}`);
  const used = libraries.filter(({ library }) => only.length === 0 || only.includes(library));
  const batches = [
    ...used.map(({ library, symbols }) => ({ library, names: [...symbols.keys()], symbols: new Map(symbols) }))
      // 大きい冊から配る (終わりぎわに 1 人だけが大きい冊を抱えないように)。
      .sort((a, b) => b.names.length - a.names.length),
    ...(turns ? used.flatMap(sheetsOf) : []),
  ];

  const root = mkdtempSync(join(tmpdir(), 'kicad-symbols-'));
  let results;
  try {
    run('tar', ['-xzf', path, '-C', root, '--strip-components=1']);
    results = merged(await runPool(new URL('./compare-worker.mjs', import.meta.url), batches, { workerData: { root, image: IMAGE, withPictures: html !== null }, jobs }));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  console.log(`記号 ${results.length} 個・図 ${results.reduce((sum, one) => sum + one.figures, 0)} 枚を KiCad の図と比べました (${((performance.now() - started) / 1000).toFixed(1)} 秒)\n`);
  for (const { check, symbols, count, example } of totals(results, AGAINST)) {
    console.log(`${String(symbols).padStart(6)} 個 ${String(count).padStart(7)} 件  ${check.padEnd(9)}${AGAINST[check]}${example === '' ? '' : `\n${' '.repeat(20)}例: ${JSON.stringify(example)}`}`);
  }
  if (html !== null) {
    const pictures = results.filter((one) => one.pictures !== undefined).flatMap(({ ref, findings, pictures: { theirs, own } }) => {
      const note = findings.map(({ check, count, detail }) => `${check} ${count} 件: ${detail}`).join(' / ');
      return [{ title: `${ref} — KiCad`, note, svg: theirs?.replace(/^[\s\S]*?(?=<svg)/, '') ?? null }, { title: `${ref} — こちら`, note: '', svg: own }];
    });
    writeFileSync(html, pageOf([{ heading: 'KiCad の図と違う記号', pictures }]));
    console.log(`\n図の一覧: ${html}`);
  }
  if (update) {
    writeFileSync(KNOWN, `${JSON.stringify(knownOf(results, AGAINST), null, 1)}\n`);
    console.log('\nknown-kicad.json を書き直しました');
  }
  const known = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : {};
  const { worse, stale } = compare(results, known, { isPartial: only.length > 0 || !turns, checks: AGAINST });
  for (const { ref, check, was, count, detail, at } of worse.slice(0, SHOWN)) console.error(`  増えた: ${check} ${ref} (${[at.id, at.words].filter((word) => word !== '').join(' ')}) ${was} → ${count} 件。${detail}`);
  for (const { ref, check, was, count } of stale.slice(0, SHOWN)) console.error(`  減った: ${check} ${ref} ${was} → ${count} 件`);
  if (worse.length + stale.length > 0) {
    console.error(`\n表 (known-kicad.json) より増えた違い ${worse.length} 件・減った違い ${stale.length} 件。確かめたら npm run kicad:compare -- --update で表を書き直します`);
    process.exitCode = 1;
  } else console.log('\n表 (known-kicad.json) と同じです');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (process.argv.length > 2) console.error(`\n${USAGE}`);
  process.exitCode = 2;
}
