import { describe, expect, test } from 'vitest';
import { kicadPinIds } from './names.ts';
import type { KicadPin } from './symbol.ts';

/** KiCad のピンの名前 → 図に書ける呼び名 (52 の docs/197 の段 B2)。 */

const pin = (number: string, name: string, more: Partial<KicadPin> = {}): KicadPin => ({
  number, name, nameSize: 1.27, electrical: 'passive', shape: 'line', x: 0, y: Number.parseInt(number, 36), angle: 0, length: 2.54, hidden: false, unit: 1, ...more,
});
const ids = (...pins: KicadPin[]): Record<string, string> => Object.fromEntries(kicadPinIds(pins));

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

  test('確かめてある名前を先に使う', () => {
    expect(Object.fromEntries(kicadPinIds([pin('1', ''), pin('2', '~{Q}')], (one) => (one.number === '1' ? 'OUT' : undefined)))).toEqual({ 1: 'OUT', 2: 'Q' });
  });
});
