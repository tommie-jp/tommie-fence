// KiCad の記号の全数試験 (kicad-sweep) の、検査そのものの試験。記号は手で書いた物だけを使う
// (KiCad 由来の字は入れない)。わざと崩した記号を、それぞれの検査が見つけるかを見る。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CHECKS, expandNumber, inspect } from './checks.mjs';
import { compare, parseArgs, totals } from './report.mjs';

const pin = (number, { name = '', x = -7.62, y = 0, shape = 'line', angle = 0 } = {}) =>
  `(pin input ${shape} (at ${x} ${y} ${angle}) (length 2.54) (name "${name}") (number "${number}"))`;
const BODY = '(rectangle (start -5.08 7.62) (end 5.08 -7.62) (stroke (width 0.254) (type default)) (fill (type background)))';
const file = (...rows) => `(kicad_symbol_lib ${rows.join(' ')})`;
const symbol = (name, ...rows) => `(symbol "${name}" (symbol "${name}_1_1" ${rows.join(' ')}))`;
const look = (name, texts, options) => inspect(`My/${name}`, new Map(Object.entries(texts)), options);
const found = (result) => Object.fromEntries(result.findings.map(({ check, count }) => [check, count]));

describe('検査', () => {
  test('ふつうの記号では何も見つからない (8 通りの向きを全部描く)', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('1', { name: '~{RST}', y: 5.08 }), pin('2', { name: 'IN', y: -5.08 }))) });

    assert.deepEqual(found(result), {});
    assert.equal(result.figures, 8);
  });

  test('向きを回さない速い回し方は、ユニットごとに 1 枚だけ描く', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('1'))) }, { turns: false });

    assert.equal(result.figures, 1);
  });

  test('読めない記号は refused', () => {
    assert.deepEqual(found(look('X1', { X1: file(symbol('X1', BODY)) })), { refused: 1 });
  });

  test('同じ所に刷る字は overlap', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('1', { name: 'LONG', y: 0 }), pin('2', { name: 'LONG', y: 0.1 }))) }, { turns: false });

    assert.ok(found(result).overlap > 0);
  });

  test('英字の番号と束ねた番号は、どの番号でも指せる', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('[1,3-4]', { name: 'GND', y: 5.08 }), pin('A1', { y: -5.08 }))) }, { turns: false });

    assert.equal(found(result)['pin-number'], undefined);
    assert.equal(found(result)['pin-name'], undefined);
  });

  test('同じ番号が離れて 2 つあっても、名前で分けて指せれば通す', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('1', { name: 'A', y: 5.08 }), pin('1', { name: 'B', y: -5.08 }))) }, { turns: false });

    assert.equal(found(result)['pin-number'], undefined);
    assert.equal(found(result)['pin-name'], undefined);
  });

  test('同じ番号の 2 つ目が名前でも指せなければ pin-name (束ねた番号は 1 つずつ見る)', () => {
    const result = look('X1', { X1: file(symbol('X1', BODY, pin('[1,3-4]', { y: 5.08 }), pin('3', { y: -5.08 }))) }, { turns: false });

    assert.equal(found(result)['pin-name'], 1);
  });

  test('読み手の知らない図形・線の種類・ピンの形・名前の形は unread', () => {
    const wavy = '(polyline (pts (xy 0 0) (xy 1 1)) (stroke (width 0) (type wavy)) (fill (type none)))';
    const text = file(`(symbol "X1" (symbol "X1_1_1" ${BODY} (image (at 0 0) (scale 1)) ${wavy} ${pin('1', { shape: 'edge_clock_high' })}) (symbol "X1_odd"))`);

    assert.equal(found(look('X1', { X1: text }, { turns: false })).unread, 4);
  });

  test('派生の記号が持つ自前の図形は unread (親の物しか読まない)', () => {
    const texts = { P: file(symbol('P', BODY, pin('1'))), X1: file('(symbol "X1" (extends "P") (symbol "X1_1_1" (circle (center 0 0) (radius 1))))') };

    assert.equal(found(look('X1', texts, { turns: false })).unread, 1);
  });

  test('27 個目からのユニット (`U1AA`) も描く', () => {
    const units = Array.from({ length: 28 }, (_, index) => `(symbol "X1_${index + 1}_1" ${BODY} ${pin(String(index + 1))})`);
    const result = look('X1', { X1: file(`(symbol "X1" ${units.join(' ')})`) }, { turns: false });

    assert.deepEqual([result.figures, result.findings], [28, []]);
  });

  test('控えた重なりは数えず、別の重なりと、重ならなくなった控えは数える', () => {
    const word = (text) => `(text "${text}" (at 0 0 0) (effects (font (size 1.27 1.27))))`;
    const texts = { X1: file(symbol('X1', BODY, word('AAA'), word('BBB'), pin('1'))) };
    const overlap = (pairs) => found(look('X1', texts, { noted: { 'My/X1': { why: '', pairs } } })).overlap ?? 0;

    assert.equal(overlap([]), 8);
    assert.equal(overlap(['AAA × BBB']), 0);
    assert.equal(overlap(['AAA × BBB', 'AAA × CCC']), 1);
  });

  test('束ねた番号を開く', () => {
    assert.deepEqual(expandNumber('7'), ['7']);
    assert.deepEqual(expandNumber('[1,3-5]'), ['1', '3', '4', '5']);
    assert.deepEqual(expandNumber('[A1-A3,B2]'), ['A1', 'A2', 'A3', 'B2']);
    // 開けない書き方は、書かれたままの 1 つとして扱う (黙って落とさない)。
    assert.deepEqual(expandNumber('[A1-B3]'), ['A1-B3']);
  });
});

describe('既知の不合格との突き合わせ', () => {
  const results = [
    { ref: 'A/new', findings: [{ check: 'overlap', count: 1, detail: 'x' }] },
    { ref: 'A/same', findings: [{ check: 'overlap', count: 2, detail: 'x' }] },
    { ref: 'A/worse', findings: [{ check: 'overlap', count: 3, detail: 'x' }] },
    { ref: 'A/better', findings: [{ check: 'overlap', count: 1, detail: 'x' }] },
    { ref: 'A/fixed', findings: [] },
  ];
  const known = { overlap: { 'A/same': 2, 'A/worse': 2, 'A/better': 2, 'A/fixed': 1, 'A/gone': 1 } };

  test('増えた物と、直ったのに表に残っている物を分けて言う', () => {
    const { worse, stale } = compare(results, known);

    assert.deepEqual(worse.map(({ ref, was, count }) => [ref, was, count]), [['A/new', 0, 1], ['A/worse', 2, 3]]);
    assert.deepEqual(stale.map(({ ref, was, count }) => [ref, was, count]), [['A/better', 2, 1], ['A/fixed', 1, 0], ['A/gone', 1, 0]]);
  });

  test('一部だけを回したときは、回していない記号を「直った」と言わない', () => {
    assert.deepEqual(compare(results, known, { isPartial: true }).stale.map(({ ref }) => ref), ['A/better', 'A/fixed']);
  });

  test('組に分けたときは、ほかの組が回す記号だけを除き、書庫から消えた記号は言う', () => {
    const elsewhere = new Set(['A/other']);
    const wider = { overlap: { ...known.overlap, 'A/other': 1 } };

    assert.deepEqual(compare(results, wider, { elsewhere }).stale.map(({ ref }) => ref), ['A/better', 'A/fixed', 'A/gone']);
  });

  test('向きを回さないときは、向きに依る検査だけ「直った」と言わない', () => {
    const none = [{ ref: 'A/x', findings: [] }];

    assert.deepEqual(compare(none, { overlap: { 'A/x': 8 }, 'pin-number': { 'A/x': 1 } }, { turns: false }).stale.map(({ check }) => check), ['pin-number']);
  });

  test('検査ごとの数は、全部の検査を並べる', () => {
    const rows = totals(results);

    assert.deepEqual(rows.map(({ check }) => check), Object.keys(CHECKS));
    assert.deepEqual(rows.find(({ check }) => check === 'overlap'), { check: 'overlap', symbols: 4, count: 7, example: 'A/new: x' });
  });
});

describe('引数', () => {
  test('知らない引数と、値の要る引数の抜けは断る', () => {
    assert.throws(() => parseArgs(['--nope']), /知らない引数/);
    assert.throws(() => parseArgs(['--sample=x']), /--sample/);
    assert.throws(() => parseArgs(['--jobs=0']), /--jobs/);
  });

  test('一部だけを回して表を書き換えることはできない', () => {
    assert.throws(() => parseArgs(['--update', 'Timer']), /--update/);
    assert.throws(() => parseArgs(['--update', '--no-turns']), /--update/);
    assert.throws(() => parseArgs(['--update', '--no-kicad'], 8, ['update', 'no-kicad']), /--update/);
  });

  test('組の指定は 2/3 の形だけを読む', () => {
    const shardFrom = (...args) => parseArgs(args, 4, ['update', 'shard']).shard;

    assert.deepEqual(shardFrom('--shard=2/3'), { index: 2, count: 3 });
    assert.equal(shardFrom(), null);
    for (const wrong of ['0/3', '4/3', '2/0', '2', 'a/b', '2/3/4']) assert.throws(() => shardFrom(`--shard=${wrong}`), /--shard は 2\/3/, wrong);
    assert.throws(() => shardFrom('--shard'), /値が要ります/);
  });

  test('組の指定は、表の書き直しや名指しと一緒に使えず、受けない命令では断る', () => {
    assert.throws(() => parseArgs(['--shard=1/3', '--update'], 4, ['update', 'shard']), /--shard は全数/);
    assert.throws(() => parseArgs(['--shard=1/3', 'Timer'], 4, ['update', 'shard']), /--shard は全数/);
    assert.throws(() => parseArgs(['--shard=1/3']), /知らない引数/);
  });

  test('名指しと指定を読む', () => {
    const options = parseArgs(['Timer', 'Device/R', '--no-turns', '--html=out.html', '--sample=300', '--jobs=4']);

    assert.deepEqual(options, { only: ['Timer', 'Device/R'], turns: false, kicad: true, update: false, html: 'out.html', list: null, sample: 300, seed: 1, jobs: 4, shard: null });
  });
});
