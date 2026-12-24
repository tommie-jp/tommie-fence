// kicad:circuits の、比べ方そのものの試験。**わざと間違えた回路が不合格になる**ことを見る。書庫は読まない (記号は手で書いた物)。
import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { testWasm } from '../../packages/fence-sim/src/engines/testing.ts';
import { compute } from './compute.mjs';
import { figureOf, judge, netTroubles } from './judge.mjs';
import { netlistTroubles, netsOf, sheetOf, sheetsOf } from './kicad.mjs';
import { railOf, voltsOf } from './kinds.mjs';
import { fan, titleOf } from './layout.mjs';
import { FAMILIES } from './families.mjs';
import { BUNDLED, IEEE, PARTS, TOP } from './parts.mjs';
import { roleTroubles, rolesOf } from './roles.mjs';

const pin = (number, name, x, y, angle) => `(pin passive line (at ${x} ${y} ${angle}) (length 2.54) (name "${name}") (number "${number}"))`;
const symbol = (name, words, ...pins) => new Map([[name, `(kicad_symbol_lib (symbol "${name}" (property "Description" "${words}") (symbol "${name}_1_1" (rectangle (start -2.54 2.54) (end 2.54 -2.54)) ${pins.join(' ')})))`]]);
const LED = symbol('LED', 'Light emitting diode', pin('1', 'K', -5.08, 0, 0), pin('2', 'A', 5.08, 0, 180));
const FET = symbol('AO3400A', 'N-Channel MOSFET', pin('1', 'G', -5.08, 0, 0), pin('2', 'S', 0, -5.08, 90), pin('3', 'D', 0, 5.08, 270));
/** つながりを 2 本だけ入れ替える。 */
const swap = (a, b) => (nets) => new Map([...nets].map(([number, net]) => [number, number === a ? nets.get(b) : number === b ? nets.get(a) : net]));
const checksOf = ({ findings }) => findings.map(({ check }) => check);

const engine = testWasm();
after(() => engine.dispose());

describe('つながりを見る', () => {
  test('正しい回路には、何も言わない', () => {
    assert.deepEqual(judge('Device/LED', PARTS['Device/LED'], LED).findings, []);
    assert.deepEqual(judge('Transistor_FET/AO3400A', PARTS['Transistor_FET/AO3400A'], FET).findings, []);
  });

  test('D と S、A と K を入れ替えて描くと、不合格になる', () => {
    assert.ok(checksOf(judge('Transistor_FET/AO3400A', PARTS['Transistor_FET/AO3400A'], FET, { change: swap('2', '3') })).includes('net'));
    assert.ok(checksOf(judge('Device/LED', PARTS['Device/LED'], LED, { change: swap('1', '2') })).includes('net'));
  });

  test('記号の側のピンの番号が資料と違えば、不合格になる', () => {
    const wrong = symbol('AO3400A', 'N-Channel MOSFET', pin('1', 'G', -5.08, 0, 0), pin('2', 'D', 0, -5.08, 90), pin('3', 'S', 0, 5.08, 270));
    assert.ok(checksOf(judge('Transistor_FET/AO3400A', PARTS['Transistor_FET/AO3400A'], wrong)).includes('role'));
  });

  // 1.27 mm 刻みのピンは、番地の小数 2 桁に載らない。折れる線 (`-|`) でつなぐ。
  test('1.27 mm 刻みに並んだピンにも、線がつながる', () => {
    const fine = symbol('FINE', '', ...[0, 1, 2, 3].map((at) => pin(String(at + 1), `P${at}`, -5.08, 1.27 * at, 0)));
    const { findings, source } = judge('Test/FINE', { kind: 'box', pins: '1:P0 2:P1 3:P2 4:P3', source: '試験' }, fine);
    assert.deepEqual(findings, []);
    assert.match(source, /-\|/);
  });

  test('使わないピン (NC) には線を引かず、記号に無くても言わない', () => {
    const part = { kind: 'box', pins: '1:A 2:NC 3:NC', source: '試験' };
    const { findings, source } = judge('Test/SPARE', part, symbol('SPARE', '', pin('1', 'A', -5.08, 0, 0), pin('2', 'NC', 5.08, 0, 180)));
    assert.deepEqual(findings, []);
    assert.doesNotMatch(source, /U1\.(2|NC)/);
  });

  test('混ざったネット・切れたネットを言う', () => {
    const wanted = new Map([['A', ['R1.1', 'U1.1']], ['B', ['R1.2', 'U1.2']]]);
    assert.deepEqual(netTroubles(wanted, [{ refs: ['U1.1', 'R1.1', 'A'] }, { refs: ['R1.2', 'U1.2'] }]), []);
    assert.equal(netTroubles(wanted, [{ refs: ['R1.1', 'U1.1', 'R1.2', 'U1.2'] }]).length, 3);
    assert.equal(netTroubles(wanted, [{ refs: ['R1.1'] }, { refs: ['U1.1'] }, { refs: ['R1.2', 'U1.2'] }]).length, 3);
  });
});

describe('計算した数を見る', () => {
  const run = (ref, symbols, options) => compute(figureOf(ref, PARTS[ref], symbols, options), PARTS[ref], engine);

  test('正しい LED の回路は、手計算とも、今までの記号の図とも合う', async () => {
    const { isComputed, numbers, findings } = await run('Device/LED', LED);
    assert.deepEqual(findings, []);
    assert.ok(isComputed && numbers > 0);
  });

  test('LED を逆に付けると、手計算とも、今までの記号の図とも違うと言う', async () => {
    assert.deepEqual(checksOf(await run('Device/LED', LED, { change: swap('1', '2') })), ['hand', 'twin']);
  });

  test('FET のゲートとドレインを入れ替えると、違うと言う', async () => {
    assert.ok(checksOf(await run('Transistor_FET/AO3400A', FET, { change: swap('1', '3') })).includes('twin'));
  });

  test('モデルの無い部品は、断れば合格', async () => {
    const tvs = symbol('D_TVS', 'Bidirectional TVS', pin('1', 'A1', -5.08, 0, 0), pin('2', 'A2', 5.08, 0, 180));
    const { isComputed, findings } = await run('Device/D_TVS', tvs);
    assert.deepEqual([isComputed, findings], [false, []]);
  });
});

describe('KiCad とのやりとり', () => {
  const NET = '(export (nets (net (code "1") (name "/N1_A") (node (ref "U101") (pin "2") (pintype "passive")) (node (ref "R101")\n(pin "1")) (node (ref "TP100") (pin "1")))\n(net (code "2") (name "unconnected-(U101-NC-Pad4)") (node (ref "U101") (pin "4")))))';

  test('ネットリストから、端子の印と、つながない印のピンを除いて読む', () => {
    assert.deepEqual(netsOf(NET), ['R101.1 U101.2']);
  });

  test('違うネットを両方の向きで言う', () => {
    assert.deepEqual(netlistTroubles(['A B'], ['A B']), []);
    assert.equal(netlistTroubles(['A B C'], ['A B', 'C']).length, 3);
  });

  test('図面には、記号の字と、回路ごとに違う名前を書く', () => {
    const [body, flag, point] = ['R', 'PWR_FLAG', 'TestPoint'].map((name) => symbol(name, '', pin('1', '', 0, 3.81, 270), pin('2', '', 0, -3.81, 90)));
    const libraries = { Device: new Map([...body, ...LED]), power: flag, Connector: point };
    const figure = figureOf('Device/LED', PARTS['Device/LED'], LED);
    const text = sheetOf([figure, figure], (library) => libraries[library]);
    for (const name of ['U101', 'U201', 'R101', 'R201', 'N1_LED', 'N2_LED']) assert.ok(text.includes(`"${name}"`), name);
  });
});

describe('役割の読み替え', () => {
  const gate = (...kinds) => ({ units: 1, pins: kinds.map((electrical, index) => ({ number: String(index + 1), name: '', electrical, unit: 1 })) });

  test('別の型番のカードから役割を取り、名前を回路ごとの番号に直す', () => {
    const { roles, source } = rolesOf('4xxx/4011', PARTS['4xxx/4011']);
    assert.deepEqual([roles.get('3'), roles.get('4'), roles.get('14')], ['1Y', '2Y', 'VDD']);
    assert.match(source, /CD4011B/);
  });

  test('名前の無いピンは、入力と出力の取り違えを言う', () => {
    const roles = new Map([['1', '1A'], ['2', '1B'], ['3', '1Y']]);
    assert.deepEqual(roleTroubles(roles, gate('input', 'input', 'output'), { kind: 'box' }), []);
    assert.equal(roleTroubles(roles, gate('input', 'output', 'input'), { kind: 'box' }).length, 2);
  });
});

describe('置き方と表', () => {
  test('図面は、ピンの数で分ける。順は変えず、1 つも落とさない', () => {
    const figures = [3, 3, 9, 2].map((count) => ({ circuit: { nets: new Map(Array.from({ length: count }, (_, at) => [String(at), 'A'])) }, parts: [] }));
    const sheets = sheetsOf(figures, 6);
    assert.deepEqual(sheets.map((some) => some.length), [2, 1, 1]);
    assert.deepEqual(sheets.flat(), figures);
    assert.deepEqual(sheetsOf([]), []);
  });

  test('長い名前の部品の題は、フェンスの上限で切る', () => {
    assert.equal(titleOf('x'.repeat(80)).length, 60);
  });

  test('外へ広げた線は、段が違い、曲げる列も重ならない', () => {
    const { rows, lanes } = fan([0, 0.25, 0.5, 0.75]);
    assert.equal(new Set(rows).size, 4);
    // 上へ寄せる線は下のピンほど外、下へ寄せる線は上のピンほど外で曲げる。
    assert.ok(lanes[0] < lanes[1] && lanes[2] > lanes[3]);
  });

  test('電源のネットの名前と電圧は、行き来できる', () => {
    for (const volts of [5, 12, -12, 3.3, 1.1]) assert.equal(voltsOf(railOf(volts)), volts);
    assert.equal(voltsOf('OUT'), null);
  });

  test('部品は、上位 100 個と、それに無い内蔵の記号と、系列と、IEEE 形の記号。どれも重ならない', () => {
    assert.equal(Object.keys(TOP).length, 100);
    assert.equal(Object.keys(PARTS).length, [TOP, BUNDLED, FAMILIES, IEEE].reduce((sum, some) => sum + Object.keys(some).length, 0));
  });
});
