// ERC のベンチマークの、壊し方と採点の決まり。KiCad も `fence_check` も動かさない (材料を読む所だけ、フェンスのコアを使う)。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakagesOf, withoutEnds } from './breakages.mjs';
import { judge, needlessOf, newTruth, scoreOf, tallyOf } from './judge.mjs';
import { materialOf } from './material.mjs';
import { reportOf } from './report.mjs';

const HEAD = { npn: ['  Q1: npn 5,3', '  R1: resistor 1,3 3,3 10k', '  G1: ground 5,5'], amp: ['  U1A: kicad 5,3 Amplifier_Operational/LM358', '  U1B: kicad 10,3 Amplifier_Operational/LM358', '  U1C: kicad 15,3 Amplifier_Operational/LM358', '  V1: vcc 15,1 5V', '  G1: ground 15,6'] };
const fence = (parts, wires) => ['parts:', ...parts, 'wires:', ...wires.map((wire) => `  - ${wire}`)].join('\n');
const NPN = ['IN', 'A', 'B', 'C', 'D'].map((name) => fence(['  X: port 1,3'.replace('X', name), ...HEAD.npn, '  OUT: port 7,1'], ['3,3 -- Q1.B', 'Q1.E -- 5,5', 'Q1.C -- 5,1 -- 7,1']));
const AMP = [1, 2, 3, 4, 5].map((row) => fence([`  IN: port 1,${row}`, ...HEAD.amp], [`1,${row} -- U1A.3`, 'U1A.1 -- U1A.2', 'U1A.1 -- U1B.5', 'U1B.7 -- U1B.6', '15,1 -- U1C.8', 'U1C.4 -- 15,6']));

const made = (source, how) => breakagesOf(materialOf(source)).filter((one) => one.how === how);

test('10 回路で、壊し方ごとに 1 か所だけを変え、壊した図も読める', () => {
  for (const source of [...NPN, ...AMP]) {
    const broken = breakagesOf(materialOf(source));
    assert.ok(broken.length > 0);
    for (const one of broken) assert.notEqual(materialOf(one.source), null, one.what);
  }
  assert.deepEqual([...new Set(breakagesOf(materialOf(AMP[0])).map(({ how }) => how))], ['input', 'output', 'power', 'unit', 'label']);
  assert.deepEqual([...new Set(breakagesOf(materialOf(NPN[0])).map(({ how }) => how))], ['input', 'label']);
});

test('入力ピンと電源ピンは、そのピンに来た線だけを抜く', () => {
  assert.equal(made(NPN[0], 'input')[0].source, NPN[0].replace('  - 3,3 -- Q1.B\n', ''));
  assert.equal(made(AMP[0], 'power').find(({ what }) => what === 'U1C.V+').source, AMP[0].replace('  - 15,1 -- U1C.8\n', ''));
});

test('出力どうしは、違うネットの 2 本を結ぶ線を足す', () => {
  assert.equal(made(AMP[0], 'output')[0].source, `${AMP[0]}\n  - U1A.1 -- U1B.7`);
});

test('ユニットは、部品の行とそのピンに来た線と、使わない印を消す', () => {
  const [{ what, source }] = made(`${AMP[0]}\nunused: [U1A.2, U1B.6]`.replace('  - U1A.1 -- U1A.2\n', '').replace('  - U1B.7 -- U1B.6\n', ''), 'unit');
  assert.equal(what, 'U1A');
  assert.doesNotMatch(source, /U1A/);
  assert.match(source, /^unused: \[U1B\.6\]$/m);
});

test('1 行につないだ線の途中を抜くと 2 つに分かれ、相手の無い端は消える', () => {
  const wire = (line, a, operator, b) => ({ line, operator, ends: [{ text: a, at: a }, { text: b, at: b }] });
  const source = 'wires:\n  - a -- b |- c -- d -- e';
  const wires = [wire(2, 'a', '--', 'b'), wire(2, 'b', '|-', 'c'), wire(2, 'c', '--', 'd'), wire(2, 'd', '--', 'e')];
  assert.equal(withoutEnds({ source, wires }, ({ at }) => at === 'c'), 'wires:\n  - a -- b\n  - d -- e');
  assert.equal(withoutEnds({ source, wires }, ({ at }) => at === 'b'), 'wires:\n  - c -- d -- e');
  assert.equal(withoutEnds({ source, wires: wires.slice(0, 1) }, ({ at }) => at === 'b'), '');
  assert.equal(withoutEnds({ source: 'wires:\n  - {from: a, to: b}', wires: wires.slice(0, 1) }, ({ at }) => at === 'b'), null);
  assert.equal(withoutEnds({ source, wires }, () => false), null);
});

test('見出しと線の間の空行や注記があっても、線の無くなった見出しだけを消す', () => {
  const wires = [{ line: 3, operator: '--', ends: [{ text: 'a', at: 'a' }, { text: 'b', at: 'b' }] }, { line: 4, operator: '--', ends: [{ text: 'c', at: 'c' }, { text: 'd', at: 'd' }] }];
  assert.equal(withoutEnds({ source: 'wires:\n\n  - a -- b\n  - c -- d', wires }, ({ at }) => at === 'a'), 'wires:\n\n  - c -- d');
  assert.equal(withoutEnds({ source: 'wires:\n  # 印\n  - a -- b\nstyle:\n  pitch: 1', wires: wires.slice(0, 1) }, ({ at }) => at === 'a'), '  # 印\nstyle:\n  pitch: 1');
});

test('ユニットを名指す、行ごとの使わない印と注釈も消す', () => {
  const [, { what, source }] = made(`${AMP[0]}\nunused:\n  - U1B.6\nnotes:\n  - circle U1B\n  - circle U1A`.replace('  - U1B.7 -- U1B.6\n', ''), 'unit');
  assert.equal(what, 'U1B');
  assert.doesNotMatch(source, /U1B|unused/);
  assert.match(source, /notes:\n {2}- circle U1A/);
});

// 手で作った答え。
const figure = (doubts = []) => ({ netlist: [], errors: [], notices: [], erc: [], doubts });
const PIN = { type: 'pin_not_connected', items: ['Symbol U1 Pin 3 [IN, Input, Line]'] };
const IDS = new Map([['U1', ['U1A', 'U1B']]]);
const answer = (more) => judge({ how: 'input', marks: ['U1A'], base: figure(), broken: figure(), erc: { base: [], broken: [PIN] }, idsOf: IDS, ...more });
const pick = ({ isTold, isCaught, isPlaced }) => ({ isTold, isCaught, isPlaced });

test('気づいて場所も言う・場所が違う・気づかない・KiCad が何も言わない', () => {
  assert.deepEqual(pick(answer({ broken: figure(['U1A.IN がどこにもつながっていません']) })), { isTold: true, isCaught: true, isPlaced: true });
  assert.deepEqual(pick(answer({ broken: figure(['R7 が短絡しています']) })), { isTold: true, isCaught: true, isPlaced: false });
  assert.deepEqual(pick(answer({})), { isTold: true, isCaught: false, isPlaced: false });
  assert.deepEqual(pick(answer({ broken: figure(['U1A が変']), erc: { base: [PIN], broken: [PIN] } })), { isTold: false, isCaught: true, isPlaced: true });
});

test('壊す前から言っていたことは、気づいたことにしない', () => {
  const same = figure(['U1A.IN がどこにもつながっていません']);
  assert.equal(answer({ base: same, broken: same }).isCaught, false);
});

test('番号だけのネットの名前がずれても、古くなった承知のお知らせが出ても、気づいたことにしない', () => {
  assert.equal(answer({ base: figure(['U2.3 と U3.3 は、同じネット N3 です']), broken: figure(['U2.3 と U3.3 は、同じネット N2 です']) }).isCaught, false);
  assert.equal(answer({ broken: { ...figure(), notices: ['expect: の「どちらも出力」に当たるお知らせが出ていません'] } }).isCaught, false);
});

test('ユニットの描き忘れは、その IC の名前を言ったときだけ場所が合う。引いた行の写しは見ない', () => {
  const missing = { type: 'missing_unit', items: ['Symbol U1 [LM358]'] };
  const label = { type: 'label_dangling', items: ["Label 'IN'"] };
  const unit = (said) => answer({ how: 'unit', erc: { base: [], broken: [missing, label] }, broken: figure([said]) }).isPlaced;
  assert.equal(unit('IN がどこにもつながっていません'), false);
  assert.equal(unit('U1B の電源が図にありません'), true);
  assert.equal(unit('線が浮いています\n      - 1,1 -- U1B.3'), false);
});

test('線の重なりと、記号の出どころのお知らせは、気づいたことにしない', () => {
  assert.equal(answer({ broken: figure(['U1A と R1 が同じ道に重なっています。']) }).isCaught, false);
  assert.equal(answer({ broken: { ...figure(), notices: ['U1A は KiCad の記号 Device/R で描きました'] } }).isCaught, false);
});

test('正解は、種類・部品・ピンの組で数え、KiCad の都合は入れない', () => {
  const noise = { type: 'lib_symbol_mismatch', items: ['Symbol U1 [LM358]'] };
  const label = { type: 'isolated_pin_label', items: ["Label 'IN'"] };
  assert.deepEqual(newTruth([PIN], [PIN, PIN, noise, label]), []);
  const clash = { type: 'pin_to_pin', items: ['Symbol U2 Pin 1 [OUT, Output, Line]', 'Symbol U1 Hidden pin 7 [OUT, Output, Line]'] };
  assert.deepEqual(newTruth([PIN], [clash]), [{ type: 'pin_to_pin', places: ['U1.7', 'U2.1'] }]);
});

test('電源の印だけを言う正解は、壊した部品を言えば場所が合う', () => {
  const power = { type: 'power_pin_not_driven', items: ['Symbol #PWR01 Pin 1 [VCC, Power input, Line]'] };
  assert.equal(answer({ erc: { base: [], broken: [power] }, broken: figure(['U1A の電源']) }).isPlaced, true);
});

test('KiCad も同じ部品か線の端を言っていれば、壊す前の文句は余計ではない', () => {
  const said = figure(['U1B.IN がどこにもつながっていません', 'R7 が短絡しています', '線 1,1 -- 2,1 の端 2,1 に、つなぐ相手がいません']);
  assert.deepEqual(needlessOf(said, [PIN, { type: 'wire_dangling', items: ['Vertical Wire, length 1.27 mm'] }], IDS), ['doubts: R7 が短絡しています']);
  assert.equal(needlessOf(said, [], IDS).length, 3);
});

test('点は、壊し方ごとの割合を平均する。5 個に満たない壊し方は入れない', () => {
  const one = (how, isCaught, isPlaced = isCaught) => ({ how, isTold: true, isCaught, isPlaced });
  const results = [...Array(8).fill(one('input', true)), ...Array(2).fill(one('input', false)), ...Array(5).fill(one('output', false)), ...Array(4).fill(one('unit', false)), { ...one('input', true), isTold: false }];
  const tally = tallyOf(results);
  assert.deepEqual(tally.input, { all: 10, caught: 8, placed: 8, silent: 1, only: 1 });
  const { found, quiet, placed } = scoreOf({ figures: 10, needless: 1, tally });
  assert.deepEqual([found, quiet, placed].map((value) => Math.round(value * 10) / 10), [24, 22.5, 15]);
  assert.equal(scoreOf({ figures: 10, needless: 0, tally: tallyOf([one('input', true)]) }), null);
});

test('点だけの報告には、図の中身も理由も出ない', () => {
  const figures = [{ ref: '秘密', name: 'f0', refused: ['秘密'], needless: ['秘密'], results: [{ how: 'input', what: '秘密', name: 'f0-0', isTold: true, isCaught: false, isPlaced: false, truth: [], said: [] }] }];
  assert.doesNotMatch(reportOf({ figures, skipped: 0 }, 0).lines.join('\n'), /秘密/);
  assert.match(reportOf({ figures, skipped: 0 }, 5).lines.join('\n'), /秘密/);
});
