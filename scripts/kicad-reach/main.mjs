#!/usr/bin/env node
// KiCad の公式の記号 (約 23,000 個) を、**名前だけで** MCP の道具に頼み、描けるかを確かめる。
//
//   npm run kicad:reach                          公開版と同じ置き場と口で、全数
//   npm run kicad:reach -- Device Timer/NE555P   名指しした物だけ
//   npm run kicad:reach -- --host=local          索引のある手元版の口で (1 個に 0.5 秒ほどかかるので、無作為の 200 個)
//   npm run kicad:reach -- --host=bare           索引の無い手元版の口で、全数 (断り方を見る)
//   npm run kicad:reach -- --sample=1000         無作為の 1,000 個 (--seed で種。0 で全数)
//   npm run kicad:reach -- --list=out.tsv        見つけた物を全部、1 行ずつ書き出す
//
// ほかの kicad:* の試験は記号の字を渡して描く。それでは「その宿主が記号を引けるか」が見えない (公開版が内蔵の 153 個しか
// 引けなかった穴を、どの試験も見つけなかった)。ここでは `U1: kicad 5,5 ライブラリ/記号` の 1 行だけを `fence_check` に渡す。
//
// - 合否は、**断った記号が kicad:sweep のわざと断る記号 (known.json の `refused`) と同じ**こと。表はここでは書き直さない
// - 図になった記号は、ピンの番号を書庫の記号と比べる (別の記号を引いて黙って描いていないか)
// - 置き場と索引は使い捨ての場所に作る (利用者の索引に触らない)
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildKicadLibrary } from '../../packages/fence-mcp/src/host/kicadLibrary.ts';
import { KICAD_PIN, buildIndex, indexPath, loadArchive } from '../../packages/part-index/src/node.ts';
import { batchesOf } from '../kicad-sweep/batches.mjs';
import { runPool } from '../kicad-sweep/pool.mjs';
import { pick, totals } from '../kicad-sweep/report.mjs';
import { runMain } from '../kicad-sweep/settle.mjs';
import { HOSTS, verdictOf } from './reach.mjs';

const USAGE = '使い方: npm run kicad:reach -- [ライブラリか ライブラリ/記号 …] [--host=public|local|bare] [--sample=<個数>] [--seed=<数>] [--list=<ファイル>] [--jobs=<数>]';
const KNOWN = new URL('../kicad-sweep/known.json', import.meta.url);
/** 端末に並べる件数。 */
const SHOWN = 30;

function whole(name, text, least) {
  const value = Number(text);
  if (text === '' || !Number.isInteger(value) || value < least) throw new Error(`--${name} には ${least} 以上の整数を書きます (${JSON.stringify(text)})`);
  return value;
}

function optionsOf(args, cpus) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: { host: { type: 'string', default: 'public' }, sample: { type: 'string' }, seed: { type: 'string', default: '1' }, list: { type: 'string' }, jobs: { type: 'string' } },
  });
  const host = HOSTS[values.host];
  if (host === undefined) throw new Error(`--host に書けるのは ${Object.keys(HOSTS).join('・')} です (${JSON.stringify(values.host)})`);
  if (positionals.length > 0 && values.sample !== undefined) throw new Error('名指しと --sample は一緒に書けません');
  return {
    only: positionals,
    hostName: values.host,
    host,
    sample: whole('sample', values.sample ?? String(positionals.length > 0 ? 0 : host.sample), 0),
    seed: whole('seed', values.seed, 0),
    list: values.list ?? null,
    jobs: whole('jobs', values.jobs ?? String(Math.min(host.jobs, Math.max(1, cpus - 1))), 1),
  };
}

/** 宿主が記号を引く場所を作る。公開版は 1 記号 1 ファイルに開いた置き場、手元版は圧縮ファイルの索引、`bare` は空。 */
async function placeFor(hostName, dir, archive) {
  if (hostName === 'public') await buildKicadLibrary(dir, { said: console.error });
  if (hostName === 'local') {
    buildIndex(indexPath(dir), { kind: 'archive', path: archive.path, sha256: createHash('sha256').update(archive.bytes).digest('hex'), commit: KICAD_PIN.commit }, archive.libraries);
  }
  // 手元版の口 (`localKicad`) が、ここの索引 (か、索引が無いこと) を見るようにする。働き手はこの環境変数を引き継ぐ。
  if (hostName !== 'public') process.env.TOMMIE_FENCE_CACHE = dir;
}

await runMain(async () => {
  const { only, hostName, host, sample, seed, list, jobs } = optionsOf(process.argv.slice(2), availableParallelism());
  const started = performance.now();
  // 書庫は、控えの場所を差し替える前に読む。
  const archive = await loadArchive({ said: console.error });
  const every = archive.libraries.flatMap(({ library, symbols }) => [...symbols.keys()].map((name) => `${library}/${name}`)).sort();
  const picked = only.length > 0 ? only : sample > 0 && sample < every.length ? pick(every, sample, seed) : [];
  const dir = mkdtempSync(join(tmpdir(), 'kicad-reach-'));
  try {
    await placeFor(hostName, dir, archive);
    const results = await runPool(new URL('./worker.mjs', import.meta.url), batchesOf(archive.libraries, picked), { workerData: { host: hostName, dir, guide: host.guide }, jobs });
    const sum = (key) => results.reduce((total, one) => total + one[key], 0);
    const part = only.length > 0 ? '名指しした' : picked.length > 0 ? `無作為に選んだ (種 ${seed}) ` : '';
    console.log(`${host.title}: ${part}記号 ${results.length} 個を名前だけで ${sum('asked')} 回頼み、${sum('drawn')} 個が図になりました (${((performance.now() - started) / 1000).toFixed(1)} 秒)\n`);
    for (const { check, symbols, example } of totals(results, host.shown)) {
      console.log(`${String(symbols).padStart(6)} 個  ${check.padEnd(9)}${host.shown[check]}${example === '' ? '' : `\n${' '.repeat(19)}例: ${JSON.stringify(example)}`}`);
    }
    if (list !== null) {
      const rows = results.flatMap(({ ref, findings }) => findings.map(({ check, detail }) => [check, ref, detail].join('\t')));
      writeFileSync(list, `${['検査\t記号\t中身', ...rows.sort()].join('\n')}\n`);
      console.log(`\n見つけた物の一覧: ${list}`);
    }
    const { ok, lines } = verdictOf(results, JSON.parse(readFileSync(KNOWN, 'utf8')), { host, isPartial: picked.length > 0, shown: SHOWN });
    console.log('');
    for (const line of lines) (ok ? console.log : console.error)(line);
    if (!ok) process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, USAGE);
