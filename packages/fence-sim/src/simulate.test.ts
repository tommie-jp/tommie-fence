import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { compileCircuit, extractCircuitFences } from 'circuit-fence/src/core';
import { renderGraph } from 'graph-fence/src/core';
import { SIM_LIMITS } from './core/limits.ts';
import { measureTran } from './core/measure/tran.ts';
import type { Engine } from './core/types.ts';
import { testEngine } from './engines/testing.ts';
import { reportOf } from './report.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

const engine = await testEngine();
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
  return { name: 'process', version: () => Promise.resolve('44'), decks, dispose: () => Promise.resolve(), run: (deck) => Promise.resolve(decks.push(deck)).then(() => reply) };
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
    // ほかの所の ngspice で回した図と見分けられるように、図の下の字に道具の名前と版を書く。
    expect(result.figure).toContain('title: 周波数特性 (シミュレーション)\n');
    expect(result.figure).toContain(`\n  - text below: tommie-fence の ngspice ${result.engine?.version} で計算`);
    expectReadable(result);
  });

  test('RL の立ち上がりは、入口と出口の波形になる', async () => {
    const result = await simulate({ source: RISE }, engine);
    expect(value(result, 'V1.max')).toBeCloseTo(2, 3);
    expect(value(result, 'out.max')).toBeCloseTo(2 * (1 - Math.exp(-5)) , 1);
    expect(result.figure).toContain('title: 時間波形 (シミュレーション)\n');
    expect(result.figure).toContain(`\n  - text below: tommie-fence の ngspice ${result.engine?.version} で計算`);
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

describe('間違った数を答えにしない', () => {
  const tank = (parts: string, analysis: string): string => `parts:\n  V1: sine 1,1 1,3 1\n${parts}  G1: ground 1,3\n  out: port 8,1\nwires:\n  - 3,1 -- 8,1\n  - 1,3 -- 7,3\nspice:\n  analysis: ${analysis}\n`;
  const near = (result: SimResult, key: string, expected: number, share = 0.005): void => {
    expect(Math.abs((value(result, key) ?? NaN) / expected - 1)).toBeLessThan(share);
  };

  test('刻みより細い共振も、山と帯域幅を正しく読む', async () => {
    // 455 kHz の同調回路。負荷は 100k ∥ 100k = 50k、帯域幅は 1 / (2π × 50k × 350p) = 9.095 kHz、利得は 1/2。
    const parts = '  R1: resistor 1,1 3,1 100k\n  L1: inductor 3,1 3,3 350u\n  C1: capacitor 5,1 5,3 350p\n  R2: resistor 7,1 7,3 100k\n';
    const result = await simulate({ source: tank(parts, 'ac dec 20 100k 1M') }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'peakDb')).toBeCloseTo(-6.02, 1);
    near(result, 'peakHz', 454_730);
    near(result, 'bandwidthHz', 9095);
    expectReadable(result);
  });

  test('ノッチは、谷の周波数と深さを言う', async () => {
    const parts = '  R1: resistor 1,1 3,1 1k\n  L1: inductor 3,1 3,2 10m\n  C1: capacitor 3,2 3,3 100n\n';
    const result = await simulate({ source: tank(parts, 'ac dec 20 100 1M').replace('  - 1,3 -- 7,3', '  - 1,3 -- 3,3') }, engine);
    near(result, 'dipHz', 5033);
    expect(value(result, 'dipDb')).toBeLessThan(-40);
  });

  test('電源に並列のコイルがあっても、増幅回路の答えは変わらない', async () => {
    const plain = await simulate({ source: AMPLIFIER }, engine);
    const [plus, minus] = /V1:\s*sine\s+(\S+)\s+(\S+)/.exec(AMPLIFIER)?.slice(1) ?? [];
    const coil = `parts:\n  L9: inductor 20,1 20,3 10m`;
    const loaded = await simulate({ source: AMPLIFIER.replace('parts:', coil).replace('wires:', `wires:\n  - ${plus} -- 20,1\n  - ${minus} -- 20,3`) }, engine);
    expect(loaded.problems).toEqual([]);
    expect(loaded.notes.join()).toContain('1 mΩ');
    expect(value(loaded, 'peakDb')).toBeCloseTo(value(plain, 'peakDb') as number, 2);
    expect(value(loaded, 'v.out')).toBeCloseTo(value(plain, 'v.out') as number, 3);
  });

  test('長く回した終わりだけを記録しても、方形波の縁が図に残る', async () => {
    const source = 'parts:\n  V1: square 1,1 1,3 1\n  R1: resistor 1,1 3,1 1k\n  out: port 1,1\n  G1: ground 1,3\nwires:\n  - 3,1 -- 3,3 -- 1,3\nspice:\n  V1: freq=100k\n  analysis: tran 1u 10m 9.98m\n';
    const result = await simulate({ source }, engine);
    expect(result.problems).toEqual([]);
    expectReadable(result);
    const levels = (result.figure ?? '').split('\n').filter((line) => line.startsWith('    - ')).map((line) => Number(line.split(' ').at(-1)));
    // 縁の両側の点が残っていれば、同じ高さの点が 2 つずつ続く。
    expect(levels.filter((level, index) => index > 0 && level === levels[index - 1]).length).toBeGreaterThanOrEqual(3);
  });

  test('波の電源と電流計を取り違えない。両波整流のような出口では、ひずみ率を言わない', async () => {
    const still = await simulate({ source: 'parts:\n  V1: sine 1,1 1,3 1\n  R1: resistor 1,1 3,1 1k\n  G1: ground 1,3\nwires:\n  - 3,1 -- 3,3 -- 1,3\n', analysis: 'op' }, engine);
    expect(still.operating.find(({ key }) => key === 'i.V1')?.label).toContain('から出る電流');
    const time = Float64Array.from({ length: 4001 }, (_, index) => index / 1e6);
    const value2 = time.map((t) => Math.abs(Math.sin(2 * Math.PI * 1000 * t)));
    expect(measureTran({ time, value: value2 }, { name: 'out', key: 'out', frequency: 1000, sine: true }).find(({ key }) => key === 'out.thd')?.value).toBeNull();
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

  test('ネットリストの字数でも断り、回さず、ネットリストも返さない', async () => {
    const engineSpy = never();
    const result = await simulate({ source: RISE }, engineSpy, { ...SIM_LIMITS, deckChars: 50 });
    expect(result.problems[0]).toContain('ネットリストが大きすぎます');
    expect(result).toMatchObject({ ok: false, deck: null });
    expect(engineSpy.decks).toEqual([]);
  });

  test('締め切りを過ぎたら、エンジンを呼ばずに時間切れと言う', async () => {
    const engineSpy = fake({ ok: true, version: '44', vectors: [] });
    const result = await simulate({ source: DIVIDER }, engineSpy, { ...SIM_LIMITS, totalMs: 0 });
    expect(result.problems[0]).toContain('時間がかかりすぎた');
    expect(engineSpy.decks).toEqual([]);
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
