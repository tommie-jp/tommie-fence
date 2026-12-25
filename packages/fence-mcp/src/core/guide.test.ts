import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectLibrary } from '../host/library.ts';
import { examples } from './examples.ts';
import { guide } from './guide.ts';
import { InputError } from './input.ts';
import { KINDS } from './kinds.ts';
import { LIMITS } from './limits.ts';

/** 手引きと例は、リポジトリの実物で試す (束ねるときに集めるのと同じ関数)。 */
const library = collectLibrary(fileURLToPath(new URL('../../../..', import.meta.url)));

describe('fence_guide', () => {
  it('種類を言わなければ、9 種類と進め方を返す', () => {
    const text = guide(library, {}, { engine: { name: 'process', version: '44.2' } });
    expect(text).toContain('計算 (fence_simulate) に使う ngspice の版: 44.2 (機械に入れた ngspice)');
    expect(guide(library, {}, { engine: { name: 'wasm', version: '45.2' } })).toContain('45.2 (束に入れた WebAssembly 版)');
    expect(guide(library, {}, { engine: null })).toContain('7. 回路図の利得・動作点・波形が要るときは fence_simulate');
    // 計算の道具を出していないサーバーでは、無い道具を勧めない。
    expect(guide(library, {})).not.toContain('fence_simulate');
    for (const kind of KINDS) expect(text).toContain(`- ${kind} — `);
    expect(text).toContain('fence_check');
  });

  it.each(KINDS)('%s: 既定の手引きは上限に収まる (長ければ目次)', (kind) => {
    const text = guide(library, { kind });
    expect(text.startsWith(`[${kind} / `)).toBe(true);
    // 目次は見出しの数だけ伸びる。本文の上限の 2 倍を越えたら、目次として長すぎる。
    expect(text.length).toBeLessThan(LIMITS.guideChars * 2);
  });

  it.each(KINDS.filter((kind) => kind !== 'circuit' && kind !== 'breadboard' && kind !== 'perfboard'))('%s: 既定の手引きは早見表', (kind) => {
    expect(guide(library, { kind })).toContain(' / cheatsheet]');
  });

  it.each(['circuit', 'breadboard', 'perfboard'] as const)('%s: 既定の手引きは、丸ごと読める「はじめの 1 枚」', (kind) => {
    const text = guide(library, { kind });
    expect(text.startsWith(`[${kind} / quickstart]`)).toBe(true);
    expect(text).not.toContain('目次');
    expect(text).toContain('doc に ');
    expect(text.length).toBeLessThan(4000);
  });

  it('見出しだけを言われたら、はじめの 1 枚より先に早見表を探す', () => {
    expect(guide(library, { kind: 'circuit', section: '番地' })).toContain('[circuit / cheatsheet]');
  });

  it('早見表の無い種類は、文法リファレンスを返す', () => {
    const docs = library.logic.docs.filter(({ id }) => id !== 'cheatsheet');
    const one = { ...library, logic: { ...library.logic, docs } };
    expect(guide(one, { kind: 'logic' })).toContain('[logic / syntax]');
  });

  it('長い手引きは目次を返し、見出しで節を読める', () => {
    const toc = guide(library, { kind: 'circuit', doc: 'syntax' });
    expect(toc).toContain('長いので目次を返します');
    const heading = /^ {2}- (.+) \(\d+ 字\)$/m.exec(toc)?.[1];
    expect(heading).toBeDefined();
    const section = guide(library, { kind: 'circuit', doc: 'syntax', section: heading ?? '' });
    expect(section).toContain(`## ${heading}`);
    expect(section.length).toBeLessThan(LIMITS.guideChars * 2);
  });

  it('上限を越える節は、前置きと下の見出しの目次を返す', () => {
    const long = 'あ'.repeat(LIMITS.guideChars);
    const text = ['# 題', '', '## 大きい節', '', '前置き。', '', '### 小さい節 1', '', long, '', '### 小さい節 2', '', '短い。', ''].join('\n');
    const one = { ...library, logic: { ...library.logic, docs: [{ id: 'syntax', title: '題', text }] } };
    const section = guide(one, { kind: 'logic', section: '大きい節' });
    expect(section).toContain('前置き。');
    expect(section).toContain('- 小さい節 1 (');
    expect(section).toContain('- 小さい節 2 (');
    expect(section).not.toContain('ああああ');
    // 下の見出しを持たない節は、上限で切って、切ったと言う。
    const cut = guide(one, { kind: 'logic', section: '小さい節 1' });
    expect(cut).toContain(`長いので ${LIMITS.guideChars} 字で切りました`);
    expect(guide(one, { kind: 'logic', section: '小さい節 2' })).toContain('短い。');
  });

  it('見出しが無ければ、目次を添えてそう言う', () => {
    expect(guide(library, { kind: 'logic', section: 'そんな節は無い' })).toContain('という見出しは logic の手引きにありません');
  });

  it('知らない手引き・kind の無い section は引数の誤り', () => {
    expect(() => guide(library, { kind: 'logic', doc: 'nope' })).toThrow(InputError);
    expect(() => guide(library, { section: '部品' })).toThrow(InputError);
  });

  it('kind の無い doc には、その手引きがある種類を添えて言う', () => {
    expect(() => guide(library, { doc: 'drawing' })).toThrow(/kind も書きます \(kind: circuit, doc: drawing のように\)。drawing があるのは circuit \/ /);
    expect(() => guide(library, { doc: 'nope' })).toThrow(/nope という手引きは、どの種類にもありません/);
    expect(() => guide(library, { section: '部品' })).toThrow(/kind を省いて呼ぶと、種類の一覧を返します/);
    // 進め方も、kind と一緒に書くと言う。
    expect(guide(library, {})).toContain('fence_guide に kind と doc: drawing を渡して');
  });

  it('見出しは、同じ字・その字で始まる・字を含む、の順に探す', () => {
    const docs = [{
      id: 'syntax',
      title: '試験',
      text: ['# 試験', '', '## 交点の間 (注釈だけ)', '', '間の話', '', '## 注釈 (`notes:`)', '', '注釈の話', '', '## 注', '', '注の話'].join('\n'),
    }];
    const one = { ...library, logic: { ...library.logic, docs } };
    // 「注釈」を含む見出しは「交点の間 (注釈だけ)」が先に出てくるが、「注釈」で始まる見出しを返す。
    expect(guide(one, { kind: 'logic', section: '注釈' })).toContain('注釈の話');
    expect(guide(one, { kind: 'logic', section: '注' })).toContain('注の話');
    expect(guide(one, { kind: 'logic', section: '注釈だけ' })).toContain('間の話');
  });

  it('長い手引きの頭の字数は、目次の 1 行目の字数と同じ (見出しが 1 本の早見表)', () => {
    const toc = guide(library, { kind: 'circuit', doc: 'cheatsheet' }).split('\n');
    const whole = /\((\d+) 字\)。長いので目次を返します/.exec(toc[0] ?? '')?.[1];
    expect(whole).toBeDefined();
    expect(toc[1]).toMatch(new RegExp(`^- .+ \\(${whole} 字\\)$`));
  });
});

describe('fence_examples', () => {
  it('種類を言わなければ、全種類の一覧を返す', () => {
    const text = examples(library, {});
    for (const kind of KINDS) expect(text).toContain(`${kind} (${library[kind].examples.length} 本):`);
  });

  it('名前でも番号でも本文を返す', () => {
    const [first] = library.perfboard.examples;
    expect(first).toBeDefined();
    const byName = examples(library, { kind: 'perf', name: first?.name ?? '' });
    expect(byName).toContain('```perf');
    expect(examples(library, { kind: 'perf', name: (first?.name ?? '').slice(0, 2) })).toBe(byName);
  });

  it('隣のファイルを読む例は、その名前を言い、file で中身を返す', () => {
    const name = Object.keys(library.vna.files)[0] ?? '';
    const example = library.vna.examples.find(({ text }) => text.includes(name));
    expect(example).toBeDefined();
    expect(examples(library, { kind: 'vna', name: example?.name ?? '' })).toContain(`この例は隣のファイルを読みます: `);
    expect(examples(library, { kind: 'vna', file: name })).toBe(library.vna.files[name]);
    expect(() => examples(library, { kind: 'vna', file: '../../package.json' })).toThrow(InputError);
  });

  it('語で探せる。無ければそう言う', () => {
    expect(examples(library, { query: 'LED' })).toMatch(/を含む例 \(\d+ 本、合う順\)/);
    expect(examples(library, { kind: 'logic', query: 'ぜったいに無い語 12345' })).toContain('を含む例はありません');
  });

  it('無い名前には、ある例の一覧を返す', () => {
    expect(examples(library, { kind: 'graph', name: 'zzz' })).toContain('という例はありません');
  });
});
