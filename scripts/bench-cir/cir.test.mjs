// `.cir` の読み方と、図とのくらべ方・点の付け方。ngspice は回さない。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bareAmps, matchNets, pairLoneInput, sameInputs, scoreOf, withSettings, withoutMeters, worstOf, wrongValues } from './judge.mjs';
import { forNgspice, numberOf, readCir } from './read.mjs';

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

test('LTspice の limit は、ngspice では別の意味になるので、min と max に書き直す', () => {
  assert.equal(forNgspice('B2 o 0 V = limit(V(n2,x), V(vn)+lo, max(1,2))'), 'B2 o 0 V = (min(max((V(n2,x)),min((V(vn)+lo),(max(1,2)))),max((V(vn)+lo),(max(1,2)))))');
  assert.match(forNgspice('B1 0 a I=limit(limit(x,0,1),2,3)'), /^B1 0 a I=(?!.*limit)/);
  assert.equal(forNgspice('B1 0 a I=dnlimit(x)'), 'B1 0 a I=dnlimit(x)');
});

const SWEPT = ['* 題', '.model LEDR D (IS={is0*2} N=2.14)', '.param is0=1n vin=5 vto=-1.5', 'V1 a 0 {vin}', 'V2 s 0 PULSE(2 0 0 1n)', 'V3 vcc 0 9', 'R1 a b 1k', 'D1 b 0 LEDR', '.step param vin list 5 1', '.tran 0 1m uic'].join('\n');

test('部品のモデルを、.param の数を当てて読む', () => {
  const { models, elements } = readCir(SWEPT);
  assert.equal(models.get('ledr'), '.model LEDR D (IS=2e-9 N=2.14)');
  assert.equal(elements.find(({ id }) => id === 'D1').model, 'ledr');
});

test('振っている電源と波形の電源だけを、実験の条件と見なす', () => {
  assert.deepEqual(readCir(SWEPT).elements.filter(({ isDriven }) => isDriven).map(({ id }) => id), ['V1', 'V2']);
  assert.deepEqual(readCir('* 題\nV1 a 0 3\nV2 b 0 5\n.dc V1 0 3 0.01').elements.filter(({ isDriven }) => isDriven).map(({ id }) => id), ['V1']);
});

test('uic の .cir は、動作点を使っていないと読む', () => {
  assert.equal(readCir(SWEPT).skipsOp, true);
  assert.equal(readCir(CIR).skipsOp, false);
});

test('図の信号源のうち、.cir が振っている物だけを同じ電圧にする', () => {
  const deck = 'V1 N1 0 DC 0\nV3 VCC 0 DC 5\n.op\n.end';
  const elements = readCir(SWEPT).elements;
  const made = sameInputs(deck, { nodes: new Map([['N1', 'N1'], ['VCC', 'VCC'], ['GND', '0']]), nodeOf: new Map([['N1', 'a'], ['VCC', 'vcc'], ['GND', '0']]), elements, volt: (node) => ({ a: 5, vcc: 9, 0: 0 })[node] });
  assert.equal(made.deck, 'V1 N1 0 DC 5\nV3 VCC 0 DC 5\n.op\n.end');
  assert.deepEqual(made.changed, ['V1']);
  // 図に電圧の書いてある直流の電源は、.cir が振っていても直さない。
  assert.deepEqual(sameInputs('V1 N1 0 DC 3', { nodes: new Map([['N1', 'N1'], ['GND', '0']]), nodeOf: new Map([['N1', 'a'], ['GND', '0']]), elements, volt: () => 5 }).changed, []);
});

test('逆向きに描いた電源には、逆の符号の電圧を入れる', () => {
  const made = sameInputs('V1 0 N1 DC 0', { nodes: new Map([['N1', 'N1'], ['GND', '0']]), nodeOf: new Map([['N1', 'a'], ['GND', '0']]), elements: readCir(SWEPT).elements, volt: (node) => ({ a: 5, 0: 0 })[node] });
  assert.equal(made.deck, 'V1 0 N1 DC -5');
});

test('モデルの指定を、図の spice: の欄に足す', () => {
  assert.equal(withSettings('parts:\n  D1: led 1,1 1,3', new Map([['D1', 'model=ledr']])), 'parts:\n  D1: led 1,1 1,3\nspice:\n  D1: model=ledr\n');
  assert.equal(withSettings('spice:\n  analysis: op\nparts:\n  D1: led 1,1 1,3', new Map([['D1', 'model=ledr']])), 'spice:\n  D1: model=ledr\n  analysis: op\nparts:\n  D1: led 1,1 1,3');
  assert.equal(withSettings('parts:', new Map()), 'parts:');
});

test('LTspice の if と LAPLACE を、ngspice の書き方に直す', () => {
  assert.equal(forNgspice('V1 s 0 {if(n==1,0.5,if(n==2,1.5,2))}'), 'V1 s 0 {ternary_fcn(n==1,0.5,ternary_fcn(n==2,1.5,2))}');
  assert.equal(forNgspice('E1 o 0 LAPLACE {V(p)-V(n)} = {1e5/(1+s/30)}'), 'BE1 o 0 V = (V(p)-V(n))*(1e5/(1+0/30))');
});

test('.step の式で振る電源も実験の条件と見なし、.param に無い名前は最初の値で回す', () => {
  const { elements, deck } = readCir('* 題\n.step param case list 1 2\nV1 a 0 {if(case==2,0,5)}\nV2 b 0 5\nR1 a b 1k');
  assert.deepEqual(elements.filter(({ isDriven }) => isDriven).map(({ id }) => id), ['V1']);
  assert.match(deck, /^\* cir\n\.param case=1\n/);
});

test('手がかりの無い入口は、どちらの側にも 1 つだけのときに対応させる', () => {
  const nodes = new Map([['IN', 'IN'], ['GND', '0']]);
  const { elements } = readCir('* 題\nVs in 0 PULSE(-1 1 0)');
  assert.equal(pairLoneInput('VP vp 0 DC 5\nV1 IN 0 DC 0\n.op', { nodes: new Map([...nodes, ['vp', 'vp']]), nodeOf: new Map([['GND', '0']]), elements }).get('IN'), 'in');
  const two = readCir('* 題\nVs in 0 PULSE(-1 1 0)\nVt b 0 PULSE(-1 1 0)');
  assert.equal(pairLoneInput('V1 IN 0 DC 0', { nodes, nodeOf: new Map([['GND', '0']]), elements: two.elements }).has('IN'), false);
});

test('IC につながった直流の電源を、オペアンプの電源と読む', () => {
  const supplyOf = (...lines) => readCir(['* 題', ...lines].join('\n')).supply;
  assert.deepEqual(supplyOf('Vp vp 0 5', 'Vn vn 0 -5', 'VW1 in 0 PULSE(-1 1 0)', 'XU1 p 0 o vp vn OPA'), { vp: 5, vn: -5 });
  assert.deepEqual(supplyOf('Vcc vcc 0 5', 'XU1 ref in out vcc 0 CMP'), { vp: 5, vn: 0 });
  // IC につながっていない電源と、振っている電源は数えない。
  assert.equal(supplyOf('V5 vp 0 5', 'Vs in 0 PULSE(-1 1 0)', 'XA 0 in oa OPA'), null);
});

test('電源の電圧を書いていないオペアンプだけを選ぶ', () => {
  assert.deepEqual(bareAmps('parts:\n  U1: opamp 9,4 +up LM393\n  U2: opamp 9,8 +up\n  R1: resistor 1,1 2,1 1k\nspice:\n  U2: vp=5 vn=0\n'), ['U1']);
});
