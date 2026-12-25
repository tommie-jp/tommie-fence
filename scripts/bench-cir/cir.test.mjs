// `.cir` の読み方と、図とのくらべ方・点の付け方。ngspice は回さない。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchNets, scoreOf, withoutMeters, worstOf, wrongValues } from './judge.mjs';
import { numberOf, readCir } from './read.mjs';

const CIR = ['* 題 R9 x y 1', '.model Q1815 NPN (IS=2e-14', '+ BF=250)', '.param vin=5 rb=10k', 'VCC vcc 0 5', 'R1 vcc c 4.7k', 'Q1 c b 0 Q1815', 'RB b w {rb}', 'Vw w 0 {vin}',
  '.subckt AMP a b', 'R1 a b 100Meg', '.ends', '.step param vin list 5 0', '.tran 0 1m', '.meas tran v AVG V(c)', '.end'].join('\n');
const NETS = [{ name: 'VCC', refs: ['VCC', 'R1.1'] }, { name: 'N1', refs: ['R1.2', 'Q1.collector'] }, { name: 'N2', refs: ['Q1.base', 'RB.1'] }, { name: 'IN', refs: ['IN', 'RB.2'] }, { name: 'GND', refs: ['Q1.emitter', 'G1'] }];

test('SPICE の数は、M がミリで Meg がメガ', () => {
  assert.equal(numberOf('1Meg'), 1e6);
  assert.equal(numberOf('1M'), 1e-3);
  assert.equal(numberOf('4.7k'), 4700);
  assert.equal(numberOf('Q1815'), null);
});

test('回路の部分だけを読み、.param の値を当て、IC の中の素子は数えない', () => {
  const { elements, deck } = readCir(CIR);
  assert.deepEqual(elements.map(({ id }) => id), ['VCC', 'R1', 'Q1', 'RB', 'VW']);
  assert.equal(elements.find(({ id }) => id === 'RB').value, 10_000);
  assert.match(deck, /BF=250\)/);
  assert.doesNotMatch(deck, /\.(tran|step|meas)/);
  assert.match(deck, /\.op\n\.end/);
});

test('同じ回路なら、抵抗を逆に書いても違いは無い', () => {
  assert.deepEqual(matchNets(NETS, readCir(CIR).elements).wrong, []);
  assert.deepEqual(matchNets(NETS, readCir(CIR.replace('R1 vcc c', 'R1 c vcc')).elements).wrong, []);
});

test('トランジスターのピンが入れ替わったら、つなぎ違い', () => {
  assert.ok(matchNets(NETS, readCir(CIR.replace('Q1 c b 0', 'Q1 0 b c')).elements).wrong.includes('Q1'));
});

test('電流計は無い物として、両側をつなぐ', () => {
  const nets = [{ name: 'N1', refs: ['R1.2', 'A1.1'] }, { name: 'GND', refs: ['A1.2', 'G1'] }];
  assert.deepEqual(withoutMeters(nets, 'parts:\n  A1: ammeter 1,1 2,1'), [{ name: 'GND', refs: ['A1.2', 'G1', 'R1.2', 'A1.1'] }]);
});

test('値の違う部品を言う', () => {
  assert.deepEqual(wrongValues(readCir(CIR).elements, (id) => (id === 'R1' ? 4700 : 1000)), ['RB 1000 (.cir は 10000)']);
});

test('動作点の差は、いちばん高い電圧に対する割合', () => {
  assert.equal(worstOf([{ drawn: 5, cir: 5 }, { drawn: 0.6, cir: 0.1 }]).gap, 0.1);
  assert.equal(worstOf([{ drawn: 0, cir: 0 }]), null);
});

const PERFECT = { compared: 5, wrong: 0, valued: 2, badValues: 0, worst: { gap: 0 } };

test('全部合えば 100 点。直流でくらべられない回路は、残りを 100 点に直す', () => {
  assert.equal(scoreOf(PERFECT).total, 100);
  assert.equal(scoreOf({ ...PERFECT, worst: null }).total, 100);
  assert.equal(scoreOf({ ...PERFECT, worst: { gap: 0.03 } }).total, 80);
  assert.equal(scoreOf({ ...PERFECT, worst: { gap: 0.5 } }).total, 60);
});

test('図から書き出した物が回らなければ、動作点の 40 点を失う', () => {
  assert.equal(scoreOf({ ...PERFECT, worst: null, isBroken: true }).total, 60);
});

test('つなぎ違いは、くらべた部品の割合で引く', () => {
  assert.equal(scoreOf({ ...PERFECT, wrong: 1 }).total, 92);
});
