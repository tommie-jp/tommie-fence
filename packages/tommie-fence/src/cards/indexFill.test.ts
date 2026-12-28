import { expect, test, vi } from 'vitest';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadFiller } from 'part-index/node';
import { absentNotes, createDocFill, drawnNotes } from './indexFill.ts';

/** プレビューが訊くたびに本文を読み直さない (文書の版と元の表が同じあいだ)。 */

const filled = { cards: EMPTY_CARD_TABLE, drawn: ['My/TMP1'], failed: [], absent: [], problem: null };

test('文書の版と元の表が同じなら、本文を読まずに前の答えを返す', () => {
  const fill = vi.fn<KicadFiller>(() => filled);
  const text = vi.fn(() => '本文');
  const fills = createDocFill(fill);
  expect(fills.of('a.md', 1, undefined, text)).toBe(filled);
  expect(fills.of('a.md', 1, undefined, text)).toBe(filled);
  expect(text).toHaveBeenCalledTimes(1);
  // 打つと版が上がる。カードを読み直すと元の表が替わる。別の文書は別に覚える。
  fills.of('a.md', 2, undefined, text);
  fills.of('a.md', 2, EMPTY_CARD_TABLE, text);
  fills.of('b.md', 2, EMPTY_CARD_TABLE, text);
  expect(fill).toHaveBeenCalledTimes(4);
});

test('忘れさせたら読み直す', () => {
  const fill = vi.fn<KicadFiller>(() => filled);
  const fills = createDocFill(fill);
  fills.of('a.md', 1, undefined, () => '');
  fills.forget('a.md');
  fills.of('a.md', 1, undefined, () => '');
  fills.clear();
  fills.of('a.md', 1, undefined, () => '');
  expect(fill).toHaveBeenCalledTimes(3);
});

test('読んだ記号は、本文で最初に出る行に言う', () => {
  const text = ['# 題', '```circuit', 'parts:', '  U1: kicad 5,4 My/TMP1', '  U2: kicad 8,4 My/TMP1', '```'].join('\n');
  expect(drawnNotes(text, ['My/TMP1'])).toEqual([{ line: 4, message: expect.stringContaining('My/TMP1 は、この機械の KiCad のライブラリから読みました') }]);
  expect(drawnNotes(text, ['No/Where'])[0]?.line).toBe(1);
});

test('引けない名前は、その行で探し直すように言う', () => {
  const text = '```circuit\nparts:\n  C1: kicad 5,4 Device/CP\n```';
  expect(absentNotes(text, [{ ref: 'Device/CP', error: 'ありません' }])).toEqual([{ line: 3, message: expect.stringMatching(/Device\/CP は、.*引けません \(ありません\).*探し直します/) }]);
});
