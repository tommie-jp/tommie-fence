// 負荷の試験 (load.mjs) の、サーバーと話さない所の試験。`node --test packages/fence-mcp/scripts/load.test.mjs`
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { casesOf, SIZES } from './bench-lib.mjs';
import { errorKindOf, optionsOf, percentile, sessionOf, stepTableOf, summaryOf, thinkMs, titleOf, verdictOf } from './load-lib.mjs';

const packages = fileURLToPath(new URL('../..', import.meta.url));
const URL_ = 'http://127.0.0.1:8788/mcp';

/** 決まった数を順に返す乱数 (0 以上 1 未満)。 */
const sequence = (...values) => {
  let index = 0;
  return () => values[index++ % values.length];
};

test('引数を読み、既定は 1〜32 人を 3 分ずつ、考える時間 2〜10 秒', () => {
  const options = optionsOf(['--url', URL_], {});
  assert.deepEqual(options.users, [1, 2, 4, 8, 16, 32]);
  assert.equal(options.durationMs, 180_000);
  assert.deepEqual(options.thinkMs, { min: 2_000, max: 10_000 });
  assert.deepEqual(options.limits, { p95Ms: 3_000, errorRate: 0.01 });
  assert.equal(options.keepGoing, false);
  assert.deepEqual(options.headers, {});
});

test('人数・時間・考える時間・限界を書き替えられ、キーは環境変数から読む', () => {
  const options = optionsOf(['--url', URL_, '--users', '3, 1', '--duration', '30', '--think', '0', '--p95', '5000', '--error-rate', '5', '--keep-going'], { FENCE_MCP_KEY: 'k' });
  assert.deepEqual(options.users, [1, 3]);
  assert.equal(options.durationMs, 30_000);
  assert.deepEqual(options.thinkMs, { min: 0, max: 0 });
  assert.deepEqual(options.limits, { p95Ms: 5_000, errorRate: 0.05 });
  assert.equal(options.keepGoing, true);
  assert.deepEqual(options.headers, { Authorization: 'Bearer k' });
});

test('読めない引数は断り、公開版の本番は --production が無ければ断る', () => {
  const bad = [[], ['--url', 'ftp://a'], ['--url', URL_, '--users', '0'], ['--url', URL_, '--users', '257'], ['--url', URL_, '--duration', '0'],
    ['--url', URL_, '--think', '5-2'], ['--url', URL_, '--think', 'a'], ['--url', URL_, '--error-rate', '101'], ['--url', URL_, '--fast'],
    ['--url', 'https://fence-mcp.tommie.jp/mcp']];
  for (const argv of bad) assert.throws(() => optionsOf(argv, {}), Error, argv.join(' '));
  assert.equal(optionsOf(['--url', 'https://fence-mcp.tommie.jp/mcp', '--production'], {}).url, 'https://fence-mcp.tommie.jp/mcp');
});

test('百分位は小さいほうから数えた順位の値 (nearest-rank)', () => {
  const values = Array.from({ length: 100 }, (_, index) => index + 1);
  assert.equal(percentile(values, 50), 50);
  assert.equal(percentile(values, 95), 95);
  assert.equal(percentile([7], 95), 7);
  assert.equal(percentile([], 95), null);
});

test('考える時間は範囲の中で、0 なら待たない', () => {
  assert.equal(thinkMs(() => 0, { min: 2_000, max: 10_000 }), 2_000);
  assert.equal(thinkMs(() => 0.5, { min: 2_000, max: 10_000 }), 6_000);
  assert.equal(thinkMs(() => 0.99, { min: 0, max: 0 }), 0);
});

test('1 組の呼び出しは 手引き → 例 → 確かめ → 描く の順で、図は 1 枚', () => {
  const cases = casesOf(packages, SIZES);
  const calls = sessionOf(sequence(0, 0.9, 0.9, 0.9, 0.9), cases);
  const names = calls.map(({ name }) => name);
  assert.equal(names[0], 'fence_guide');
  assert.ok(names.indexOf('fence_examples') < names.indexOf('fence_check'));
  assert.equal(names.at(-1), 'fence_render');
  assert.ok(names.filter((name) => name === 'fence_check').length >= 2);
  const kinds = new Set(calls.map(({ arguments: args }) => args.kind));
  assert.equal(kinds.size, 1);
});

test('回路図は毎回ちがう題にして、サーバーが覚えた図を返さないようにする', () => {
  const cases = casesOf(packages, SIZES).filter(({ kind }) => kind === 'circuit');
  const first = sessionOf(sequence(0, 0, 0, 0, 0.1), cases).at(-1).arguments.source;
  const second = sessionOf(sequence(0, 0, 0, 0, 0.7), cases).at(-1).arguments.source;
  assert.notEqual(first, second);
});

test('回路図の題は 10〜60 字 (60 字を越えると図が断られる) で、値ごとに中身が違う', () => {
  for (const value of [0, 0.001, 0.5, 0.999999]) {
    const title = titleOf(value);
    assert.ok(title.length >= 10 && title.length <= 60, `${value}: ${title.length} 字`);
  }
  assert.equal(titleOf(0.999999).length, 60);
  assert.notEqual(titleOf(0.3), titleOf(0.30001));
});

test('失敗を種類に分ける', () => {
  assert.equal(errorKindOf(Object.assign(new Error('x'), { code: 429 })), '429');
  assert.equal(errorKindOf(new Error('Error POSTing to endpoint (HTTP 503): busy')), '503');
  assert.equal(errorKindOf(new Error('Error POSTing to endpoint (HTTP 502)')), '5xx');
  assert.equal(errorKindOf(Object.assign(new Error('Request timed out'), { code: -32001 })), 'timeout');
  assert.equal(errorKindOf(new Error('回路図は混んでいます')), 'busy');
  assert.equal(errorKindOf(new Error('fetch failed')), 'other');
});

test('まとめは道具ごとの p50・p95・最大と、失敗の割合と、1 秒あたりの数', () => {
  const records = [
    ...Array.from({ length: 19 }, (_, index) => ({ name: 'fence_check', ms: index + 1, error: null })),
    { name: 'fence_render', ms: 500, error: null },
    { name: 'fence_render', ms: 60_000, error: 'timeout', message: 'Request timed out' },
    { name: 'fence_render', ms: 60_000, error: 'timeout', message: '2 件目' },
  ];
  const summary = summaryOf(records, 10_000);
  assert.equal(summary.calls, 22);
  assert.equal(summary.tools.fence_check.p95, 19);
  assert.equal(summary.tools.fence_render.count, 3);
  assert.deepEqual(summary.errors, { timeout: 2 });
  assert.deepEqual(summary.samples, { timeout: 'Request timed out' }, '種類ごとに最初の文面だけ');
  assert.ok(Math.abs(summary.errorRate - 2 / 22) < 1e-9);
  assert.equal(summary.perSecond, 2.2);
  assert.equal(summary.p95, 19, '失敗した呼び出しは待ち時間に数えない (数えると 500)');
});

test('p95 か失敗の割合が限界を越えたら、越えた理由を言う', () => {
  const limits = { p95Ms: 3_000, errorRate: 0.01 };
  assert.deepEqual(verdictOf({ calls: 100, p95: 2_000, errorRate: 0 }, limits), { ok: true, reasons: [] });
  assert.equal(verdictOf({ calls: 100, p95: 3_500, errorRate: 0 }, limits).reasons.length, 1);
  assert.equal(verdictOf({ calls: 100, p95: 3_500, errorRate: 0.02 }, limits).reasons.length, 2);
  assert.equal(verdictOf({ calls: 0, p95: null, errorRate: 0 }, limits).ok, false, '1 回も呼べなければ失敗');
});

test('段ごとの表は人数ごとに 1 行', () => {
  const summary = { calls: 10, perSecond: 0.5, p95: 800, errorRate: 0, errors: {}, samples: {}, tools: { fence_render: { count: 2, p50: 300, p95: 800, max: 900 } } };
  const lines = stepTableOf([{ users: 1, summary, verdict: { ok: true, reasons: [] } }, { users: 2, summary: { ...summary, errorRate: 0.5, errors: { 429: 5 } }, verdict: { ok: false, reasons: ['失敗 50.0%'] } }]).split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[2], /^\| 1 \| 10 \| 0\.5 \| 800 \| 300 \| 800 \| 0\.0% \| — \| 可 \|$/);
  assert.match(lines[3], /429: 5/);
  assert.match(lines[3], /否 \(失敗 50\.0%\)/);
});
