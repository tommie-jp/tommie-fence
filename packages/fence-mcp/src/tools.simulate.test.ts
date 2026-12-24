import { describe, expect, it } from 'vitest';
import type { SimRequest, SimResult } from 'fence-sim';
import { BUSY_MESSAGE } from './core/simulate.ts';
import type { Simulator } from './core/simulate.ts';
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
    expect(said(result)).toContain('fence_render');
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

  it('混んでいるときは、少し置いて呼び直すように言う', async () => {
    const result = await recording('busy').run({ source: RC });
    expect(result.isError).toBe(true);
    expect(said(result)).toBe(BUSY_MESSAGE);
  });
});

describe('計算の順番待ち', () => {
  it('待ちが上限を越えたら、待たせずに断る', async () => {
    // 回す字が読めないので、エンジンを起こさずに終わる要求。
    const run = createSimulator({ choice: 'wasm', worker: '/nonexistent/sim-worker.mjs', maxPending: 2 });
    const bad = { source: 'parts: [', offset: 0 } as SimRequest;
    const all = await Promise.all([run(bad), run(bad), run(bad)]);
    expect(all.map((result) => (result === 'busy' ? 'busy' : result.ok))).toEqual([false, false, 'busy']);
    expect(await run(bad)).not.toBe('busy');
  });
});
