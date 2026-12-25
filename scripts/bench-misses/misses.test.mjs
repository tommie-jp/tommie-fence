// 検査の見逃しを測る道具の、壊し方と点の付け方。`fence_check` は動かさない。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakagesOf, coreOf, nudged, spread } from './breakages.mjs';
import { judge, newlySaid, saidOf, scoreOf, tallyOf } from './judge.mjs';

const CIRCUIT = ['parts:', '  VCC: vcc 1,1 5V', '  R1: resistor 1,1 3,1 330', '  D1: led 3,1 3,3 red', '  G1: ground 1,3', 'wires:', '  - 1,3 -- 3,3', 'style:', '  pitch: 1.2'].join('\n');
const BOARD = ['board: half', 'parts:', '  R1: resistor a5 a10 330', '  D1: led c10(A) c12(K) red', 'wires:', '  - +t5 -- a5 red', '  - a12 -- -t12 black'].join('\n');

const figure = (netlist, said = {}) => ({ netlist: netlist.map((refs) => (Array.isArray(refs) ? { name: 'N1', refs } : refs)), errors: [], notices: [], erc: [], lone: [], doubts: [], ...said });
const GOOD = figure([['VCC', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'G1']]);

const made = (kind, source, how) => breakagesOf(kind, source).filter((one) => one.how === how);

test('線は 1 本だけ抜き、ほかの行は変えない。最後の 1 本なら、空の見出しも残さない', () => {
  assert.equal(made('breadboard', BOARD, 'cut')[0].source, BOARD.replace('  - +t5 -- a5 red\n', ''));
  const [cut] = made('circuit', CIRCUIT, 'cut');
  assert.equal(cut.source, CIRCUIT.replace('wires:\n  - 1,3 -- 3,3\n', ''));
});

test('LED は、番地だけを入れ替え、ピンの名前と色は残す', () => {
  assert.match(made('circuit', CIRCUIT, 'flip')[0].source, /D1: led 3,3 3,1 red/);
  assert.match(made('breadboard', BOARD, 'flip')[0].source, /D1: led c12\(A\) c10\(K\) red/);
});

test('線の端は、回路図なら x を、基板なら列の数を 1 つずらす', () => {
  assert.equal(nudged('circuit', '1.5,2'), '2.5,2');
  assert.equal(nudged('perfboard', 'aa9'), 'aa10');
  assert.match(made('circuit', CIRCUIT, 'nudge')[0].source, /- 1,3 -- 4,3/);
});

test('電源と GND を、記号の番地でつなぐ', () => {
  const [supply] = made('circuit', CIRCUIT, 'supply');
  assert.match(supply.source, /- 1,3 -- 3,3\n {2}- 1,1 -- 1,3\nstyle:/);
  assert.deepEqual(supply.marks, ['1,1', '1,3', 'VCC', 'G1']);
});

test('抵抗の値は 100 倍にする', () => {
  assert.match(made('circuit', CIRCUIT, 'value')[0].source, /R1: resistor 1,1 3,1 33k/);
});

test('記号の見本 (線が無い) と、検査を外した図は壊さない', () => {
  assert.deepEqual(breakagesOf('circuit', CIRCUIT.replace(/wires:\n.*\n/, '')), []);
  assert.deepEqual(breakagesOf('circuit', `${CIRCUIT}\n  check: off`), []);
});

test('多すぎる候補は、同じ間隔で間引く', () => {
  assert.deepEqual(spread([1, 2, 3, 4, 5, 6], 3), [1, 3, 5]);
  assert.deepEqual(spread([1, 2], 3), [1, 2]);
});

test('回路が変わらない壊し方は数えない', () => {
  assert.equal(judge(GOOD, GOOD, 'cut'), null);
});

test('相手の無いピンが出た図で、何も言わなければ見逃し', () => {
  const broken = figure([['VCC', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2'], ['G1']]);
  assert.deepEqual(judge(GOOD, broken, 'cut'), { kind: 'cut-loose', isCaught: false, isPlaced: false, said: [] });
  const told = judge(GOOD, { ...broken, erc: ['3行目: D1.2 はどこにもつながっていません'] }, 'cut');
  assert.ok(told.isCaught && told.isPlaced);
  assert.equal(judge(GOOD, { ...broken, erc: ['D10 がおかしい'] }, 'cut').isPlaced, false);
});

test('ピンが余らない抜き方は、別の種類にする', () => {
  const base = figure([['VCC', 'R1.1', 'R2.1'], ['R1.2', 'G1', 'R2.2']]);
  assert.equal(judge(base, figure([['VCC', 'R1.1'], ['R2.1', 'G1'], ['R1.2', 'R2.2']]), 'cut').kind, 'cut-other');
});

test('元の図でも言っていたことは、行番号がずれても数えない', () => {
  assert.deepEqual(newlySaid(figure([], { erc: ['5行目: X'] }), figure([], { erc: ['4行目: X'] })), []);
  assert.equal(newlySaid(figure([], { erc: ['5行目: X'] }), figure([], { erc: ['4行目: X', '6行目: X'] })).length, 1);
});

test('相手の無いピンの一覧と、線が斜めという話は、気づいたことにも文句にも数えない', () => {
  assert.deepEqual(saidOf(figure([], { lone: ['U1.3'], notices: ['3 行目: Q1.C へ -- で引くと斜めに入ります'] })), []);
});

test('名前の付いた点やレールは、ピンの相手に数える', () => {
  const base = figure([{ name: 'GND', refs: ['D1.2'] }]);
  assert.equal(judge(base, figure([{ name: 'N2', refs: ['D1.2'] }]), 'cut').kind, 'cut-loose');
  assert.equal(judge(figure([{ name: 'N1', refs: ['D1.2'] }]), figure([{ name: 'N2', refs: ['D1.2'] }]), 'cut'), null);
});

test('題や見た目だけが違う図は、同じ図', () => {
  assert.equal(coreOf(BOARD), coreOf(`title: 別の題\n${BOARD.replace('half', 'full')}`));
  assert.notEqual(coreOf(BOARD), coreOf(BOARD.replace('330', '1k')));
});

const results = (kind, all, caught, placed = caught) => Array.from({ length: all }, (_, at) => ({ kind, isCaught: at < caught, isPlaced: at < placed }));

test('全部に気づき、黙っていて、場所も言えば 100 点', () => {
  assert.equal(scoreOf({ figures: 4, warned: 0, tally: tallyOf([...results('flip', 5, 5), ...results('short', 100, 100)]) }).total, 100);
});

test('気づく点は壊し方ごとの平均。数の多い壊し方に引きずられない', () => {
  assert.equal(scoreOf({ figures: 4, warned: 0, tally: tallyOf([...results('flip', 5, 0), ...results('short', 100, 100)]) }).found, 35);
});

test('いつも文句を言う検査は、黙っている点を失う', () => {
  assert.equal(scoreOf({ figures: 4, warned: 4, tally: tallyOf(results('flip', 5, 5)) }).total, 80);
});

test('参考の壊し方と、数の足りない壊し方は点に入れない', () => {
  assert.equal(scoreOf({ figures: 4, warned: 0, tally: tallyOf([...results('value', 50, 0), ...results('flip', 4, 0)]) }), null);
});
