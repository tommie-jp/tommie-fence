// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { layDom, nextFrame } from './domFixture.ts';
import type { Posted } from './domFixture.ts';
import { panelHtml } from '../panelHtml.ts';

/** 部品の検索欄から KiCad の記号を探す。索引はホストが持つので、ここは送る物と出す物だけを見る。 */

const PALETTE = '<input type="search" class="cf-search" placeholder="もとの案内">'
  + '<ul class="cf-types"><li><button class="cf-pick" data-type="resistor" data-find="resistor 抵抗"></button></li></ul>'
  + '<p class="cf-symbols-said" hidden></p><ul class="cf-symbols" hidden></ul>';

let posted: Posted[];

const open = async (findsSymbols: boolean): Promise<void> => {
  const whole = panelHtml({
    cspSource: 'x:', nonce: 'n', scriptUri: 'map.js', undo: 'own', findsSymbols,
    view: {
      html: '<svg></svg>', picker: '', issues: '',
      chrome: { palette: PALETTE, typeNames: '', colorNames: '', swatches: '', foldsWire: false, fine: null, fineFor: 'all' },
    },
  });
  ({ posted } = layDom(whole.slice(whole.indexOf('<body'), whole.lastIndexOf('</body>')).replace(/^<body[^>]*>/, '')));
  vi.resetModules();
  await import('./map.ts');
  await nextFrame();
  posted.length = 0;
};

const box = (): HTMLInputElement => document.querySelector('.cf-search') as HTMLInputElement;
const type = (text: string): void => {
  box().value = text;
  box().dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(300);
};
const come = (data: unknown): void => { window.dispatchEvent(new MessageEvent('message', { data })); };
const asked = (): readonly unknown[] => posted.filter((one) => one.kind === 'findSymbols').map((one) => one['text']);
const refs = (): readonly (string | null)[] => [...document.querySelectorAll('.cf-symbols strong')].map((one) => one.textContent);
const FOUND = { kind: 'symbols', query: '358', said: '2 個', hits: [{ ref: 'A/LM358', about: '<b>説明</b>' }, { ref: 'A/LM2904', about: '' }] };

beforeEach(async () => {
  await open(true);
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); });

test('2 字から訊き、打っている途中では訊かない', () => {
  type('3');
  box().value = '35';
  box().dispatchEvent(new Event('input', { bubbles: true }));
  type('358');
  expect(asked()).toEqual(['358']);
  expect(box().placeholder).toContain('KiCad');
});

test('答えを一覧に出し、外から来た字は markup にしない。前の言葉への答えは捨てる', () => {
  type('358');
  come({ ...FOUND, query: '35' });
  expect(refs()).toEqual([]);
  come(FOUND);
  expect(refs()).toEqual(['A/LM358', 'A/LM2904']);
  expect(document.querySelector('.cf-symbols b')).toBeNull();
  type('');
  expect((document.querySelector('.cf-symbols') as HTMLElement).hidden).toBe(true);
});

test('押すとホストに形を頼み、届いてから持つ', () => {
  type('358');
  come(FOUND);
  document.querySelector('.cf-symbols strong')?.dispatchEvent(new Event('click', { bubbles: true }));
  expect(posted.at(-1)).toMatchObject({ kind: 'takeSymbol', text: 'A/LM358' });
  expect(document.body.dataset['tool']).not.toBe('place');
  come({ kind: 'symbolTaken', ref: 'A/LM358' });
  expect(document.querySelector('.cf-status')?.textContent).toContain('kicad A/LM358 を置きます');
});

test('当たる種類が無ければ、Enter で先頭の記号を選ぶ', () => {
  type('358');
  come(FOUND);
  box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(posted.at(-1)).toMatchObject({ kind: 'takeSymbol', text: 'A/LM358' });
});

test('探せないホストでは訊かず、案内も変えない', async () => {
  vi.useRealTimers();
  await open(false);
  vi.useFakeTimers();
  type('358');
  expect(asked()).toEqual([]);
  expect(box().placeholder).toBe('もとの案内');
});
