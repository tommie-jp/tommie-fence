// 速さの計測の、サーバーと話さない所の試験。`node --test packages/fence-mcp/scripts/bench.test.mjs`
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { KINDS, PUBLIC_URL, SIZES, casesOf, fenceOf, looksCached, median, optionsOf, retitled, tableOf, waitFor } from './bench-lib.mjs';

const packages = fileURLToPath(new URL('../..', import.meta.url));

test('測る図は 9 種類 × 3 規模で、どれも今の例の中にある', () => {
  const cases = casesOf(packages, SIZES);
  assert.equal(KINDS.length, 9);
  assert.equal(cases.length, 27);
  for (const { source } of cases) assert.ok(source.trim().length > 0);
});

test('測る図は隣のファイルを読まない (source だけを渡すので、読む図は描けない)', () => {
  for (const { kind, name, source } of casesOf(packages, SIZES)) assert.doesNotMatch(source, /^\s*data:/m, `${kind} ${name}`);
});

test('フェンスを種類と番目で取り出し、無ければ断る', () => {
  const markdown = '```bread\na: 1\n```\n\n```perf\nb: 2\n```\n\n```bread\nc: 3\n```\n';
  assert.equal(fenceOf(markdown, 'breadboard', 2), 'c: 3\n');
  assert.throws(() => fenceOf(markdown, 'perfboard', 2), /1 枚で、2 番目がありません/);
});

test('題の長さを変え、題の無い図には足す', () => {
  assert.equal(retitled('# 注\ntitle: 図\nparts:\n', 3), '# 注\ntitle: xxx\nparts:\n');
  assert.equal(retitled('parts:\n', 2), 'title: xx\nparts:\n');
});

test('初めて描いた時間が 2 回目と変わらなければ、覚えた図と見る', () => {
  assert.equal(looksCached(500, 20), false);
  assert.equal(looksCached(21, 20), true);
});

test('中央値', () => {
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([1, 2, 3, 10]), 2.5);
  assert.throws(() => median([]));
});

test('1 分の回数に届くまでは待たず、届いたら古い呼び出しが 60 秒前になるまで待つ', () => {
  assert.equal(waitFor([0, 100], 200, 3), 0);
  assert.equal(waitFor([0, 100, 200], 1_000, 3), 59_000);
  assert.equal(waitFor([0, 100, 200], 70_000, 3), 0);
});

test('引数を読み、既定は手元版の 3 規模を 3 回', () => {
  assert.deepEqual(optionsOf([]), { url: undefined, sizes: SIZES, runs: 3, json: false, help: false });
  assert.equal(optionsOf(['--public']).url, PUBLIC_URL);
  assert.deepEqual(optionsOf(['--size', 'large, small']).sizes, ['small', 'large']);
});

test('読めない引数は断る', () => {
  for (const argv of [['--public', '--url', PUBLIC_URL], ['--url', 'ftp://a'], ['--size', 'huge'], ['--runs', '0'], ['--runs', '11'], ['--fast']]) {
    assert.throws(() => optionsOf(argv), Error, argv.join(' '));
  }
});

test('表は回路図だけ 2 行で、測れなかった図は失敗と書く', () => {
  const rows = KINDS.map((kind) => ({ kind, size: 'small', first: kind === 'logic' ? [] : [10, 30, 20], again: [1] }));
  const lines = tableOf(rows, ['small']).split('\n');
  assert.equal(lines.length, 2 + KINDS.length + 1);
  assert.equal(lines[2], '| circuit (初めて) | 20 (10–30) |');
  assert.equal(lines[3], '| circuit (2 回目) | 1 (1–1) |');
  assert.equal(lines.at(-1), '| logic | 失敗 |');
});
