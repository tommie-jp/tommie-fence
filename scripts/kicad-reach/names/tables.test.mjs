// 名前の表の数え方と読み方の試験。回路図の字は手で書いた物。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { CLASSICS } from './classics.mjs';
import { countNames, lineOfShare, shareOf } from './tables.mjs';

const OFFICIAL = new Map([['Device', new Set(['R', 'C'])], ['Timer', new Set(['NE555P'])]]);
const sheet = (...ids) => ids.map((id) => `(symbol (lib_id "${id}") (at 0 0 0))`).join('\n');

describe('名前を数える', () => {
  test('1 枚に何個置いても 1。枚数の多い順に並べる', () => {
    assert.deepEqual(Object.entries(countNames([sheet('Device:R', 'Device:R', 'Timer:NE555P'), sheet('Device:R')], OFFICIAL).names), [['Device/R', 2], ['Timer/NE555P', 1]]);
  });

  test('公式のライブラリに無い名前は absent、作者のライブラリは数えない', () => {
    assert.deepEqual(countNames([sheet('Device:CP', 'mine:R', 'R')], OFFICIAL), { names: {}, absent: { 'Device/CP': 1 } });
  });

  test('フェンスに書けない名前は数えない', () => {
    assert.deepEqual(countNames([sheet('Device:A{slash}B')], OFFICIAL, (name) => /^[\w.+-]+$/.test(name)), { names: {}, absent: {} });
  });
});

describe('割合', () => {
  test('使った枚数で重みを付けた割合と、種類の割合を別に出す', () => {
    const share = shareOf({ 'Device/R': 9, 'Device/X': 1 }, new Set(['Device/R']));

    assert.deepEqual(share, { kinds: { got: 1, all: 2 }, uses: { got: 9, all: 10 }, missed: [{ ref: 'Device/X', count: 1 }] });
    assert.equal(lineOfShare('表', share), '  表: 使った回数で 90.0% (9/10)・種類で 50.0% (1/2)。描けない: Device/X (1)');
  });
});

describe('置いてある表', () => {
  test('定番の表は、言葉も参照も重ならない', () => {
    assert.ok(CLASSICS.some(({ ref }) => ref === 'Device/Q_NUJT_BEB'));
    for (const key of ['ask', 'ref']) assert.equal(new Set(CLASSICS.map((one) => one[key])).size, CLASSICS.length, key);
    for (const { ref, like } of CLASSICS) if (like !== undefined) assert.match(ref, like);
  });

  test('数えた表は、出どころ・枚数・名前と数だけを持つ (回路図の出どころの一覧は載せない)', () => {
    for (const name of ['github', 'textbook']) {
      const table = JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'));
      assert.deepEqual(Object.keys(table), ['from', 'sheets', 'names', 'absent']);
      for (const [ref, count] of Object.entries({ ...table.names, ...table.absent })) assert.ok(/^[^/]+\/[^/]+$/.test(ref) && count >= 1 && count <= table.sheets, ref);
    }
  });
});
