import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fenceNets, grade } from './grade.mjs';

const good = {
  refused: null, want: ['R1.1 R2.1', 'R1.2 R2.2'], got: ['R2.1 R1.1', 'R1.2 R2.2'], isBackSame: true,
  parts: [{ name: 'R1', value: '1k' }, { name: 'R2', value: null }], comps: new Map([['R1', '1k'], ['R2', 'R']]), libs: ['Device:R', 'Device:R'],
};

test('全部合えば 100 点', () => {
  assert.equal(grade(good).score, 100);
});

test('断った図と、KiCad が読めない図は 0 点', () => {
  assert.equal(grade({ ...good, refused: '重なる' }).score, 0);
  assert.equal(grade({ ...good, got: null }).score, 0);
});

test('つながりが違えば、増えても減っても 0 点で「黙って違う」', () => {
  for (const got of [['R1.1 R2.1'], ['R1.1 R2.1', 'R1.2 R2.2', 'R3.1 R3.2'], ['R1.1 R1.2 R2.1 R2.2'], ['R1.1 R2.2', 'R1.2 R2.1']]) {
    const { score, isSilent } = grade({ ...good, got });
    assert.deepEqual([score, isSilent], [0, true], got.join(' | '));
  }
});

test('言ってある隠れた電源のピンは、くらべない', () => {
  assert.equal(grade({ ...good, got: ['R1.1 R2.1 U1.14', 'R1.2 R2.2'], told: ['U1.14'] }).score, 100);
});

test('読み戻しの違い・値の違い・箱の記号は、その分だけ引く', () => {
  assert.equal(grade({ ...good, isBackSame: false }).score, 75);
  assert.equal(grade({ ...good, comps: new Map([['R1', '2k'], ['R2', 'R']]) }).score, 90);
  assert.equal(grade({ ...good, libs: ['Device:R', 'tommie-fence:ic_U1'] }).score, 92.5);
});

test('フェンスのネットを KiCad のピンの番号に直す。印の名前は除き、知らないピンは ? を付けて必ず外れさせる', () => {
  const refs = new Map([['D1', { reference: 'D1', pins: new Map([['1', '2']]) }], ['A.1', { reference: 'A1', pins: new Map([['x', '7']]) }]]);
  assert.deepEqual(fenceNets([{ refs: ['D1.1', 'A.1.x', 'GND'] }], refs), ['A1.7 D1.2']);
  assert.deepEqual(fenceNets([{ refs: ['D1.9', 'D1.1'] }], refs), ['D1.2 D1.?9']);
});
