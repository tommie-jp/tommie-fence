// KiCad の図との突き合わせ (kicad:compare) の、比べ方そのものの試験。KiCad は呼ばない (SVG は手で書いた物)。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { against, drawnOf, pairTexts } from './against.mjs';
import { TURNS } from './checks.mjs';
import { placedAs, sheetOf, shelve, split } from './sheet.mjs';
import { linesOf, offsetsOf, pathLines, strayPoints, textsOf } from './svgShapes.mjs';

const near = (actual, expected) => actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-6, `${actual} ≠ ${expected}`));

describe('SVG を線と字に開く', () => {
  test('M と L は続けて書いた点も読み、Z は始めの点へ戻る', () => {
    assert.deepEqual(pathLines('M 0,0\n1,0 L1 1 0 1Z'), [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]);
  });

  test('弧は書かれた側へふくらむ', () => {
    const [sweep] = pathLines('M0 0 A1 1 0 0 1 2 0');
    const [other] = pathLines('M0 0 A1 1 0 0 0 2 0');
    near(sweep[24], [1, -1]);
    near(other[24], [1, 1]);
    near(sweep.at(-1), [2, 0]);
  });

  test('知らないパスの命令は投げる (黙って落とさない)', () => {
    assert.throws(() => pathLines('M0 0 Q1 1 2 0'), /Q/);
  });

  test('KiCad が線で描いた字は、線に数えない', () => {
    assert.deepEqual(linesOf('<g class="stroked-text"><desc>A</desc><path d="M0 0 L9 9" /></g><rect x="0" y="0" width="2" height="1" rx="0" />'),
      [[[0, 0], [2, 0], [2, 1], [0, 1], [0, 0]]]);
  });

  test('線も塗りも無い図形は数えない (外の g に書かれていても)', () => {
    const rect = (style) => `<rect ${style} x="0" y="0" width="2" height="1" />`;
    assert.equal(linesOf(`<g style="fill:none; stroke:none;">${rect('')}</g>${rect('')}`).length, 1);
    assert.equal(linesOf(rect('style="fill:none; stroke:none;fill:none"')).length, 0);
    assert.equal(linesOf(`<g style="fill:none; stroke:none;">${rect('style="fill:#000000; stroke:none;"')}</g>`).length, 1);
  });

  test('回した字の置き場を、外の g の回転でも字の回転でも同じ所に読む', () => {
    const [outer] = textsOf('<g transform="rotate(-90.0 10 20)">\n<text x="10" y="21" font-size="2" text-anchor="middle">A&amp;B</text></g>', () => 0);
    const [own] = textsOf('<text x="10" y="21" font-size="2" transform="rotate(270 10 20)">A&#38;B</text>', () => 0);
    near([outer.x, outer.y], [11, 20]);
    near([own.x, own.y], [11, 20]);
    assert.deepEqual([outer.text, own.text, outer.isUpright], ['A&B', 'A&B', true]);
  });
});

describe('比べ方', () => {
  const square = [[[0, 0], [10, 0], [10, 4], [0, 4], [0, 0]]];

  test('ずらした同じ図は、ずれを見つけて重なる', () => {
    const moved = square.map((line) => line.map(([x, y]) => [x + 3.2, y - 1.4]));
    near(offsetsOf(moved, square)[0], [-3.2, 1.4]);
    assert.deepEqual(strayPoints(square, square, 0.05), []);
  });

  test('四角を 4 本の線で書いても同じ図、1 辺が無ければ違う図', () => {
    const sides = square[0].slice(1).map((point, index) => [square[0][index], point]);
    assert.deepEqual(strayPoints(square, sides, 0.05), []);
    assert.ok(strayPoints(square, sides.slice(1), 0.05).length > 10);
  });

  test('同じ字は近い組から取り、余りを両方の側で返す', () => {
    const at = (text, x) => ({ text, x, y: 0 });
    const { matched, extra, lost } = pairTexts([at('1', 0), at('1', 10), at('A', 0)], [at('1', 10.1), at('1', 0.1), at('B', 0)]);
    assert.deepEqual(matched.map(([one, other]) => [one.x, other.x]).sort((a, b) => a[0] - b[0]), [[0, 0.1], [10, 10.1]]);
    assert.deepEqual([extra, lost], [[at('A', 0)], [at('B', 0)]]);
  });
});

describe('記号 1 つの突き合わせ', () => {
  const symbols = new Map([['X1', `(kicad_symbol_lib (symbol "X1" (property "Reference" "U" (at 0 0 0)) (property "Value" "X1" (at 0 0 0))
    (symbol "X1_1_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) (pin input line (at -7.62 2.54 0) (length 2.54) (name "IN" (effects (font (size 1.27 1.27)))) (number "1"))
    (pin input line (at -7.62 -2.54 0) (length 2.54) (name "EN" (effects (font (size 1.27 1.27)))) (number "2")))))`]]);
  const text = (x, y, anchor, value) => `<text x="${x}" y="${y}" font-size="1.6933" text-anchor="${anchor}" opacity="0">${value}</text>`;
  /** KiCad の書き出しの形 (頁の隅から 10 mm ずれた、y が下向きの mm)。 */
  const kicad = ({ width = 10.16, second = 12.54, names = ['IN', 'EN'] } = {}) => `<svg><rect x="4.92" y="4.92" width="${width}" height="10.16" rx="0" />
    <path d="M4.92 7.46 L2.38 7.46" />${text(5.43, 8.1, 'start', names[0])}${text(3.65, 7.1, 'middle', '1')}
    <path d="M4.92 ${second} L2.38 ${second}" />${text(5.43, second + 0.64, 'start', names[1])}${text(3.65, second - 0.36, 'middle', '2')}
    ${text(5, 4, 'start', 'U?')}${text(5, 17, 'start', 'X1')}</svg>`;
  const found = (svg) => against('My/X1', symbols, () => (svg === null ? null : { drawn: drawnOf(svg) })).findings.map(({ check }) => check);

  test('同じ図なら何も言わない (名札と型番は数えない)', () => assert.deepEqual(found(kicad()), []));
  test('線の過不足は lost と extra', () => assert.deepEqual(found(kicad({ width: 12.7 })), ['lost', 'extra']));
  test('ピンの位置が違えば線が合わない', () => assert.ok(found(kicad({ second: 10 })).includes('extra')));
  test('名前が入れ替わっていれば place', () => assert.deepEqual(found(kicad({ names: ['EN', 'IN'] })), ['place']));
  test('読む向きにだけずれた字も、寄せが同じなら place', () => assert.deepEqual(found(kicad().replace('x="5.43" y="8.1"', 'x="8.43" y="8.1"')), ['place']));
  test('字が違えば text', () => assert.deepEqual(found(kicad({ names: ['IN', 'OE'] })), ['text']));
  test('KiCad の図が無ければ missing', () => assert.deepEqual(found(null), ['missing']));
});

describe('回路図に並べる', () => {
  const [half, turned] = [12.7, TURNS.find(({ words }) => words === 'r90 mirror')];

  test('こちらの向きを KiCad の書き方に直す (角度は反時計回り、反転は回したあと)', () => {
    assert.deepEqual(TURNS.map((turn) => Object.values(placedAs(turn)).join(' ').trim()),
      ['0', '0 (mirror y)', '270', '90 (mirror y)', '180', '180 (mirror y)', '90', '270 (mirror y)']);
  });

  test('升は重ならず、幅を越えたら次の段へ送る', () => {
    const cells = shelve(Array.from({ length: 5 }, () => ({ reach: 600 })));
    assert.deepEqual(cells.map(({ top }) => top > 0), [false, false, false, true, true]);
    assert.ok(cells.slice(1, 3).every(({ left }, index) => left === cells[index].right));
  });

  test('記号の字を、冊の名前を付けて埋め込む', () => {
    const cells = shelve([{ reach: half, name: 'X1', unit: 2, turn: turned }]);
    const sheet = sheetOf('My', cells, new Map([['X1', '(kicad_symbol_lib (version 1)\n (symbol "X1" (symbol "X1_1_1"))\n)\n']]));
    assert.match(sheet, /\(lib_symbols \(symbol "My:X1" \(symbol "X1_1_1"\)\)\n\)/);
    assert.match(sheet, /\(lib_id "My:X1"\) \(at 12\.70 12\.70 90\) \(mirror y\) \(unit 2\)/);
  });

  test('線と字を升ごとに分け、どの升にも入らない物は投げる', () => {
    const cells = shelve([{ reach: half, name: 'A' }, { reach: half, name: 'B' }]);
    const line = [[30, 5], [31, 5]];
    const parts = split(cells, { lines: [line], texts: [{ text: '1', x: 3, y: 3 }] });
    assert.deepEqual(parts.map(({ drawn }) => [drawn.lines.length, drawn.texts.length]), [[0, 1], [1, 0]]);
    assert.throws(() => split(cells, { lines: [[[5, 90], [6, 90]]], texts: [] }), /どの記号の升にも/);
  });

  test('置いた所が分かっている図は、ずらさずに比べる (図ごとずれていれば見つかる)', () => {
    const symbols = new Map([['X1', '(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (pin input line (at 0 0 0) (length 2.54) (name "") (number "1")))))']]);
    const theirs = (x) => ({ centre: [50, 50], drawn: drawnOf(`<path d="M${x} 50 L${x + 2.54} 50"/><text x="${x + 1.27}" y="49.6" font-size="1.6933" text-anchor="middle">1</text>`) });
    const checks = (x) => against('My/X1', symbols, () => theirs(x)).findings.map(({ check }) => check);
    assert.deepEqual(checks(50), []);
    assert.deepEqual(checks(51), ['lost', 'extra']);
  });
});
