import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectLibrary } from './host/library.ts';
import { toolsOf } from './tools.ts';
import type { Host, Tool, ToolResult } from './tools.ts';

/** 段階 2 で足した道具 (突き合わせ・部品の表) と、fence_check に足した引数 (cards・layout)。 */
const root = fileURLToPath(new URL('../../..', import.meta.url));
const library = collectLibrary(root);

const host: Host = {
  library,
  drawers: {
    png: () => Promise.resolve({ data: Buffer.from('png'), width: 1, height: 1 }),
  },
};
const tools = toolsOf(host);
const tool = (name: string): Tool => {
  const found = tools.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${name} がありません`);
  return found;
};
const said = (result: ToolResult): string => result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

type Pair = { ok: boolean; complete: boolean; matched: number; mismatches: unknown[]; flipped: string[]; base: number; here: number };
type Compared = { ok: boolean; pairs: Pair[]; notes: string[] };
const compared = (result: ToolResult): Compared => result.structuredContent as Compared;

const exampleOf = (kind: 'perfboard' | 'breadboard', name: string): string => {
  const found = library[kind].examples.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`${kind} の例 ${name} がありません`);
  return found.text;
};
const LED = exampleOf('perfboard', '00-led');

describe('fence_compare', () => {
  it('回路図と基板図が同じつなぎ方なら「同じ回路です」と言う', async () => {
    const result = await tool('fence_compare').run({ markdown: LED });
    expect(result.isError).toBeUndefined();
    const report = compared(result);
    expect(report.ok).toBe(true);
    expect(report.pairs).toHaveLength(1);
    expect(report.pairs[0]).toMatchObject({ ok: true, complete: true, base: 1, here: 2, mismatches: [], flipped: [] });
    expect(said(result)).toContain('同じ回路です');
    expect(report.notes[0]).toContain('予告を書かず');
    expect(said(result)).toContain('予告を書かず');
    expect(said(result)).toMatch(/^版: fence-mcp /m);
  });

  it('配線を 1 本抜くと、合わない所がちょうど 1 つ返る', async () => {
    const wire = '  - c7 -- c9\n';
    expect(LED).toContain(wire);
    const result = await tool('fence_compare').run({ markdown: LED.replace(wire, '') });
    const report = compared(result);
    expect(report.ok).toBe(false);
    expect(report.pairs).toHaveLength(1);
    expect(report.pairs[0]?.mismatches).toHaveLength(1);
    expect(said(result)).not.toContain('予告を書かず');
    expect(report.pairs[0]?.flipped).toEqual([]);
  });

  it('例の文書では、合わない所も逆向きも 1 つも出ない (誤報の番)', async () => {
    let pairs = 0;
    for (const kind of ['circuit', 'breadboard', 'perfboard', 'copper'] as const) {
      for (const example of library[kind].examples) {
        const result = await tool('fence_compare').run({ markdown: example.text, name: example.name });
        expect(result.isError, `${kind}/${example.name}`).toBeUndefined();
        for (const pair of compared(result).pairs) {
          pairs += 1;
          expect(pair.mismatches, `${kind}/${example.name}`).toEqual([]);
          expect(pair.flipped, `${kind}/${example.name}`).toEqual([]);
        }
      }
    }
    // 組が 1 つも無ければ、この試験は何も確かめていない。
    expect(pairs).toBeGreaterThanOrEqual(8);
  });

  it('題の違う図は勝手に組まない。選び方を言う', async () => {
    const doc = [
      '```perf', 'title: 表', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```', '',
      '```perf', 'title: 裏', 'board:', '  size: 12x6', 'parts:', '  R1: resistor c3 c7 330', '```',
    ].join('\n');
    const loose = await tool('fence_compare').run({ markdown: doc });
    expect(compared(loose).pairs).toEqual([]);
    expect(compared(loose).ok).toBe(false);
    expect(said(loose)).toContain('同じ題の図の組が見つかりません');

    const chosen = await tool('fence_compare').run({ markdown: doc, figures: [1, 2] });
    expect(compared(chosen).pairs).toHaveLength(1);
    expect(compared(chosen).pairs[0]).toMatchObject({ base: 1, here: 2 });
  });

  it('無い図を選んだら組にせず、選べる図を挙げる。読めない same は使わずにそう言う', async () => {
    const compare = tool('fence_compare');
    expect((await compare.run({})).isError).toBe(true);
    expect((await compare.run({ markdown: LED, figures: [0] })).isError).toBe(true);
    for (const args of [{ figures: [9] }, { base: 9 }]) {
      const result = await compare.run({ markdown: LED, ...args });
      expect(compared(result)).toMatchObject({ ok: false, pairs: [] });
      expect(said(result)).toContain('選べるのは 1 枚目 circuit');
    }
    const same = await compare.run({ markdown: LED, same: ['U1'] });
    expect(compared(same).pairs).toHaveLength(1);
    expect(said(same)).toContain('使えなかった same: U1');
    // フェンス 1 枚は比べる相手が無いので、kind と source は引数に無い。
    expect(Object.keys(compare.inputSchema)).not.toContain('source');
  });
});

const CARD = [
  'models: [XYZ123]', 'package: dip8', 'role: 試験の IC', 'pins: [IN, OUT, NC1, GND, NC2, NC3, NC4, VCC]', 'source: 試験のための作り物', '',
].join('\n');

describe('fence_parts', () => {
  type Parts = { total: number; parts: { models: string[]; pins: string[]; kind: string | null; local: boolean }[]; more: string[] };

  it('型番でピンの並びを返す', async () => {
    const result = await tool('fence_parts').run({ query: 'NE555' });
    expect(result.isError).toBeUndefined();
    const report = result.structuredContent as Parts;
    expect(report.parts[0]?.models).toContain('NE555');
    expect(report.parts[0]?.pins).toHaveLength(8);
    expect(report.parts[0]?.pins).toContain('TRIG');
    expect(said(result)).toContain('ピン (1 番から):');
  });

  it('query を省くと表の一覧、当たらなければそう言う', async () => {
    const all = await tool('fence_parts').run({});
    const report = all.structuredContent as Parts;
    expect(report.total).toBeGreaterThan(50);
    expect(report.more).toHaveLength(report.total);
    const none = await tool('fence_parts').run({ query: 'こんな部品は無い' });
    expect((none.structuredContent as Parts).total).toBe(0);
    expect(said(none)).toContain('表にありません');
  });

  it('渡した部品カードも引ける (手元の部品カードと名乗る)', async () => {
    expect(((await tool('fence_parts').run({ query: 'XYZ123' })).structuredContent as Parts).total).toBe(0);
    const result = await tool('fence_parts').run({ query: 'XYZ123', cards: { 'XYZ123.part.yaml': CARD } });
    const report = result.structuredContent as Parts;
    expect(report.parts[0]).toMatchObject({ models: ['XYZ123'], local: true });
    expect(said(result)).toContain('手元の部品カード');
  });
});

describe('fence_check に足した引数', () => {
  const BOARD = ['```perf', 'board:', '  size: 16x10', 'parts:', '  U1: dip8 c3 XYZ123', '```'].join('\n');

  it('cards: 表に無い型番に、渡したカードでピンの名前が付く', async () => {
    const bare = await tool('fence_check').run({ markdown: BOARD });
    expect(said(bare)).toContain('U1.2');
    expect(said(bare)).toContain('番号で描きました');
    const carded = await tool('fence_check').run({ markdown: BOARD, cards: { 'XYZ123.part.yaml': CARD } });
    expect(said(carded)).toContain('U1.OUT');
    expect(said(carded)).not.toContain('番号で描きました');
  });

  it('cards: 読めないカードは、どこが読めないかを先に言う', async () => {
    const result = await tool('fence_check').run({ markdown: BOARD, cards: { 'bad.part.yaml': 'models: [' } });
    expect(said(result)).toMatch(/bad\.part\.yaml:\d+: 誤り/);
  });

  it('ブレッドボード図では、どこにもつながっていないピンを並べる (お知らせには数えない)', async () => {
    // R1 の 2 本目 (e9 の列) と LED のアノード (e10 の列) は隣の列で、つながっていない。
    const bread = ['```bread', 'parts:', '  R1: resistor e5 e9 330', '  D1: led e10 e12 red', '```'].join('\n');
    const result = await tool('fence_check').run({ markdown: bread });
    const report = result.structuredContent as { ok: boolean; figures: { lone: string[]; notices: string[] }[] };
    expect(report.ok).toBe(true);
    expect(report.figures[0]?.lone).toHaveLength(4);
    expect(said(result)).toContain('どこにもつながっていないピンが 4 本あります');
    expect(said(result)).toContain('読めなかった所はありません。\n');

    const joined = await tool('fence_check').run({ markdown: bread.replace('e10 e12', 'd9 d12') });
    expect((joined.structuredContent as typeof report).figures[0]?.lone).toHaveLength(2);
    // 基板図はコアの ERC が言うので、ここでは並べない。
    const perf = await tool('fence_check').run({ markdown: LED });
    expect((perf.structuredContent as typeof report).figures.map(({ lone }) => lone)).toEqual([[], []]);
  });

  it('layout: 図の崩れを数えて返す (言わなければ数えない)', async () => {
    const plain = await tool('fence_check').run({ markdown: LED });
    expect((plain.structuredContent as { layout?: unknown }).layout).toBeUndefined();
    const result = await tool('fence_check').run({ markdown: LED, layout: true });
    const report = result.structuredContent as { layout?: { checked: number; findings: unknown[] } };
    expect(report.layout?.checked).toBe(2);
    expect(said(result)).toContain('崩れの検査');
  });
});

describe('部品カードのボードの突き合わせ', () => {
  const NANO = [
    'models: [card-nano]', 'package: board', 'role: 試験のボード', 'row-span: 6', 'usb: micro-b', 'chip: XY328', 'source: 試験のための作り物',
    `pins: [${Array.from({ length: 30 }, (_, at) => (at === 3 ? 'GND1' : at === 28 ? 'GND2' : `D${at}`)).join(', ')}]`, '',
  ].join('\n');
  const figure = (ground: string): string[] => ['```bread', 'title: カードのボード', 'parts:', '  B1: card-nano @ h5', '  R1: resistor a22 a27 330', 'wires:', '  - B1.D0 -- b22', `  - B1.${ground} -- b27`, '```', ''];

  it('カードのボードの GND も、どのピンを使っても同じと見る', async () => {
    const markdown = [...figure('GND1'), ...figure('GND2')].join('\n');
    const pair = compared(await tool('fence_compare').run({ markdown, cards: { 'nano.part.yaml': NANO } })).pairs[0];
    expect(pair).toMatchObject({ ok: true, complete: true, mismatches: [] });
  });
});
