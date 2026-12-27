// 結線の試験 (kicad:nets) とフットプリントの突き合わせ (kicad:pads) の、比べ方そのものの試験。書庫は読まない (記号は手で書いた物)。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { batchesOf, shardOf } from './batches.mjs';
import { filesOf, padsOf } from './footprints.mjs';
import { isMatch, matchPads } from './padding.mjs';
import { parseArgs } from './report.mjs';
import { endTroubles, netTroubles, sourceOf, spotOf, wireUp } from './wiring.mjs';

const pin = (number, name, y, x = -5.08) => `(pin passive line (at ${x} ${y} 0) (length 2.54) (name "${name}") (number "${number}"))`;
const symbol = (...pins) => new Map([['X1', `(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (rectangle (start -2.54 5.08) (end 2.54 -5.08)) ${pins.join(' ')})))`]]);

describe('ネットの突き合わせ', () => {
  const pins = [{ write: '1', name: 'GND', spot: 'a' }, { write: '2', name: '2', spot: 'a' }, { write: '3', name: 'IN', spot: 'b' }];
  const net = (...refs) => ({ refs });

  test('同じ場所のピンがつながり、ほかと混ざっていなければ何も言わない', () => {
    assert.deepEqual(netTroubles('U1', pins, [net('R1.1', 'R2.1', 'U1.GND', 'U1.2'), net('R3.1', 'U1.IN')]), []);
  });

  test('割れたネット・混ざったネット・違う呼び名・線の無いネットを言う', () => {
    assert.equal(netTroubles('U1', pins, [net('R1.1', 'U1.GND'), net('R2.1', 'U1.2'), net('R3.1', 'U1.IN')]).length, 2);
    assert.equal(netTroubles('U1', pins, [net('R1.1', 'R2.1', 'R3.1', 'U1.GND', 'U1.2', 'U1.IN')]).length, 3);
    assert.equal(netTroubles('U1', pins, [net('R1.1', 'R2.1', 'U1.GND', 'U1.2'), net('R3.1', 'U1.OUT')]).length, 1);
    assert.deepEqual(netTroubles('U1', pins, [net('R1.1', 'R2.1', 'U1.GND', 'U1.2')]), ['3 の線がネットに無い']);
  });
});

describe('線の端', () => {
  const plain = { rotate: 0, mirror: false };
  const [cx, cy] = spotOf(0, 0, plain);

  test('反転してから時計回りに回す', () => {
    const from = (turn) => spotOf(10.16, 0, turn).map((value, index) => Math.sign(Math.round(value - [cx, cy][index])));
    assert.deepEqual(from(plain), [1, 0]);
    assert.deepEqual(from({ rotate: 90, mirror: false }), [0, 1]);
    assert.deepEqual(from({ rotate: 0, mirror: true }), [-1, 0]);
    assert.deepEqual(from({ rotate: 90, mirror: true }), [0, -1]);
  });

  test('相手の端から出る線が、ピンの結ぶ端に来ていなければ言う', () => {
    const svg = (x) => `<path d="M0 0 L${x} ${cy}" fill="none" stroke="#000"/>`;
    const pins = [{ write: '1', pin: { x: 0, y: 0 } }];
    assert.deepEqual(endTroubles(pins, [[0, 0]], plain, svg(cx)), []);
    assert.deepEqual(endTroubles(pins, [[0, 0]], plain, svg(cx + 1)), ['1']);
  });
});

describe('記号 1 つの結線', () => {
  test('重なったピンも離れたピンも、描いた図と合う', () => {
    const { figures, wires, left, findings } = wireUp('My/X1', symbol(pin('1', 'GND', -2.54), pin('2', 'GND', -2.54), pin('3', 'IN', 2.54)));
    assert.deepEqual({ figures, wires, left, findings }, { figures: 1, wires: 3, left: 0, findings: [] });
  });

  test('1 枚に収まらない数のピンは、図を分けて全部に線を引く', () => {
    const { figures, wires, findings } = wireUp('My/X1', symbol(...Array.from({ length: 200 }, (_, index) => pin(String(index + 1), `P${index + 1}`, index * -2.54))));
    assert.deepEqual({ figures, wires, findings }, { figures: 2, wires: 200, findings: [] });
  });

  test('相手の抵抗の番地は重ならない', () => {
    const { ends } = sourceOf('U1', 'My/X1', '', Array.from({ length: 190 }, () => ({ write: '1' })));
    assert.equal(new Set(ends.map(String)).size, 190);
  });
});

describe('フットプリントのパッド', () => {
  test('番号のあるパッドだけを、引用符の有無によらず読む', () => {
    assert.deepEqual([...padsOf('(footprint "A" (pad "1" smd rect (at 0 0)) (pad A2 thru_hole circle) (pad "" np_thru_hole circle) (pad "1" smd rect))')], ['1', 'A2']);
  });

  test('tar の長い名前 (pax) を読み、次のファイルへ持ち越さない', () => {
    const block = (name, kind, text) => {
      const head = Buffer.alloc(512);
      head.write(name);
      head.write(text.length.toString(8).padStart(11, '0'), 124);
      head.write(kind, 156);
      const body = Buffer.alloc(Math.ceil(text.length / 512) * 512);
      body.write(text);
      return Buffer.concat([head, body]);
    };
    const tar = Buffer.concat([block('g', 'g', '10 a=bcde\n'), block('pax', 'x', '18 path=long/name\n'), block('cut', '0', 'one'), block('dir/b', '0', 'two'), Buffer.alloc(1024)]);
    assert.deepEqual([...filesOf(tar)].map(({ path, bytes }) => [path, bytes.toString()]), [['long/name', 'one'], ['dir/b', 'two']]);
  });

  const part = (numbers, properties) => ({ pins: numbers.map((number) => ({ number })), properties });
  const footprints = new Map([['Lib:DIP-3', new Set(['1', '2', '3'])]]);
  const found = (numbers, properties) => matchPads('My/X1', part(numbers, { Footprint: 'Lib:DIP-3', ...properties }), footprints).findings.map(({ check, count }) => [check, count]);

  test('束ねた番号を開いて比べ、足りないパッド・余るパッドを言う', () => {
    assert.deepEqual(found(['1', '[2,3]'], {}), []);
    assert.deepEqual(found(['1', '4', '5'], {}), [['pin', 2], ['pad', 2]]);
  });

  test('フットプリントの無い記号は比べず、指す先が無ければ言う', () => {
    assert.equal(matchPads('My/X1', part(['1'], {}), footprints), null);
    assert.deepEqual(found(['1'], { Footprint: 'Lib:SO-8' }), [['lost', 1]]);
  });

  test('絞り込みは * と ? だけを読み、冊の名前があれば冊から比べる', () => {
    assert.deepEqual([isMatch('DIP*', 'Lib:DIP-3'), isMatch('dip?3', 'Lib:DIP-3'), isMatch('Lib:DIP*', 'Lib:DIP-3'), isMatch('IP*', 'Lib:DIP-3'), isMatch('DIP.3', 'Lib:DIP-3')], [true, true, true, false, false]);
    assert.deepEqual(found(['1', '2', '3'], { ki_fp_filters: 'SO* QFN*' }), [['filter', 1]]);
  });
});

describe('引数と束', () => {
  test('命令の受けない指定は断る', () => {
    assert.throws(() => parseArgs(['--html=a'], 4, ['update', 'list']), /知らない引数/);
    assert.equal(parseArgs(['--list=a'], 4, ['update', 'list']).list, 'a');
    assert.throws(() => parseArgs(['--list=a'], 4), /知らない引数/);
  });

  test('書庫に無い名前は断る', () => {
    assert.throws(() => batchesOf([{ library: 'My', symbols: symbol() }], ['Mine']), /Mine/);
  });

  const batches = Array.from({ length: 11 }, (_, at) => ({ library: `L${at}`, names: ['a', 'b'] }));
  const refsOf = (some) => some.flatMap(({ library, names }) => names.map((name) => `${library}/${name}`)).sort();

  for (const count of [1, 2, 3, 4, 5]) {
    test(`${count} 組に分けて合わせると、抜けも重なりも無く全数になる`, () => {
      const shards = Array.from({ length: count }, (_, at) => shardOf(batches, { index: at + 1, count }));
      const sizes = shards.map(({ mine }) => mine.length);

      assert.deepEqual(refsOf(shards.flatMap(({ mine }) => mine)), refsOf(batches));
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `束の数の差は 1 まで: ${sizes}`);
      for (const { mine, elsewhere } of shards) assert.deepEqual([...refsOf(mine), ...elsewhere].sort(), refsOf(batches));
    });
  }

  test('分けなければ全部が自分の分', () => {
    assert.deepEqual(shardOf(batches, null), { mine: batches, elsewhere: new Set() });
  });
});
