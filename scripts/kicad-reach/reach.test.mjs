// kicad:reach の判定の試験。ライブラリも道具も使わず、記号は手で書いた物、道具の答えは手で作った物にする
// (KiCad 由来の字は入れない)。
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { HOSTS, answerOf, numbersOf, reach, reachAbsent, sourceOf, verdictOf } from './reach.mjs';

const pin = (number, name = '') => `(pin input line (at -7.62 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
const BODY = '(rectangle (start -5.08 7.62) (end 5.08 -7.62) (stroke (width 0.254) (type default)) (fill (type background)))';
const file = (...rows) => `(kicad_symbol_lib ${rows.join(' ')})`;
const symbol = (name, ...rows) => `(symbol "${name}" (symbol "${name}_1_1" ${rows.join(' ')}))`;
/** ピン 2 本の記号 `X1` と、ピンの無い記号 `LOGO`。 */
const SYMBOLS = new Map([['X1', file(symbol('X1', BODY, pin('1', 'IN'), pin('2', 'OUT')))], ['LOGO', file(symbol('LOGO', BODY))]]);

/** `fence_check` の答え。`pins` は `[呼び名, 番号]` (番号がそのまま呼び名なら番号は null)。 */
const drawn = (...pins) => ({ structuredContent: { ok: true, notes: [], figures: [{ ok: true, errors: [], pins: [{ part: 'U1', pins: pins.map(([name, number]) => ({ name, number })) }] }] } });
const refused = (message, notes = []) => ({ structuredContent: { ok: false, notes, figures: [{ ok: false, errors: [`circuit: 2 行目: ${message}\n      U1: kicad 5,5 My/X1\n      ^^`], pins: [] }] } });
const found = ({ findings }) => findings.map(({ check }) => check);
const ABSENT = 'kicad の記号 My/X1 は内蔵にも手元の写しにもありません';

describe('道具の答えの読み方', () => {
  test('図になったら、ピンの番号 (無ければ呼び名) を取る', () => {
    assert.deepEqual(answerOf(drawn(['IN', '1'], ['2', null]).structuredContent), { kind: 'drawn', numbers: ['1', '2'] });
  });

  test('断りは 1 行めだけを取り、書かれた行と印は落とす', () => {
    assert.deepEqual(answerOf(refused(ABSENT).structuredContent), { kind: 'refused', said: ABSENT });
  });

  test('ユニットを選べと言われたら units', () => {
    assert.equal(answerOf(refused('My/X1 は 2 つのユニットに分かれた記号です。ID の末尾の大文字でユニットを選びます').structuredContent).kind, 'units');
  });

  test('図の無い答えは failed', () => {
    assert.equal(answerOf({ figures: [] }).kind, 'failed');
    assert.equal(answerOf(undefined).kind, 'failed');
  });
});

describe('記号 1 つを名前だけで頼む', () => {
  test('道具に渡すのは名前の 1 行だけ (記号の字は渡さない)', async () => {
    const asked = [];
    const result = await reach('My/X1', SYMBOLS, async (args) => {
      asked.push(args);
      return drawn(['IN', '1'], ['OUT', '2']);
    });

    assert.deepEqual(asked, [{ kind: 'circuit', source: sourceOf('U1', 'My/X1') }]);
    assert.equal(sourceOf('U1', 'My/X1'), 'parts:\n  U1: kicad 5,5 My/X1\n');
    assert.deepEqual({ asked: result.asked, drawn: result.drawn, found: found(result) }, { asked: 1, drawn: 1, found: [] });
  });

  test('断られたら refused (宿主が記号を引けないと、ここに出る)', async () => {
    const result = await reach('My/X1', SYMBOLS, async () => refused(ABSENT));

    assert.deepEqual(found(result), ['refused']);
    assert.equal(result.drawn, 0);
    assert.equal(result.findings[0].detail, ABSENT);
  });

  test('ユニットを選べと言われたら、1 つ目のユニットで頼み直す', async () => {
    const ids = [];
    const result = await reach('My/X1', SYMBOLS, async ({ source }) => {
      ids.push(/ {2}(\w+):/.exec(source)[1]);
      return ids.length === 1 ? refused('My/X1 は 2 つのユニットに分かれた記号です') : drawn(['IN', '1'], ['OUT', '2']);
    });

    assert.deepEqual(ids, ['U1', 'U1A']);
    assert.deepEqual({ asked: result.asked, found: found(result) }, { asked: 2, found: [] });
  });

  test('図になっても、ピンの番号が書庫の記号と違えば wrong', async () => {
    const result = await reach('My/X1', SYMBOLS, async () => drawn(['IN', '1'], ['OUT', '2'], ['NC', '3']));

    assert.deepEqual(found(result), ['wrong']);
    assert.match(result.findings[0].detail, /書庫 1 2 \/ 図 1 2 3/);
  });

  test('読み手が断る記号 (ピンが無い) が図になったら wrong', async () => {
    assert.equal(numbersOf('LOGO', SYMBOLS), null);
    assert.deepEqual(found(await reach('My/LOGO', SYMBOLS, async () => drawn(['IN', '1']))), ['wrong']);
  });

  test('道具が投げたら failed (調べ残しを、描けたことにしない)', async () => {
    const result = await reach('My/X1', SYMBOLS, async () => {
      throw new Error('倒れた');
    });

    assert.deepEqual(found(result), ['failed']);
    assert.match(result.findings[0].detail, /倒れた/);
  });

  test('索引の無い手元版は、断りに索引の作り方が無ければ unguided', async () => {
    const { guide } = HOSTS.bare;
    const guided = await reach('My/X1', SYMBOLS, async () => refused(ABSENT, [`お知らせ: 索引がまだありません。${guide} で作ります`]), { guide });
    const bare = await reach('My/X1', SYMBOLS, async () => refused(ABSENT), { guide });

    assert.deepEqual(found(guided), ['refused']);
    assert.deepEqual(found(bare), ['refused', 'unguided']);
  });
});

describe('合否', () => {
  const one = (ref, ...checks) => ({ ref, findings: checks.map((check) => ({ check, count: 1, detail: `${check} の中身`, at: null })) });
  const KNOWN = { refused: { 'My/LOGO': 1 }, overlap: { 'My/X1': 3 } };

  test('断ったのが表の記号だけなら合格', () => {
    const { ok, lines } = verdictOf([one('My/X1'), one('My/LOGO', 'refused')], KNOWN, { host: HOSTS.public });

    assert.equal(ok, true);
    assert.match(lines[0], /合格/);
  });

  test('表に無い記号を断ったら不合格 (公開版が記号を引けない)', () => {
    const { ok, lines } = verdictOf([one('My/X1', 'refused'), one('My/LOGO', 'refused')], KNOWN, { host: HOSTS.public });

    assert.equal(ok, false);
    assert.match(lines.join('\n'), /refused My\/X1: refused の中身/);
    assert.match(lines.at(-1), /不合格 1 件・.*図になった記号 0 個/);
  });

  test('表にある記号が図になったら不合格 (kicad:sweep の表と合わない)', () => {
    const { ok, lines } = verdictOf([one('My/X1'), one('My/LOGO')], KNOWN, { host: HOSTS.public });

    assert.equal(ok, false);
    assert.match(lines.join('\n'), /断るはずの記号が図になった: My\/LOGO/);
  });

  test('wrong と failed は 1 件でも不合格', () => {
    for (const check of ['wrong', 'failed']) assert.equal(verdictOf([one('My/X1', check), one('My/LOGO', 'refused')], KNOWN, { host: HOSTS.public }).ok, false, check);
  });

  test('一部だけを回したときは、回していない記号のことを言わない', () => {
    assert.equal(verdictOf([one('My/X1')], KNOWN, { host: HOSTS.public, isPartial: true }).ok, true);
    assert.equal(verdictOf([one('My/X1')], KNOWN, { host: HOSTS.public }).ok, false);
  });

  test('索引の無い手元版は、断るのは合格で、索引の作り方を言わない断りだけが不合格', () => {
    assert.equal(verdictOf([one('My/X1', 'refused'), one('My/LOGO', 'refused')], KNOWN, { host: HOSTS.bare }).ok, true);
    assert.equal(verdictOf([one('My/X1', 'refused', 'unguided')], KNOWN, { host: HOSTS.bare }).ok, false);
  });

  test('並べる行は shown 個までで、残りは数で言う', () => {
    const many = Array.from({ length: 5 }, (_, at) => one(`My/R${at}`, 'refused'));
    const { lines } = verdictOf([...many, one('My/LOGO', 'refused')], KNOWN, { host: HOSTS.public, shown: 2 });

    assert.equal(lines.filter((line) => line.startsWith('  refused')).length, 2);
    assert.ok(lines.includes('  ほか 3 件'));
  });
});

describe('断り方', () => {
  test('描けない記号に「手元に写すと描けます」と勧めたら misled。描ける記号を引けないときは refused だけ', async () => {
    const vendor = `${ABSENT}。手元 (.tommie-fence/kicad/) に写すと描けます`;
    assert.deepEqual(found(await reach('My/LOGO', SYMBOLS, async () => refused(vendor))), ['refused', 'misled']);
    assert.deepEqual(found(await reach('My/X1', SYMBOLS, async () => refused(vendor))), ['refused']);
  });

  test('書庫に無い名前は、断って探し直すように言えばよい', async () => {
    assert.deepEqual(found(await reachAbsent('Device/CP', async () => refused(ABSENT, ['お知らせ: 無い名前です。fence_parts で探し直します']))), []);
    assert.deepEqual(found(await reachAbsent('Device/CP', async () => refused(ABSENT))), ['unguided']);
    assert.deepEqual(found(await reachAbsent('Device/CP', async () => drawn(['1', null]))), ['wrong']);
  });
});
