import { describe, expect, test } from 'vitest';
import { spellPart } from '../write/spellPart.ts';
import { parseCompactPart } from './compact.ts';

const read = (text: string) => {
  const result = parseCompactPart('U1', text, 3);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};
/** 書き方の控え (`@` を書いたか) を除いた中身。 */
const meaning = (text: string) => ({ ...read(text), bareAnchor: undefined });

describe('アンカーの穴 1 つで置く部品の @ は要らない', () => {
  test.each([
    ['dip8 e5 NE555', 'dip8 @ e5 NE555'],
    ['dip8 e5 r180 NE555', 'dip8 @ e5 r180 NE555'],
    ['dip28/wide d10 62256', 'dip28/wide @ d10 62256'],
    ['sip8 a10 105404 blue', 'sip8 @ a10 105404 blue'],
    ['sip3 f35 SFU455B cap=right', 'sip3 @ f35 SFU455B cap=right'],
    ['button e5', 'button @ e5'],
    ['relay f10', 'relay @ f10'],
    ['dip8 e5 l=OLED', 'dip8 @ e5 l=OLED'],
    ['pico2 h5 use=GP0:UART0_TX', 'pico2 @ h5 use=GP0:UART0_TX'],
    ['tang-nano-20k b5 led=0,4 blink=2,3', 'tang-nano-20k @ b5 led=0,4 blink=2,3'],
  ])('%s は %s と同じに読む', (bare, signed) => {
    expect(meaning(bare)).toEqual(meaning(signed));
  });

  test('向きの語は、型番の後ろに書いてもよい', () => {
    expect(meaning('dip8 e5 NE555 r180')).toEqual(meaning('dip8 e5 r180 NE555'));
  });

  test('点の名前でも置ける', () => {
    const result = parseCompactPart('U1', 'dip8 ic NE555', 3, (token) => token === 'ic');
    expect(result.ok && result.value.holes[0]?.addr).toBe('ic');
    expect(result.ok && result.value.label).toBe('NE555');
  });

  test('穴を 2 つ並べたら、2 つめをラベルとして飲み込まない', () => {
    expect(read('button e5 e7').holes).toHaveLength(2);
  });

  test('書き戻しは、書かれたとおり (@ を足しも消しもしない)', () => {
    expect(spellPart(read('dip8 e5 r180 NE555'))).toBe('U1: dip8 e5 r180 NE555');
    expect(spellPart(read('dip8 @ e5 r180 NE555'))).toBe('U1: dip8 @ e5 r180 NE555');
    expect(spellPart(read('pico2 h5 use=GP0:UART0_TX'))).toBe('U1: pico2 h5 use=GP0:UART0_TX');
  });
});
