import { describe, expect, test } from 'vitest';
import { kicadPinIds, kicadPinNumbers, kicadUnitId, kicadUnitLetters } from './names.ts';
import type { KicadPin } from './symbol.ts';

/** KiCad のピンの名前 → 図に書ける呼び名 (52 の docs/197 の段 B2)。 */

const pin = (number: string, name: string, more: Partial<KicadPin> = {}): KicadPin => ({
  number, name, nameSize: 1.27, electrical: 'passive', shape: 'line', x: 0, y: Number.parseInt(number, 36), angle: 0, length: 2.54, hidden: false, unit: 1, ...more,
});
const byNumber = (named: ReadonlyMap<KicadPin, string>): Record<string, string> => Object.fromEntries([...named].map(([one, name]) => [one.number, name]));
const ids = (...pins: KicadPin[]): Record<string, string> => byNumber(kicadPinIds(pins));

describe('kicadPinNumbers', () => {
  test.each([
    ['7', ['7']], ['A1', ['A1']], ['[1,15,38]', ['1', '15', '38']], ['[1,3-5]', ['1', '3', '4', '5']], ['[A1-A3, B2]', ['A1', 'A2', 'A3', 'B2']],
  ])('%s を 1 つずつの番号に開く', (number, numbers) => {
    expect(kicadPinNumbers(number)).toEqual(numbers);
  });

  test.each(['[]', '[5-3]', '[A1-B3]', '[1-', '[1-999999999]', '[1-200,201-400]'])('開けない・多すぎる %s は書かれたまま', (number) => {
    expect(kicadPinNumbers(number)).toEqual([number]);
  });
});

describe('kicadPinIds', () => {
  test('上線・下付き・コンマ・{slash} を落とす', () => {
    expect(ids(pin('1', '~{RST}'), pin('2', 'V_{CC}'), pin('3', '1,2EN'), pin('4', 'CS{slash}SHDN'))).toEqual({ 1: 'RST', 2: 'VCC', 3: '12EN', 4: 'CS/SHDN' });
  });

  test('上線を落とすと同じになる名前だけ / を付ける', () => {
    expect(ids(pin('5', 'Q'), pin('6', '~{Q}'), pin('1', '~{CLR}'))).toEqual({ 5: 'Q', 6: '/Q', 1: 'CLR' });
  });

  test('離れた同名は番号を付け、電源と GND は番号だけで指す', () => {
    expect(ids(pin('1', 'IN'), pin('4', 'IN'), pin('2', 'GND'), pin('3', 'GND'))).toEqual({ 1: 'IN1', 4: 'IN4' });
  });

  test('同じ場所に重ねたピンは、見えている 1 本が名前を持つ', () => {
    expect(ids(pin('3', 'GND', { x: 0, y: 0, hidden: true }), pin('4', 'GND', { x: 0, y: 0 }))).toEqual({ 4: 'GND' });
  });

  test.each([['空', ''], ['数字だけ', '0'], ['使えない字', 'ALERT#'], ['別のピンの番号と同じ', 'B2']])('%s の名前は番号に任せる', (_why, name) => {
    expect(ids(pin('A1', name), pin('B2', 'OK'))).toEqual({ B2: 'OK' });
  });

  test('番号を付けた名前が別のピンの名前と重なるなら、番号に任せる', () => {
    expect(ids(pin('1', 'IN'), pin('4', 'IN'), pin('5', 'IN1'))).toEqual({ 4: 'IN4', 5: 'IN1' });
  });

  test('束ねた番号は、開いた番号とも名前を比べ、名前には先頭の番号を付ける', () => {
    expect(ids(pin('[A1,B2]', 'IN'), pin('C1', 'IN', { y: 99 }), pin('C2', 'B2'))).toEqual({ '[A1,B2]': 'INA1', C1: 'INC1' });
  });

  test('同じ番号が離れて 2 本あるピンは、それぞれの名前を持つ', () => {
    const [first, second] = [pin('6', 'Y4'), pin('6', '~{P1}', { y: 99 })];
    expect(kicadPinIds([first, second])).toEqual(new Map([[first, 'Y4'], [second, 'P1']]));
  });

  test('同じ番号で同じ名前の 2 本は、番号を付けても分かれないので先の 1 本だけが名前を持つ', () => {
    const [first, second] = [pin('6', 'IN'), pin('6', 'IN', { y: 99 })];
    expect(kicadPinIds([first, second])).toEqual(new Map([[first, 'IN6']]));
  });

  test('同じ番号・同じ名前の 2 本では、隠れたピンが先に並んでいても、見えているほうが名前を持つ', () => {
    const [hidden, shown] = [pin('6', 'IN', { hidden: true }), pin('6', 'IN', { y: 99 })];
    expect(kicadPinIds([hidden, shown])).toEqual(new Map([[shown, 'IN6']]));
  });

  test('確かめてある名前を先に使う', () => {
    expect(byNumber(kicadPinIds([pin('1', ''), pin('2', '~{Q}')], (one) => (one.number === '1' ? 'OUT' : undefined)))).toEqual({ 1: 'OUT', 2: 'Q' });
  });
});

describe('ユニットの字', () => {
  test.each([[1, 'A'], [26, 'Z'], [27, 'AA'], [28, 'AB'], [52, 'AZ'], [53, 'BA']])('%i 個目は %s で、読み戻せる', (unit, letters) => {
    expect(kicadUnitLetters(unit)).toBe(letters);
    expect(kicadUnitId(`U1${letters}`)).toEqual({ base: 'U1', letters, unit });
  });

  test.each(['U1', 'GATEA', 'U1a', 'U1AAA'])('%s はユニットの字を持たない', (id) => {
    expect(kicadUnitId(id)).toBeNull();
  });
});
