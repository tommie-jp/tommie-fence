// kicad:every (全部の記号を回路に入れる試験) の、回路の付け方と比べ方の試験。書庫は読まない (記号は手で書いた物)。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readKicadSymbol } from '../../packages/fence-kit/src/index.ts';
import { autoPartsOf } from './autoPart.mjs';
import { ieeeOf } from './ieee.mjs';
import { judge } from './judge.mjs';
import { compare } from '../kicad-sweep/report.mjs';
import { sheetOf, wantedOf, withKicad } from './kicad.mjs';
import { dip } from './logic.mjs';
import { PARTS } from './parts.mjs';

const pin = (number, name, y, { x = -5.08, kind = 'passive' } = {}) => `(pin ${kind} line (at ${x} ${y} ${x < 0 ? 0 : 180}) (length 2.54) (name "${name}") (number "${number}"))`;
const unit = (name, at, ...pins) => `(symbol "${name}_${at}_1" (rectangle (start -2.54 2.54) (end 2.54 -2.54)) ${pins.join(' ')})`;
const symbols = (name, ...units) => new Map([[name, `(kicad_symbol_lib (symbol "${name}" (property "Description" "") ${units.join(' ')}))`]]);
const read = (name, book) => readKicadSymbol(name, (wanted) => book.get(wanted) ?? null).value;
const rolesOf = (parts) => parts.flatMap(({ pins }) => pins.split(' '));

describe('自動の回路', () => {
  test('電源と GND は電源へ、NC はつながず、残りは 1 本ずつ別の端子へ出す', () => {
    const book = symbols('CHIP', unit('CHIP', 1, pin('1', 'VCC', 5.08, { kind: 'power_in' }), pin('2', 'VSS', 2.54, { kind: 'power_in' }), pin('3', 'NC', 0, { kind: 'no_connect' }), pin('4', 'IO', -2.54), pin('5', 'IO', -5.08)));
    assert.deepEqual(rolesOf(autoPartsOf(read('CHIP', book))).map((one) => one.replace(/P\d+$/, 'P')), ['1:VCC', '2:GND', '4:P', '5:P']);
  });

  test('同じ場所に重なったピンは、同じネットにする', () => {
    const book = symbols('CHIP', unit('CHIP', 1, pin('1', 'OUT', 0), pin('2', 'OUT', 0), pin('3', 'IN', 2.54)));
    const roles = new Map(rolesOf(autoPartsOf(read('CHIP', book))).map((one) => one.split(':')));
    assert.equal(roles.get('1'), roles.get('2'));
    assert.notEqual(roles.get('1'), roles.get('3'));
  });

  test('大きい部品は何枚かに分け、どのピンもちょうど 1 度つなぐ', () => {
    const numbers = Array.from({ length: 10 }, (_, index) => String(index + 1));
    const book = symbols('BIG', unit('BIG', 1, ...numbers.map((number) => pin(number, `IO${number}`, Number(number) * 2.54))));
    const parts = autoPartsOf(read('BIG', book), 4);
    assert.equal(parts.length, 3);
    assert.deepEqual(rolesOf(parts).map((one) => one.split(':')[0]), numbers);
  });

  test('つなぐピンが無い記号には、図を作らない', () => {
    assert.deepEqual(autoPartsOf(read('NONE', symbols('NONE', unit('NONE', 1, pin('1', 'NC', 0, { kind: 'no_connect' }))))), []);
  });

  test('分けた図も、描いてつながる', () => {
    const book = symbols('TWO', ...[1, 2].map((at) => unit('TWO', at, pin(String(at * 2 - 1), 'A', 0), pin(String(at * 2), 'B', 0, { x: 5.08 }))));
    const parts = autoPartsOf(read('TWO', book), 2);
    assert.equal(parts.length, 2);
    for (const part of parts) assert.deepEqual(judge('Test/TWO', part, book).findings, []);
  });
});

describe('KiCad に渡す図面', () => {
  test('束ねた番号 (`[1,3-4]`) を、KiCad と同じく 1 つずつに開いて比べる', () => {
    const figure = { circuit: { nets: new Map([['[1,3-4]', 'A'], ['2', null]]) }, parts: [{ id: 'R1', nets: ['A', 'GND'] }] };
    assert.deepEqual(wantedOf(figure, 2), ['R201.1 U201.1 U201.3 U201.4', 'R201.2']);
  });

  // 電源の記号は、値がネットの名前になる。同じ値だと、同じ図面の隣の回路とつながる。
  test('部品の値も、回路ごとに違う名前にする', () => {
    const book = symbols('+5V', unit('+5V', 1, pin('1', '+5V', 0, { kind: 'power_in' })));
    const [part] = autoPartsOf(read('+5V', book));
    const figure = judge('power/+5V', part, book);
    const around = Object.fromEntries([['Device', 'R'], ['Connector', 'TestPoint'], ['power', 'PWR_FLAG']].map(([library, name]) => [library, symbols(name, unit(name, 1, pin('1', '', 0)))]));
    const text = sheetOf([figure, figure], (library) => new Map([...around[library], ...book]));
    for (const name of ['U101', 'U201']) assert.ok(text.includes(`(property "Value" "${name}"`), name);
  });
});

describe('既知の表との比べ方', () => {
  const known = { role: { 'A/x': 1 }, erc: { 'A/x': 2 } };
  const staleOf = (isAsked) => compare([{ ref: 'A/x', findings: [{ check: 'role', count: 1 }] }], known, { isPartial: true, checks: withKicad({ role: '' }, isAsked) }).stale;

  test('KiCad に渡さなかったときは、KiCad の指摘が減ったと言わない', () => {
    assert.deepEqual(staleOf(false), []);
    assert.deepEqual(staleOf(true).map(({ check }) => check), ['erc']);
  });
});

describe('並びの図を書き写した表', () => {
  test('1 番から順に番号を付け、名前の違うピンだけを読み替える', () => {
    const { pins, kicad } = dip('試験', 'A Y GND', '. Q .');
    assert.deepEqual([pins, kicad], ['1:A 2:Y 3:GND', { Y: 'Q' }]);
    assert.throws(() => dip('試験', 'A Y GND', '. Q'), /名前の数/);
  });

  test('IEEE 形の記号は、同じ品の並びを使う', () => {
    const [ref, part] = Object.entries(ieeeOf(PARTS))[0];
    assert.equal(ref, '74xx_IEEE/7400');
    assert.equal(part.pins, PARTS['74xx/7400'].pins);
    assert.match(part.source, /と同じ品/);
  });
});
