// kicad-sweep の引数・既知の不合格との突き合わせ・一覧の頁 (どれも純関数)。
import { CHECKS, TURNED_CHECKS } from './checks.mjs';

export const USAGE = `使い方: npm run kicad:sweep -- [ライブラリか ライブラリ/記号 …] [指定]

  --no-turns       向きを回さず、ユニットごとに 1 枚だけ描く (速い)
  --update         今の結果で既知の不合格の表 (known.json) を書き直す (全数のときだけ)
  --html=<ファイル>  表に無い不合格の図を並べた頁を書く (名指ししたときは、表にある物も並べる)
  --sample=<個数>   見つからなかった記号から無作為に選んで、その頁に足す
  --seed=<数>      無作為の種 (既定 1。同じ種なら同じ記号)
  --jobs=<数>      並べて回す数 (既定は CPU の数 − 1、8 まで)`;

function whole(name, text, least) {
  const value = Number(text);
  if (text === '' || !Number.isInteger(value) || value < least) throw new Error(`--${name} には ${least} 以上の整数を書きます (${JSON.stringify(text)})`);
  return value;
}

/** `2/3` (3 組のうちの 2 組め) を読む。 */
function shardFrom(text) {
  const [, index, count] = (/^(\d+)\/(\d+)$/.exec(text) ?? []).map(Number);
  if (index === undefined || index < 1 || index > count) throw new Error(`--shard は 2/3 (3 組のうちの 2 組め) の形で書きます (${JSON.stringify(text)})`);
  return { index, count };
}

/** 値の付く指定。残りは付かない。 */
const WITH_VALUE = ['html', 'list', 'sample', 'seed', 'jobs', 'shard'];
const SWEEP_TAKES = ['no-turns', 'update', 'html', 'sample', 'seed', 'jobs'];

/** `takes` はその命令が受ける指定。 */
export function parseArgs(args, cpus = 8, takes = SWEEP_TAKES) {
  const flags = new Map();
  for (const arg of args.filter((one) => one.startsWith('-'))) {
    const [, name, , value] = /^--([a-z-]+)(=(.*))?$/.exec(arg) ?? [];
    const takesValue = WITH_VALUE.includes(name);
    if (!takes.includes(name)) throw new Error(`知らない引数です: ${arg}`);
    if (takesValue !== (value !== undefined && value !== '')) throw new Error(takesValue ? `--${name} には値が要ります (--${name}=…)` : `--${name} に値は付きません`);
    flags.set(name, value);
  }
  const options = {
    only: args.filter((one) => !one.startsWith('-')),
    turns: !flags.has('no-turns'),
    kicad: !flags.has('no-kicad'),
    update: flags.has('update'),
    html: flags.get('html') ?? null,
    list: flags.get('list') ?? null,
    sample: whole('sample', flags.get('sample') ?? '0', 0),
    seed: whole('seed', flags.get('seed') ?? '1', 0),
    jobs: whole('jobs', flags.get('jobs') ?? String(Math.min(8, Math.max(1, cpus - 1))), 1),
    shard: flags.has('shard') ? shardFrom(flags.get('shard')) : null,
  };
  if (options.update && (options.only.length > 0 || !options.turns || !options.kicad)) throw new Error('--update は全数・全部の向き (と KiCad) で回すときだけ使えます (一部の結果で表を消さないため)');
  if (options.shard !== null && (options.update || options.only.length > 0)) throw new Error('--shard は全数を分けて回すときだけ使えます (--update や名指しとは一緒に使えません)');
  if (options.sample > 0 && options.html === null) throw new Error('--sample は --html と一緒に使います');
  return options;
}

/**
 * 既知の不合格 (`検査 → 参照 → 数`) と比べる。
 *
 * - `worse`: 表に無いか、表より増えた物。**これがあれば落とす**
 * - `stale`: 表より減った物。直ったので、表を書き直させる (残すと、次に壊れても気付かない)
 * - `isPartial`: 一部の記号だけを回した。回していない記号のことは言わない
 * - `elsewhere`: 組に分けたときに、ほかの組が回す記号。表にあって**どの組にも無い**記号 (書庫から消えた物) は `stale` に入れる
 */
export function compare(results, known, { isPartial = false, turns = true, checks = CHECKS, elsewhere = new Set() } = {}) {
  const [worse, stale] = [[], []];
  const seen = new Set();
  for (const { ref, findings } of results) {
    seen.add(ref);
    const counts = new Map(findings.map((finding) => [finding.check, finding]));
    for (const check of Object.keys(checks)) {
      const was = known[check]?.[ref] ?? 0;
      const finding = counts.get(check);
      const count = finding?.count ?? 0;
      if (count > was) worse.push({ ...finding, ref, was });
      else if (count < was) stale.push({ ref, check, was, count });
    }
  }
  if (!isPartial) {
    for (const [check, refs] of Object.entries(known)) {
      for (const [ref, was] of Object.entries(refs)) if (!seen.has(ref) && !elsewhere.has(ref)) stale.push({ ref, check, was, count: 0 });
    }
  }
  // 向きを回さないと数が減るだけなので、向きに依る検査は「直った」と言わない。
  return { worse, stale: turns ? stale : stale.filter(({ check }) => !TURNED_CHECKS.includes(check)) };
}

/** 検査ごとの数。何も無い検査も 0 で並べる。 */
export const totals = (results, checks = CHECKS) => Object.keys(checks).map((check) => {
  const hits = results.flatMap(({ ref, findings }) => findings.filter((one) => one.check === check).map((one) => ({ ref, ...one })));
  const [first] = hits;
  return { check, symbols: hits.length, count: hits.reduce((sum, one) => sum + one.count, 0), example: first === undefined ? '' : `${first.ref}: ${first.detail}` };
});

/** 書き直す表。名前の順に並べて、差分を読めるようにする。**記号の字は入れない** (参照の名前と数だけ)。 */
export function knownOf(results, checks = CHECKS) {
  const entries = Object.keys(checks).map((check) => [check, Object.fromEntries(results
    .flatMap(({ ref, findings }) => findings.filter((one) => one.check === check).map((one) => [ref, one.count]))
    .sort(([a], [b]) => (a < b ? -1 : 1)))]);
  return Object.fromEntries(entries.filter(([, refs]) => Object.keys(refs).length > 0));
}

/** 種つきの無作為 (mulberry32)。同じ種なら同じ並び。 */
function* randoms(seed) {
  let state = seed >>> 0;
  for (;;) {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    yield ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }
}

export function pick(items, count, seed) {
  const random = randoms(seed);
  return items.map((item) => [random.next().value, item]).sort(([a], [b]) => a - b).slice(0, count).map(([, item]) => item);
}

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** 図を並べた頁。`groups` は見出しと図 (`{ title, note, svg }`)。 */
export const pageOf = (groups) => `<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>KiCad の記号の試験</title>
<style>
body { font-family: sans-serif; margin: 1rem; background: #fff; color: #111; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); gap: .75rem; }
figure { margin: 0; padding: .5rem; border: 1px solid #ccc; }
figure svg { display: block; max-width: 100%; max-height: 24rem; margin: auto; }
figcaption { font-size: .8rem; overflow-wrap: anywhere; }
</style>
${groups.map(({ heading, pictures }) => `<h2>${escape(heading)} (${pictures.length})</h2>
<div class="grid">
${pictures.map(({ title, note, svg }) => `<figure><figcaption><b>${escape(title)}</b><br>${escape(note)}</figcaption>${svg ?? '<p>(図なし)</p>'}</figure>`).join('\n')}
</div>`).join('\n')}
</html>
`;
