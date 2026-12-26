// kicad:find の採点の試験。ライブラリは使わず、道具の答えを手で作る。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASKS } from './asks.mjs';
import { circuitOf, measureFind, scoreFind } from './measure.mjs';

const hit = (ref, units = 1) => ({ ref, units });
const answer = ({ hits = [], kinds = [], parts = [], total = 0 }) => ({ structuredContent: { total, parts, kinds, notes: [], ...(hits.length === 0 ? {} : { kicad: { total: hits.length, hits } }) } });
const drawn = { content: [{ type: 'image' }], structuredContent: { ok: true } };
const lamp = { breadboard: 'P1: lamp e5 e9', perfboard: 'P1: lamp e5 e9' };
const ASK = { ask: 'ランプ', ref: /^Device\/Lamp$/, board: true };

async function run(asks, answers, { absent = [], render = async () => drawn } = {}) {
  const sources = [];
  const measured = await measureFind(asks, absent, {
    parts: async ({ query }) => answer(answers[query] ?? {}),
    render: async (args) => {
      sources.push(args);
      return render(args);
    },
  });
  return { measured, sources };
}

test('探した記号を回路図に、同じ答えの写せる行を 2 つの実体図に描く', async () => {
  const { measured, sources } = await run([ASK], { ランプ: { hits: [hit('Device/Lamp')], kinds: [lamp] } }, { absent: ['zzzz'] });
  assert.equal(scoreFind(measured).total, 100);
  assert.deepEqual(sources.map(({ kind }) => kind), ['circuit', 'breadboard', 'perfboard']);
  assert.match(sources[0].source, /U1: kicad 5,4 Device\/Lamp\n/);
});

test('探せなければ、回路図も実体図も描けたことにしない', async () => {
  const { measured, sources } = await run([ASK], { ランプ: { kinds: [lamp] } });
  assert.deepEqual([measured.found, measured.circuit, measured.board].map(([one]) => one.isRight), [false, false, false]);
  assert.ok(!sources.some(({ kind }) => kind === 'circuit'));
});

test('4 つ目より後ろに出た記号は、探せたことにしない', async () => {
  const { measured } = await run([ASK], { ランプ: { hits: ['A/1', 'A/2', 'A/3', 'Device/Lamp'].map((ref) => hit(ref)), kinds: [lamp] } });
  assert.equal(measured.found[0].isRight, false);
});

test('写せる行が片方の基板にしか無いか、描けなければ、実体図は不合格', async () => {
  const hits = [hit('Device/Lamp')];
  const one = await run([ASK], { ランプ: { hits, kinds: [{ ...lamp, perfboard: null }] } });
  assert.equal(one.measured.board[0].isRight, false);
  assert.match(one.measured.board[0].said, /perfboard 部品の表に無い/);
  const bad = await run([ASK], { ランプ: { hits, kinds: [lamp] } }, { render: async ({ kind }) => (kind === 'circuit' ? drawn : { content: [{ type: 'text', text: '読めません' }], structuredContent: { ok: false } }) });
  assert.equal(bad.measured.circuit[0].isRight, true);
  assert.match(bad.measured.board[0].said, /読めません/);
});

test('写せる行の無い 3 本足の部品は、種類と型番で置く', async () => {
  const row = { models: ['2N3904'], kind: 'transistor', pins: ['E', 'B', 'C'], breadboard: null, perfboard: null };
  const { measured, sources } = await run([{ ...ASK, ask: '2N3904' }], { '2N3904': { hits: [hit('Device/Lamp')], parts: [row], total: 1 } });
  assert.equal(measured.board[0].isRight, true);
  assert.match(sources[1].source, /Q1: transistor e5 e6 e7 2N3904/);
});

test('基板に載せない部品は、実体図の点に入れない', async () => {
  const { measured } = await run([{ ...ASK, board: false }], { ランプ: { hits: [hit('Device/Lamp')] } });
  assert.deepEqual(measured.board, []);
});

test('無い部品に、似た記号を返したら引く', async () => {
  const { measured } = await run([], { zzzz: { hits: [hit('A/1')] } }, { absent: ['zzzz', 'yyyy'] });
  assert.deepEqual(measured.absent.map(({ isRight }) => isRight), [false, true]);
});

test('ユニットに分かれた記号は、1 つ目のユニットを描く', () => {
  assert.match(circuitOf(hit('My/DUAL', 3)), /U1A: kicad/);
});

test('問いは重ならない', () => {
  assert.equal(new Set(ASKS.map(({ ask }) => ask)).size, ASKS.length);
});
