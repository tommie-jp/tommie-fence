#!/usr/bin/env node
// KiCad の公式の記号を、**KiCad 自身が描いた図**と全数で突き合わせる (52 の docs/204 の段 2・3)。
//
//   npm run kicad:compare                       全数 (Docker が要る)
//   npm run kicad:compare -- Timer              名指しした冊だけ
//   npm run kicad:compare -- --html=out.html    違う記号を、KiCad の図と並べた頁にする
//   npm run kicad:compare -- --update           既知の違いの表 (known-kicad.json) を書き直す
//
// - 比べるのは線の通る点と、番号・名前の字とその置き場 (against.mjs)。向きは回さない
// - 読み手か描き手を変えたときと、書庫の版を上げたときに回す。毎回の CI には入れない (コンテナが 800 MB ある)
// - 正解の版も固定する。上げるときは IMAGE を替え、--update の差分を見る
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { AGAINST } from './against.mjs';
import { runPool } from './pool.mjs';
import { compare, knownOf, pageOf, parseArgs, totals } from './report.mjs';

const KNOWN = new URL('./known-kicad.json', import.meta.url);
const IMAGE = 'kicad/kicad:10.0.9@sha256:a76312572fee46b01e877c387935de542c5715d5c538ae7a6b3557663e92cc10';
const SHOWN = 30;

const USAGE = `使い方: npm run kicad:compare -- [ライブラリ …] [--html=<ファイル>] [--update] [--jobs=<数>]`;

function run(command, args) {
  const { status, error, stderr } = spawnSync(command, args, { encoding: 'utf8' });
  if (error !== undefined || status !== 0) throw new Error(`${command} ${args[0]} が動きません: ${(error?.message ?? stderr).trim()}`);
}

function options() {
  const parsed = parseArgs(process.argv.slice(2), availableParallelism());
  if (!parsed.turns || parsed.sample > 0) throw new Error('--no-turns と --sample は kicad:sweep だけの指定です');
  return parsed;
}

async function main() {
  const { only, html, update, jobs } = options();
  const started = performance.now();
  run('docker', ['pull', '--quiet', IMAGE]);
  const { path, libraries } = await loadArchive({ said: console.error });
  const unknown = only.filter((name) => !libraries.some(({ library }) => library === name));
  if (unknown.length > 0) throw new Error(`公式ライブラリに無い冊です: ${unknown.join(', ')}`);
  const batches = libraries.filter(({ library }) => only.length === 0 || only.includes(library))
    .map(({ library, symbols }) => ({ library, names: [...symbols.keys()], symbols: new Map(symbols) }))
    // 大きい冊から配る (終わりぎわに 1 人だけが大きい冊を抱えないように)。
    .sort((a, b) => b.names.length - a.names.length);

  const root = mkdtempSync(join(tmpdir(), 'kicad-symbols-'));
  let results;
  try {
    run('tar', ['-xzf', path, '-C', root, '--strip-components=1']);
    results = await runPool(new URL('./compare-worker.mjs', import.meta.url), batches, { workerData: { root, image: IMAGE, withPictures: html !== null }, jobs });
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
  const { worse, stale } = compare(results, known, { isPartial: only.length > 0, checks: AGAINST });
  for (const { ref, check, was, count, detail, at } of worse.slice(0, SHOWN)) console.error(`  増えた: ${check} ${ref} (${at.id}) ${was} → ${count} 件。${detail}`);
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
