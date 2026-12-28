import { describe, expect, it } from 'vitest';
import type { CardTable } from 'fence-kit';
import type { SimRequest, SimResult } from 'fence-sim';
import { BUSY_MESSAGE } from './core/simulate.ts';
import type { Simulator } from './core/simulate.ts';
import { CLIENT_BUSY_MESSAGE, createFairRunner } from './host/fairRunner.ts';
import { createSimulator } from './host/simulator.ts';
import { toolsOf } from './tools.ts';
import type { Host, ToolResult } from './tools.ts';

/** `fence_simulate` の、文書から 1 枚を選んで結果を形にする所。計算は偽物 (本物を回すのは `e2e.test.ts`)。 */
const RC = ['parts:', '  R1: resistor 1,1 3,1 1k', '  G1: ground 3,3'].join('\n');
const fenced = (kind: string, body: string): string => ['```' + kind, body, '```'].join('\n');

const RESULT: SimResult = {
  ok: true, problems: [], notes: ['お知らせ'], engine: { name: 'ngspice', version: '45' }, analysis: 'ac', deck: '* deck\n.end\n',
  operating: [], measured: [{ key: 'gain', label: '利得', value: 1, unit: 'dB', text: '1 dB' }, { key: 'low', label: '下の端', value: null, unit: 'Hz', text: '見つからない' }],
  rows: [], best: null, figure: 'title: x', source: null,
};

function toolWith(simulator: Simulator): (args: Record<string, unknown>) => Promise<ToolResult> {
  const host = { library: {}, drawers: {}, simulator } as unknown as Host;
  const tool = toolsOf(host).find(({ name }) => name === 'fence_simulate');
  if (tool === undefined) throw new Error('fence_simulate が並んでいない');
  return tool.run;
}

function recording(result: SimResult | 'busy' = RESULT) {
  const asked: SimRequest[] = [];
  return { asked, run: toolWith((request) => { asked.push(request); return Promise.resolve(result); }) };
}

const said = (result: ToolResult): string => result.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');

describe('fence_simulate', () => {
  it('計算の口を渡さないホストには並ばない', () => {
    const host = { library: {}, drawers: {} } as unknown as Host;
    expect(toolsOf(host).map(({ name }) => name)).not.toContain('fence_simulate');
  });

  it('フェンス 1 枚を渡すと、引数を添えて回し、測れなかった行の value は欄ごと省く', async () => {
    const { asked, run } = recording();
    const result = await run({ source: RC, analysis: 'op', values: { R1: '2.2k' } });
    expect(asked[0]).toMatchObject({ source: RC, analysis: 'op', values: { R1: '2.2k' } });
    const report = result.structuredContent as { measured: Record<string, unknown>[]; graph: string };
    expect(report.measured[0]).toHaveProperty('value', 1);
    expect(report.measured[1]).not.toHaveProperty('value');
    expect(report.graph).toBe('title: x');
    expect(report).toHaveProperty('versions.ngspice', '45');
    expect(said(result)).toMatch(/版: fence-mcp \S+ \/ circuit-fence \S+ \/ ngspice 45$/m);
    expect(said(result)).toContain('fence_render');
    expect(result.structuredContent?.['notes']).toContainEqual(expect.stringContaining('「- text below: tommie-fence の ngspice 45 で計算」は、消さずに'));
  });

  it('ホストが探した KiCad の記号の表は計算へ渡し、探したときの知らせは返事に添える', async () => {
    const asked: SimRequest[] = [];
    const cards = { kicad: { 'Device/R': { text: '' } } } as unknown as CardTable;
    const host = {
      library: {}, drawers: {}, kicad: { fill: () => ({ cards, notes: ['記号を探した知らせ'] }) },
      simulator: (request: SimRequest) => { asked.push(request); return Promise.resolve(RESULT); },
    } as unknown as Host;
    const tool = toolsOf(host).find(({ name }) => name === 'fence_simulate');
    const result = await tool?.run({ source: RC, analysis: 'op' });
    expect(asked[0]?.cards).toBe(cards);
    expect(result?.structuredContent?.['notes']).toContain('記号を探した知らせ');
  });

  it('models はそのまま計算の側へ渡し、多すぎる・長すぎる分は回す前に断る', async () => {
    const { asked, run } = recording();
    const models = { BAS16: '.model BAS16 D(IS=1n)' };
    await run({ source: RC, models });
    expect(asked[0]?.models).toEqual(models);
    expect(said(await run({ source: RC, models: Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`D${index}`, 'x'])) }))).toContain('16 個まで');
    expect((await run({ source: RC, models: { A: 'x'.repeat(4001) } })).isError).toBe(true);
    expect(asked).toHaveLength(1);
  });

  it('.subckt を受けるのは、頼んだホスト (手元版) だけ。長さの上限と説明文も変わる', async () => {
    const asked: SimRequest[] = [];
    const simulator: Simulator = (request) => { asked.push(request); return Promise.resolve(RESULT); };
    const toolOf = (subcircuits: boolean, lang: 'ja' | 'en' = 'ja') => {
      const tool = toolsOf({ library: {}, drawers: {}, simulator, ...(subcircuits ? { subcircuits } : {}) } as unknown as Host, lang).find(({ name }) => name === 'fence_simulate');
      if (tool === undefined) throw new Error('fence_simulate が並んでいない');
      return tool;
    };
    const about = (tool: ReturnType<typeof toolOf>): string => (tool.inputSchema['models'] as { description?: string }).description ?? '';
    const models = { X: `.subckt X a b c\nR1 a b 1\n.ends${' '.repeat(5000)}` };
    await toolOf(true).run({ source: RC, models });
    expect(asked[0]).toMatchObject({ models, subcircuits: true });
    expect((await toolOf(false).run({ source: RC, models })).isError).toBe(true);
    await toolOf(false).run({ source: RC, models: { X: '.subckt X a b c\nR1 a b 1\n.ends' } });
    expect(asked[1]).not.toHaveProperty('subcircuits');
    for (const lang of ['ja', 'en'] as const) {
      expect(about(toolOf(true, lang))).toContain('nodes=E,B1,B2');
      expect(about(toolOf(false, lang))).not.toContain('nodes=');
    }
  });

  it('回路図が何枚もあれば、番号を並べて選ばせる。番号は fence_check と同じ', async () => {
    const { asked, run } = recording();
    const markdown = [fenced('circuit', RC), fenced('perf', 'board:\n  size: 12x6'), fenced('circuit', RC.replace('1k', '3.3k'))].join('\n\n');
    const unsure = await run({ markdown });
    expect(unsure.isError).toBe(true);
    expect(said(unsure)).toMatch(/回路図が 2 枚あります.*1 枚め.*3 枚め/);
    expect((await run({ markdown, figure: 2 })).isError).toBe(true);
    const chosen = await run({ markdown, figure: 3 });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.source).toContain('3.3k');
    expect(chosen.structuredContent).toMatchObject({ index: 3 });
  });

  it('回路図の無い文書と、長すぎる値・多すぎる組は断る', async () => {
    const { asked, run } = recording();
    expect(said(await run({ markdown: fenced('perf', 'board:\n  size: 12x6') }))).toContain('回せるのは回路図だけ');
    expect((await run({ source: RC, values: { R1: '1'.repeat(41) } })).isError).toBe(true);
    expect((await run({ source: RC, sweep: { R1: Array.from({ length: 65 }, () => '1k') } })).isError).toBe(true);
    expect(asked).toHaveLength(0);
  });

  it('差し替える部品が多すぎる・名前が長すぎるときは、返事を膨らませずに断る', async () => {
    const { asked, run } = recording();
    const many = await run({ source: RC, values: Object.fromEntries(Array.from({ length: 5000 }, (_, index) => [`z${index}`, '1'])) });
    expect(said(many)).toContain('200 個まで');
    expect(said(await run({ source: RC, sweep: { ['R'.repeat(5000)]: ['1k'] } })).length).toBeLessThan(200);
    expect(asked).toHaveLength(0);
  });

  it('長い指摘の並びは切って、元の数を言う', async () => {
    const result = await recording({ ...RESULT, ok: false, problems: Array.from({ length: 1000 }, (_, index) => `誤り ${index}`) }).run({ source: RC });
    expect((result.structuredContent as { problems: string[] }).problems).toHaveLength(61);
    expect(said(result)).toContain('全部で 1000 件');
  });

  it('混んでいるときは、少し置いて呼び直すように言う', async () => {
    const result = await recording('busy').run({ source: RC });
    expect(result.isError).toBe(true);
    expect(said(result)).toBe(BUSY_MESSAGE);
  });
});

describe('計算の順番待ち', () => {
  it('相手 1 人が同時に頼める数を切る。ほかの相手と、ほかの道具は通す', async () => {
    let finish = (): void => undefined;
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const runFor = createFairRunner(async () => { await held; return { content: [{ type: 'text', text: '回した' }] }; }, { tools: 10, simulate: 1 });
    const [first, second, other, check] = [
      runFor('a')('fence_simulate', {}, 'ja'), runFor('a')('fence_simulate', {}, 'ja'), runFor('b')('fence_simulate', {}, 'ja'), runFor('a')('fence_check', {}, 'ja'),
    ];
    expect(said(await second)).toBe(BUSY_MESSAGE);
    finish();
    expect((await Promise.all([first, other, check])).map(said)).toEqual(['回した', '回した', '回した']);
    expect(said(await runFor('a')('fence_simulate', {}, 'ja'))).toBe('回した');
  });

  it('道具の全部の数も相手ごとに切る (計算でない道具も)', async () => {
    let finish = (): void => undefined;
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const runFor = createFairRunner(async () => { await held; return { content: [{ type: 'text', text: '動かした' }] }; }, { tools: 2, simulate: 2 });
    const [first, second, third, other] = [
      runFor('a')('fence_check', {}, 'ja'), runFor('a')('fence_render', {}, 'ja'), runFor('a')('fence_guide', {}, 'ja'), runFor('b')('fence_check', {}, 'ja'),
    ];
    expect(said(await third)).toBe(CLIENT_BUSY_MESSAGE);
    finish();
    expect((await Promise.all([first, second, other])).map(said)).toEqual(['動かした', '動かした', '動かした']);
    expect(said(await runFor('a')('fence_guide', {}, 'ja'))).toBe('動かした');
  });

  it('待ちが上限を越えたら、待たせずに断る', async () => {
    // 回す字が読めないので、エンジンを起こさずに終わる要求。
    const run = createSimulator({ choice: 'wasm', worker: '/nonexistent/sim-worker.mjs', maxPending: 2 });
    const bad = { source: 'parts: [', offset: 0 } as SimRequest;
    const all = await Promise.all([run(bad), run(bad), run(bad)]);
    expect(all.map((result) => (result === 'busy' ? 'busy' : result.ok))).toEqual([false, false, 'busy']);
    expect(await run(bad)).not.toBe('busy');
  });
});
