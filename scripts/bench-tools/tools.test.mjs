// 道具ごとの採点の試験: 点の付け方と、今の道具が目標 (90 点) を割っていないか。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreCompare } from './compare.mjs';
import { measureExamples, QUERIES, scoreExamples } from './examples.mjs';
import { measureGuide, scoreGuide } from './guide.mjs';
import { missedLines, shareOf } from './marks.mjs';
import { figuresOf, isSameCircuit, pairsOf, partsOf } from './pairs.mjs';
import { measureParts, scoreParts, SPELLINGS } from './parts.mjs';
import { toolOf } from './tool.mjs';

const GOAL = 90;

const CIRCUIT = ['```circuit', 'parts:', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red', '```', ''].join('\n');
const BREAD = ['```breadboard', 'parts:', '  R1: resistor a5 a10 330', '  D1:', '    type: led', '```', ''].join('\n');

test('同じ部品を置いた回路図と基板図を組にする (長い綴りのフェンスも、番号に数える)', () => {
  const markdown = `${CIRCUIT}\n${BREAD}`;
  assert.deepEqual(figuresOf(markdown).map(({ index, name }) => [index, name]), [[1, 'circuit'], [2, 'bread']]);
  assert.equal(pairsOf(markdown).length, 1);
  assert.deepEqual(partsOf(BREAD.replace(/```\w*\n/g, '')).map(({ id, type }) => [id, type]), [['R1', 'resistor'], ['D1', 'led']]);
});

test('部品の名前の重ならない図は、組にしない', () => {
  assert.equal(isSameCircuit('parts:\n  R1: resistor 1,1 3,1 1k\n  R2: resistor 1,1 3,1 1k', 'parts:\n  C1: capacitor a1 a3 1u\n  C2: capacitor a1 a3 1u'), false);
});

test('突き合わせの点: 見逃しと言い過ぎで下がり、件数の少ない壊し方は入れない', () => {
  const caught = (isCaught) => ({ how: 'cut', isCaught, isPlaced: true });
  const pair = (isQuiet, results) => ({ isQuiet, isSure: isQuiet, results });
  assert.equal(scoreCompare([pair(true, Array(20).fill(caught(true)))]).total, 100);
  assert.equal(scoreCompare([pair(true, [...Array(10).fill(caught(true)), ...Array(10).fill(caught(false))])]).marks.found, 25);
  assert.equal(scoreCompare([pair(true, []), pair(false, [])]).marks.quiet, 15);
});

test('割合は、1 件も無ければ 0', () => {
  assert.equal(shareOf([]), 0);
  assert.equal(shareOf([{ isRight: true }, { isRight: false }]), 0.5);
  assert.deepEqual(missedLines('開かない', [{ query: 'a', isRight: false, said: 'b' }, { query: 'c', isRight: true }], 5), ['  × 開かない 「a」: b']);
});

test('型番の書き方は、当てはまらない型番には作らない', () => {
  assert.equal(SPELLINGS['メーカーの頭']('74HC00', { table: 'chip' }), 'SN74HC00N');
  assert.equal(SPELLINGS['メーカーの頭']('NE555', { table: 'chip' }), null);
  assert.equal(SPELLINGS['胴の印字']('2SC1815', { table: 'discrete' }), 'C1815');
});

test('問いは、見て直す組と点だけを見る組の両方にある', () => {
  assert.ok(QUERIES.some(({ seen }) => seen) && QUERIES.some(({ seen }) => !seen));
});

for (const [name, measure, score] of [['parts', measureParts, scoreParts], ['examples', measureExamples, scoreExamples], ['guide', measureGuide, scoreGuide]]) {
  test(`fence_${name} は ${GOAL} 点以上`, async () => {
    const { total } = score(await measure(toolOf(name)));
    assert.ok(total >= GOAL, `${total.toFixed(1)} 点 (理由は npm run bench -- tools --only=${name} --show=20)`);
  });
}
