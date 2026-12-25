import { describe, expect, it } from 'vitest';
import { findExample, searchExamples } from './exampleSearch.ts';
import type { LibraryExample } from './library.ts';

const example = (name: string, title: string, body: readonly string[]): LibraryExample => ({ name, title, figures: 1, text: [`# ${title}`, '', ...body].join('\n') });
const figure = (...lines: string[]): string[] => ['```circuit', 'parts:', ...lines.map((line) => `  ${line}`), '```'];

const LED = example('00-led', 'LED と抵抗', figure('R1: resistor 1,1 3,1 330', 'D1: led 3,1 3,3 red'));
const SWITCH = example('06-switches', '押すと点く回路', ['スイッチの話。', ...figure('S1: button 1,1 3,1', 'D1: led 3,1 3,3 red')]);
const PARTS = example('02-parts', '使える部品', ['## 可変コンデンサ', ...figure('VC1: capacitor-var 1,1 1,3'), '## コンデンサ', ...figure('C1: capacitor 1,1 1,3 0.1u')]);
const GALLERY = example('19-gallery-symbols', '部品ギャラリー', figure('D1: led 1,1 1,3', 'R1: resistor 2,1 2,3'));
const ALL = [GALLERY, LED, SWITCH, PARTS].map((one) => ({ kind: 'circuit' as const, example: one }));
const names = (query: string): string[] => searchExamples(ALL, query).found.map(({ example: { name } }) => name);

describe('例を言葉で探す', () => {
  it('2 語以上は、並びも隣り合いも問わず、同じ図に揃っている例を返す', () => {
    expect(names('LED switch')).toEqual(['06-switches']);
    expect(names('switch led')).toEqual(['06-switches']);
  });

  it('見本帳は、回路の例より後に出す', () => {
    expect(names('LED resistor')).toEqual(['00-led', '19-gallery-symbols']);
  });

  it('写せる行 (部品を置いた行) を、字下げのまま添える', () => {
    expect(searchExamples(ALL, 'LED と抵抗').found[0]?.lines).toEqual(['  D1: led 3,1 3,3 red', '  R1: resistor 1,1 3,1 330']);
  });

  it('書いた言葉そのものの図を、それに入る別の種類の図より先に見せる', () => {
    expect(searchExamples(ALL, 'capacitor').found[0]).toMatchObject({ heading: 'コンデンサ', lines: ['  C1: capacitor 1,1 1,3 0.1u'] });
  });

  it('記号や番地は、書いた字のまま探す', () => {
    expect(names('3,1 330')).toEqual(['00-led']);
  });

  it('半分以上の言葉がどこにも無ければ、無いと言い、残りの言葉で当たる例を教える', () => {
    expect(searchExamples(ALL, 'ethernet switch')).toEqual({ found: [], dropped: ['ethernet'], instead: ['06-switches'] });
  });

  it('半分より多く当たれば、外した言葉を添えて返す', () => {
    const { found, dropped } = searchExamples(ALL, 'LED button zigbee');
    expect(found.map(({ example: { name } }) => name)).toEqual(['06-switches']);
    expect(dropped).toEqual(['zigbee']);
  });

  it('有っても無くても同じ言葉だけなら、何も当たらない', () => {
    expect(searchExamples(ALL, '、、').found).toEqual([]);
  });
});

describe('AND を探す', () => {
  const GATES = [example('10-and', '論理積', figure('U1: and 3,3', 'D1: led 5,3 5,5')), example('11-gate', 'ゲートの話', ['ゲートを使う。', ...figure('U1: nor 3,3')]), LED].map((one) => ({ kind: 'circuit' as const, example: one }));
  const found = (query: string): string[] => searchExamples(GATES, query).found.map(({ example: { name } }) => name);
  it('ゲートの名前なら捨てず、つなぎの and なら捨てる', () => {
    expect(found('AND gate')).toEqual(['10-and']);
    expect(found('ANDゲート')).toEqual(['10-and']);
    expect(found('LED and resistor')).toEqual(['00-led']);
  });
});

describe('例を名前で開く', () => {
  const list = [GALLERY, LED, SWITCH, PARTS];
  it.each(['00-led', '00', 'led', '00-led.md', 'examples/00-led.md', '00 LED', 'LED と抵抗', '00-led — LED と抵抗'])('「%s」で 00-led を開く', (name) => {
    expect(findExample(list, name)?.name).toBe('00-led');
  });
  it('空の名前では開かない', () => {
    expect(findExample(list, ' ')).toBeUndefined();
  });
});
