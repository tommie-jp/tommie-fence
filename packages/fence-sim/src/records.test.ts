import { afterAll, describe, expect, test } from 'vitest';
import { compileCircuit } from 'circuit-fence/src/core';
import { renderGraph } from 'graph-fence/src/core';
import { SIM_LIMITS } from './core/limits.ts';
import type { Engine } from './core/types.ts';
import { testEngine } from './engines/testing.ts';
import { simulate } from './simulate.ts';

/** 記録の点の数 (`fence-mcp/docs/simulate-limits.ja.md` の 3) と、電流計の波形。 */

const engine = await testEngine();
afterAll(() => engine.dispose());

/** 頼まれた字を覚えてから、本物で回す。 */
const spying = (): Engine & { readonly decks: string[] } => {
  const decks: string[] = [];
  return { ...engine, decks, run: (deck, options) => Promise.resolve(decks.push(deck)).then(() => engine.run(deck, options)) };
};
const never: Engine = { name: 'process', version: () => Promise.resolve('44'), dispose: () => Promise.resolve(), run: () => Promise.reject(new Error('回してはいけない')) };

const lowpass = (source: string, setting: string, meter = false): string => [
  'parts:', `  V1: ${source} 1,1 1,5 1`, ...(meter ? ['  A1: ammeter 1,1 3,1', '  R1: resistor 3,1 6,1 1k'] : ['  R1: resistor 1,1 6,1 1k']),
  '  C1: capacitor 6,1 6,5 10n', '  G1: ground 1,5', '  out: port 8,1', 'wires:', '  - 6,1 -- 8,1', '  - 1,5 -- 6,5', 'spice:', `  V1: ${setting}`, '',
].join('\n');
const SINE = lowpass('sine', 'freq=10k');
const value = (result: { readonly measured: readonly { readonly key: string; readonly value: number | null }[] }, key: string) => result.measured.find((row) => row.key === key)?.value;

describe('見る節点だけを記録する', () => {
  test('tran と fft は .save を付けて回し、返すネットリストには書かない', async () => {
    for (const analysis of ['tran 1u 1ms', 'fft 1u 1ms']) {
      const spy = spying();
      const result = await simulate({ source: SINE, analysis }, spy);
      expect(result).toMatchObject({ ok: true, problems: [] });
      expect(spy.decks[0]).toMatch(analysis.startsWith('tran') ? /^\.save v\(\S+\) v\(out\)\n\.tran /m : /^\.save v\(out\)\n\.tran /m);
      expect(spy.decks[1]).not.toContain('.save');
      expect(result.deck).not.toContain('.save');
      expect(result.operating.map(({ key }) => key)).toContain('v.out');
    }
  });

  test('ほかの解析には付けない', async () => {
    const spy = spying();
    await simulate({ source: SINE, analysis: 'ac dec 10 10 1M' }, spy);
    expect(spy.decks.join()).not.toContain('.save');
  });

  test('節点の多い回路でも、10 万点を越えて記録できる', async () => {
    const chain = Array.from({ length: 30 }, (_, i) => `  R${i + 2}: resistor 6,${10 + i} 9,${10 + i} 1k\n  G${i + 2}: ground 9,${10 + i}\n  C${i + 2}: capacitor 6,${10 + i} 3,${10 + i} 1n\n  G${i + 40}: ground 3,${10 + i}`).join('\n');
    const result = await simulate({ source: SINE.replace('wires:', `${chain}\nwires:`), analysis: 'tran 1u 150ms' }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'out.max')).toBeGreaterThan(0.8);
  });
});

describe('重すぎる計算は、回す前に断る', () => {
  const problem = async (analysis: string, source = SINE) => (await simulate({ source, analysis }, never)).problems.join('\n');

  test('そのまま打てる 1 行を返し、その 1 行は通る', async () => {
    const said = await problem('tran 2u 1s');
    expect(said).toContain('点の数が多すぎます');
    expect(said).toContain('終わりの 10 周期だけなら `tran 2us 1s 999ms`');
    const next = /`([^`]+)`/.exec(said)?.[1] ?? '';
    expect(compileCircuit(SINE, { spice: true, analysis: next }).errors).toEqual([]);
    expect((await simulate({ source: SINE, analysis: next }, engine)).problems).toEqual([]);
  });

  test('記録の始めより前の計算も数える', async () => {
    const said = await problem('tran 10n 1s 999.9ms');
    expect(said).toContain('計算の歩数が多すぎます');
    expect(said).toContain('始めの 10 周期だけなら `tran 10ns 1ms`');
    expect((await simulate({ source: SINE, analysis: 'tran 10ns 1ms' }, engine)).problems).toEqual([]);
  });

  test('周波数の分からない回路では、直し方だけを言う', async () => {
    const said = await problem('tran 1n 1s', lowpass('vsource', 'v=1'));
    expect(said).toContain('多すぎます');
    expect(said).not.toContain('周期だけなら');
  });

  test('刻みが細かすぎて 10 周期も入らないときは、通らない 1 行を勧めない', async () => {
    expect(await problem('tran 1p 1s')).not.toContain('`');
  });

  test('上限の数', () => expect(SIM_LIMITS).toMatchObject({ points: 500_000, steps: 4_000_000, values: 3_000_000 }));
});

describe('電流計の電流を、時間波形に載せる', () => {
  test('電圧とは別の枠に積み、値はオームの法則と合う', async () => {
    const result = await simulate({ source: lowpass('sine', 'freq=10k', true), analysis: 'tran 200n 2ms' }, engine);
    expect(result.problems).toEqual([]);
    // |I| = V / √(R² + (1/ωC)²)
    const expected = 1 / Math.hypot(1e3, 1 / (2 * Math.PI * 1e4 * 1e-8));
    expect(Math.abs((value(result, 'i.A1.max') as number) / expected - 1)).toBeLessThan(0.02);
    expect(result.measured.find(({ key }) => key === 'i.A1.max')).toMatchObject({ unit: 'A' });
    expect(result.figure).toContain('  - 電流 µA');
    expect(result.figure).toContain('  A1 µA:');
    const drawn = renderGraph(result.figure ?? '');
    expect([drawn.errors, drawn.notices]).toEqual([[], []]);
  });

  test('電流計が無ければ、図は今までと同じ 1 枠', async () => {
    const result = await simulate({ source: SINE, analysis: 'tran 1u 1ms' }, engine);
    expect(result.figure).toMatch(/^y: 電圧 mV$/m);
    expect(result.figure).not.toContain('電流');
  });
});
