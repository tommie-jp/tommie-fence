// 部品カードのピンの名前が全部の姿で図に出るか、と、漏れの見つけ方そのもの。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineOf, sweep } from './main.mjs';
import { casesOf, expectedNames, judge } from './sweep.mjs';

const card = (over) => ({ kind: 'discrete', type: 'transistor', package: 'transistor', case: 'SOT-23', models: ['2N7002'], pins: ['G', 'S', 'D'], ...over });
const only = (cards, fence, look) => casesOf(cards).filter((one) => one.fence === fence && one.look === look);

test('わけの無い漏れも、当たる組の無いわけも無い', () => {
  const { judged, leaks, stale } = sweep();
  assert.deepEqual(leaks.map(lineOf), []);
  assert.deepEqual(stale.map(({ id }) => id), []);
  assert.ok(judged.length > 2000, `${judged.length} 組しか見ていない`);
  for (const fence of ['breadboard', 'perfboard', 'copper', 'circuit']) assert.ok(judged.some((one) => one.fence === fence && one.status === 'ok'), fence);
});

test('カードに名前があるのに番号で呼べば number', () => {
  const [one] = only([card({ models: ['2SC1815'], pins: ['E', 'C', 'B'] })], 'perfboard', 'sot23');
  assert.equal(judge(one).status, 'number');
});

test('並びが違えば other。わけの表に無ければ漏れになる', () => {
  const cases = only([card({ pins: ['D', 'S', 'G'] })], 'perfboard', 'sot23');
  assert.equal(judge(cases[0]).status, 'other');
  assert.equal(sweep(cases).leaks.length, 1);
});

test('当たる組の無いわけは stale', () => {
  const cases = only([card({})], 'perfboard', 'sot23');
  const { leaks, stale } = sweep(cases, [{ id: 'gone', why: '', covers: () => false }]);
  assert.deepEqual([leaks.length, stale.length], [0, 1]);
});

test('2 本に刷られた名前は番号で呼ぶはず', () => {
  assert.deepEqual(expectedNames(['GND', 'NC', 'NC', 'VIN']), ['GND', '2', '3', 'VIN']);
});
