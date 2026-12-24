import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { compileCircuit, extractCircuitFences } from 'circuit-fence/src/core';
import { renderGraph } from 'graph-fence/src/core';
import { SIM_LIMITS } from './core/limits.ts';
import type { Engine } from './core/types.ts';
import { wasmEngine } from './engines/wasm.ts';
import { reportOf } from './report.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

const engine = wasmEngine({ worker: new URL('./engines/wasmWorker.mjs', import.meta.url) });
afterAll(() => engine.dispose());

const markdown = readFileSync(new URL('../../circuit-fence/examples/26-spice.md', import.meta.url), 'utf8');
const [DIVIDER, LOWPASS, RISE, AMPLIFIER] = extractCircuitFences(markdown).map(({ source }) => source) as [string, string, string, string];

const value = ({ measured, operating }: Pick<SimResult, 'measured' | 'operating'>, key: string) =>
  [...operating, ...measured].find((row) => row.key === key)?.value;

/** 出した図が、graph フェンスで言われることなく読める。 */
function expectReadable({ figure }: SimResult): void {
  const drawn = renderGraph(figure ?? '');
  expect(drawn.errors).toEqual([]);
  expect(drawn.notices).toEqual([]);
}

/** 頼まれた字を覚えて、決めた返事をする偽物。 */
const fake = (reply: Awaited<ReturnType<Engine['run']>>): Engine & { readonly decks: string[] } => {
  const decks: string[] = [];
  return { name: 'process', decks, dispose: () => Promise.resolve(), run: (deck) => Promise.resolve(decks.push(deck)).then(() => reply) };
};

describe('例の 4 図を回すと、手計算と合う', () => {
  test('分圧は 3 V、電源から出る電流は 200 µA', async () => {
    const result = await simulate({ source: DIVIDER }, engine);
    expect(result).toMatchObject({ ok: true, analysis: 'op', figure: null, source: null });
    expect(value(result, 'v.out')).toBeCloseTo(3, 6);
    expect(value(result, 'i.V1')).toBeCloseTo(2e-4, 9);
    expect(reportOf('題', result, true)).toContain('V1 から出る電流: 200 µA');
  });

  test('RC ローパスの −3 dB は 1/(2πRC) の 1 % 以内', async () => {
    const result = await simulate({ source: LOWPASS }, engine);
    const corner = 1 / (2 * Math.PI * 1e3 * 1e-7);
    expect(Math.abs((value(result, 'highHz') as number) / corner - 1)).toBeLessThan(0.01);
    expectReadable(result);
  });

  test('RL の立ち上がりは、入口と出口の波形になる', async () => {
    const result = await simulate({ source: RISE }, engine);
    expect(value(result, 'V1.max')).toBeCloseTo(2, 3);
    expect(value(result, 'out.max')).toBeCloseTo(2 * (1 - Math.exp(-5)) , 1);
    expect(result.figure).toContain('  V1 V:');
    expectReadable(result);
  });

  test('エミッタ接地は、動作点と利得が出る', async () => {
    const result = await simulate({ source: AMPLIFIER }, engine);
    expect(value(result, 'peakDb')).toBeCloseTo(43.65, 1);
    expect(value(result, 'v.out')).toBeCloseTo(4.72, 1);
    expect(value(result, 'i.VCC')).toBeGreaterThan(1e-3);
    expectReadable(result);
  });
});

describe('値を振って選ぶ', () => {
  const sweep = { R3: ['2.2k', '4.7k', '6.8k', '10k'] };

  test('組ごとの利得と出口の直流が並び、利得の山がいちばん高い組が分かる', async () => {
    const result = await simulate({ source: AMPLIFIER, sweep }, engine);
    expect(result.rows.map(({ values }) => values['R3'])).toEqual(sweep.R3);
    expect(result.best).toBe(2);
    expect(result.rows[3]?.measured.find(({ key }) => key === 'outDc')?.value).toBeLessThan(1);
    expect(reportOf('題', result, false)).toContain('R3=6.8k: 利得の山 46.69 dB');
    expect(result.source).toBeNull();
  });

  test('選んだ値の回路図が返り、その図と計算が同じ値になる。波形の潰れも分かる', async () => {
    const result = await simulate({ source: AMPLIFIER, values: { R3: '6.8k' }, analysis: 'tran 2u 20m' }, engine);
    expect(result.source).toContain('resistor 5,1 5,2 6.8k');
    expect(compileCircuit(result.source ?? '', {}).errors).toEqual([]);
    expect(result.deck).toContain('R3 VCC out 6800');
    expect(result.measured.find(({ key }) => key === 'out.clipped')?.text).toBe('下が潰れている');
    expect(result.notes).toContain('図は終わりの 5 周期だけです');
    expect(result.figure).toContain('  V1 mV:');
    expect(result.figure).toContain('x: 時間 ms 15..20');
    expectReadable(result);
  });

  test('振れない部品・多すぎる組・空の並びは、回す前に断る', async () => {
    const never = fake({ ok: false, reason: 'failed', message: '' });
    const problems = async (request: object) => (await simulate({ source: AMPLIFIER, ...request }, never)).problems.join('\n');
    expect(await problems({ sweep: { Q1: ['a'] } })).toContain('値を差し替えられる 2 端子の部品ではありません');
    expect(await problems({ values: { R9: '1k' } })).toContain('R9');
    expect(await problems({ sweep: { R1: [] } })).toContain('空');
    expect(await problems({ sweep: { R1: Array.from({ length: 65 }, () => '1k') } })).toContain('64 組まで');
    expect(await problems({ sweep: { R1: ['1k'], R2: ['1k'], R3: ['1k'], R4: ['1k'], C1: ['1u'] } })).toContain('4 つまで');
    expect(never.decks).toEqual([]);
  });
});

describe('回せないときは理由を言う', () => {
  const never = () => fake({ ok: false, reason: 'failed', message: '' });

  test('解析が無ければ、ネットリストだけを返す', async () => {
    const source = LOWPASS.replace(/spice:[\s\S]*$/, '');
    const result = await simulate({ source }, never());
    expect(result).toMatchObject({ ok: true, engine: null, analysis: null });
    expect(result.deck).toContain('R1 N1 out 1000');
    expect(reportOf('題', result, false)).toContain('書き出しました');
  });

  test('読めない行・書き出せない部品・多すぎる点は、エンジンに渡さない', async () => {
    const quiet = never();
    const problems = async (source: string, analysis?: string) =>
      (await simulate({ source, offset: 10, ...(analysis === undefined ? {} : { analysis }) }, quiet)).problems.join('\n');
    expect(await problems(LOWPASS.replace('1k', '1kk'))).toMatch(/行目/);
    expect(await problems(LOWPASS, '.ac dec 10 1 10')).toContain('SPICE の行ではなく');
    expect(await problems(RISE, 'tran 1n 1s')).toContain('点の数が多すぎます');
    // 刻みは粗くても、波の周期が多ければ ngspice は細かく刻む。
    expect(await problems(RISE.replace(/freq=\S+/, 'freq=10M'), 'tran 1u 6ms')).toContain('点の数が多すぎます');
    expect(await problems(LOWPASS.replace(/^.*ground.*$/m, ''))).toContain('ground');
    expect(quiet.decks).toEqual([]);
  });

  test('時間切れとエンジンの失敗を分けて言い、振っている途中なら、どの組かを言う', async () => {
    const slow = await simulate({ source: DIVIDER }, fake({ ok: false, reason: 'timeout', message: '時間切れ' }));
    expect(slow.problems[0]).toContain('時間がかかりすぎた');
    const failed = await simulate({ source: AMPLIFIER, sweep: { R3: ['1k', '2k'] } }, fake({ ok: false, reason: 'failed', message: 'singular matrix' }));
    expect(failed.problems[0]).toContain('計算が終わりませんでした: singular matrix (1 組め: R3=1k');
    expect(failed.ok).toBe(false);
  });

  test('出口が決まらない図は、利得を出さずにそう言う。時間波形なら節点を並べる', async () => {
    const unnamed = LOWPASS.replace(/^\s+out:.*$/gm, '');
    expect((await simulate({ source: unnamed }, engine)).notes.join()).toContain('out と名付ける');
    const waves = await simulate({ source: unnamed.replace('V1:  sine', 'V1:  square'), analysis: 'tran 1u 1m' }, engine);
    expect(waves.problems.join()).toContain('freq=');
  });

  test('結果の大きさでも断る', async () => {
    const result = await simulate({ source: RISE }, never(), { ...SIM_LIMITS, values: 100 });
    expect(result.problems[0]).toContain('結果が大きすぎます');
    expect((await simulate({ source: RISE }, never(), { ...SIM_LIMITS, elements: 1 })).problems[0]).toContain('部品が多すぎます');
  });
});

describe('電圧を振る', () => {
  test('分圧の出口は入力に比例し、図の横軸は電源の名前', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'dc V1 0 10 1' }, engine);
    expect(value(result, 'out.end')).toBeCloseTo(6, 6);
    expect(result.figure).toContain('x: V1 V 0..10');
    expectReadable(result);
  });
});
