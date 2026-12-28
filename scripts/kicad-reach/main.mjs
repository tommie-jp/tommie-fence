#!/usr/bin/env node
// KiCad の公式の記号 (約 23,000 個) を、**名前だけで** MCP の道具に頼み、描けるかを確かめる。
//
//   npm run kicad:reach                          公開版と同じ置き場と口で、全数
//   npm run kicad:reach -- Device Timer/NE555P   名指しした物だけ
//   npm run kicad:reach -- --host=local          索引のある手元版の口で (1 個に 0.5 秒ほどかかるので、無作為の 200 個)
//   npm run kicad:reach -- --host=bare           索引の無い手元版の口で、全数 (断り方を見る)
//   npm run kicad:reach -- --names=classics      名前の表の物だけ (classics・github・textbook・all)
//   npm run kicad:reach -- --url=http://127.0.0.1:8787/mcp    動いている公開版に HTTP で (kicad:image が使う)。--per-minute で回数を絞る
//   npm run kicad:reach -- --sample=1000         無作為の 1,000 個 (--seed で種。0 で全数)
//   npm run kicad:reach -- --list=out.tsv        見つけた物を全部、1 行ずつ書き出す
//
// ほかの kicad:* の試験は記号の字を渡して描く。それでは「その宿主が記号を引けるか」が見えない (公開版が内蔵の 153 個しか
// 引けなかった穴を、どの試験も見つけなかった)。ここでは `U1: kicad 5,5 ライブラリ/記号` の 1 行だけを `fence_check` に渡す。
//
// - 合否は、**断った記号が kicad:sweep のわざと断る記号 (known.json の `refused`) と同じ**こと。表はここでは書き直さない
// - 図になった記号は、ピンの番号を書庫の記号と比べる (別の記号を引いて黙って描いていないか)
// - 置き場と索引は使い捨ての場所に作る (利用者の索引に触らない)
// - 全数を回したときと `--names` のときは、名前の表 (names/) ごとに、使った回数で重みを付けた割合も出す。定番 (classics) は
//   1 個でも描けなければ不合格。今の書庫に無い古い名前も頼み、断って探し直すように言うかを見る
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
import { CLASSICS } from './names/classics.mjs';
import { lineOfShare, shareOf } from './names/tables.mjs';
import { HOSTS, verdictOf } from './reach.mjs';

const USAGE = '使い方: npm run kicad:reach -- [ライブラリか ライブラリ/記号 …] [--host=public|local|bare | --url=<MCP のアドレス> [--per-minute=<回数>]] [--names=classics|github|textbook|all] [--sample=<個数>] [--seed=<数>] [--list=<ファイル>] [--jobs=<数>]';
const KNOWN = new URL('../kicad-sweep/known.json', import.meta.url);
const counted = (name) => JSON.parse(readFileSync(new URL(`./names/${name}.json`, import.meta.url), 'utf8'));
/** 名前の表。`names` は 参照 → 使っていた枚数。 */
const TABLES = {
  classics: { title: '定番 (手で選んだ表)', names: Object.fromEntries(CLASSICS.map(({ ref }) => [ref, 1])), absent: {} },
  github: { title: 'GitHub の回路図', ...counted('github') },
  textbook: { title: '教科書の回路図', ...counted('textbook') },
};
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
    options: { host: { type: 'string', default: 'public' }, sample: { type: 'string' }, seed: { type: 'string', default: '1' }, list: { type: 'string' }, jobs: { type: 'string' },
      names: { type: 'string' }, url: { type: 'string' }, 'per-minute': { type: 'string' } },
  });
  const host = HOSTS[values.host];
  if (host === undefined) throw new Error(`--host に書けるのは ${Object.keys(HOSTS).join('・')} です (${JSON.stringify(values.host)})`);
  if (positionals.length > 0 && (values.sample !== undefined || values.names !== undefined)) throw new Error('名指しと --sample・--names は一緒に書けません');
  if (values.names !== undefined && values.names !== 'all' && !Object.hasOwn(TABLES, values.names)) throw new Error(`--names に書けるのは ${Object.keys(TABLES).join('・')}・all です (${JSON.stringify(values.names)})`);
  if (values.url !== undefined && (values.host !== 'public' || !/^https?:\/\//.test(values.url))) throw new Error('--url には http:// か https:// で始まる公開版のアドレスを書きます (--host とは一緒に書けません)');
  if (values['per-minute'] !== undefined && values.url === undefined) throw new Error('--per-minute は --url と一緒に書きます');
  const jobs = whole('jobs', values.jobs ?? String(Math.min(host.jobs, Math.max(1, cpus - 1))), 1);
  return {
    only: positionals,
    hostName: values.host,
    host,
    sample: whole('sample', values.sample ?? String(positionals.length > 0 || values.names !== undefined ? 0 : host.sample), 0),
    seed: whole('seed', values.seed, 0),
    list: values.list ?? null,
    jobs,
    tables: values.names === undefined ? null : values.names === 'all' ? Object.keys(TABLES) : [values.names],
    url: values.url ?? null,
    // 働き手ごとに、1 回の前に置く時間 (ms)。
    pause: values['per-minute'] === undefined ? 0 : Math.ceil((60_000 * jobs) / whole('per-minute', values['per-minute'], 1)),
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
  const { only, hostName, host, sample, seed, list, jobs, tables, url, pause } = optionsOf(process.argv.slice(2), availableParallelism());
  const title = url === null ? host.title : `動いているサーバー (${new URL(url).host})`;
  const started = performance.now();
  // 書庫は、控えの場所を差し替える前に読む。
  const archive = await loadArchive({ said: console.error });
  const every = archive.libraries.flatMap(({ library, symbols }) => [...symbols.keys()].map((name) => `${library}/${name}`)).sort();
  const drawnAtRandom = sample > 0 && sample < every.length ? pick(every, sample, seed) : [];
  const named = (tables ?? []).flatMap((name) => Object.keys(TABLES[name].names));
  const picked = only.length > 0 ? only : [...new Set([...named, ...drawnAtRandom])];
  // 表で見るのは、全数か --names のとき。索引の無い宿主は、内蔵しか描けないのが正しいので見ない。
  const shown = hostName === 'bare' || (picked.length > 0 && tables === null) ? [] : tables ?? Object.keys(TABLES);
  // 記号の字は要らない (書庫に無い名前なので、答え合わせも無い)。
  const absent = [...new Set(shown.flatMap((name) => Object.keys(TABLES[name].absent)))].map((ref) => ref.split('/')).map(([library, name]) => ({ library, names: [name], symbols: new Map(), isAbsent: true }));
  const dir = mkdtempSync(join(tmpdir(), 'kicad-reach-'));
  try {
    if (url === null) await placeFor(hostName, dir, archive);
    const all = await runPool(new URL('./worker.mjs', import.meta.url), [...batchesOf(archive.libraries, picked), ...absent], { workerData: { host: hostName, dir, guide: host.guide, url, pause }, jobs });
    const isKnown = new Set(every);
    const [results, gone] = [all.filter(({ ref }) => isKnown.has(ref)), all.filter(({ ref }) => !isKnown.has(ref))];
    const sum = (key) => results.reduce((total, one) => total + one[key], 0);
    const part = only.length > 0 ? '名指しした' : [tables === null ? '' : '名前の表の', drawnAtRandom.length > 0 ? `無作為に選んだ (種 ${seed}) ` : ''].filter(Boolean).join('物と、');
    console.log(`${title}: ${part}記号 ${results.length} 個を名前だけで ${sum('asked')} 回頼み、${sum('drawn')} 個が図になりました (${((performance.now() - started) / 1000).toFixed(1)} 秒)\n`);
    for (const { check, symbols, example } of totals(all, host.shown)) {
      console.log(`${String(symbols).padStart(6)} 個  ${check.padEnd(9)}${host.shown[check]}${example === '' ? '' : `\n${' '.repeat(19)}例: ${JSON.stringify(example)}`}`);
    }
    if (list !== null) {
      const rows = all.flatMap(({ ref, findings }) => findings.map(({ check, detail }) => [check, ref, detail].join('\t')));
      writeFileSync(list, `${['検査\t記号\t中身', ...rows.sort()].join('\n')}\n`);
      console.log(`\n見つけた物の一覧: ${list}`);
    }
    const drawn = new Set(results.filter((one) => one.drawn === 1).map(({ ref }) => ref));
    const shares = shown.map((name) => ({ name, share: shareOf(TABLES[name].names, drawn) }));
    if (shares.length > 0) {
      console.log('\nよく使う部品ほど重く見た割合 (names/ の表):');
      for (const { name, share } of shares) console.log(lineOfShare(TABLES[name].title, share));
      if (gone.length > 0) console.log(`  今の書庫に無い名前 (古い名前など) ${gone.length} 個: 断って、探し直すように言ったのは ${gone.filter(({ findings }) => findings.length === 0).length} 個`);
    }
    const { ok, lines } = verdictOf(all, JSON.parse(readFileSync(KNOWN, 'utf8')), { host: { ...host, title }, isPartial: picked.length > 0, shown: SHOWN });
    const missing = shares.find(({ name }) => name === 'classics')?.share.missed ?? [];
    console.log('');
    for (const line of lines) (ok ? console.log : console.error)(line);
    if (missing.length > 0) console.error(`**不合格**: 定番の部品を描けません: ${missing.map(({ ref }) => ref).join('・')}`);
    if (!ok || missing.length > 0) process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, USAGE);
