import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import type { Engine } from './core/types.ts';
import { processEngine } from './engines/process.ts';
import { nativeVersion, testWasm } from './engines/testing.ts';
import { simulate } from './simulate.ts';

/**
 * 内蔵の UJT のモデル (circuit-fence の `spice/ujt.ts`) を回し、**データシートの範囲と、弛張発振の式**に照らす。
 * 範囲は Central Semiconductor 2N2646 / 2N2647 R1 (2013-12-02) と Multicomp 2N2646 V1.0 (2013-03-27)。記号は手で書いた物。
 */
const native = await nativeVersion();
const ENGINES: readonly (readonly [string, Engine])[] = [
  ['WebAssembly 版', testWasm()],
  ...(native === null ? [] : [[`ネイティブ版 ${native}`, processEngine()] as const]),
];
afterAll(async () => {
  for (const [, engine] of ENGINES) await engine.dispose();
});

const pin = (number: string, name: string, x: number): string => `(pin passive line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
const symbol = (name: string): string => `(kicad_symbol_lib (symbol "${name}" (symbol "${name}_1_1" ${pin('1', 'B2', 0)} ${pin('2', 'E', 5.08)} ${pin('3', 'B1', 10.16)})))`;
const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Device/Q_NUJT_BEB': { text: symbol('Q_NUJT_BEB') }, 'Device/Q_PUJT_BEB': { text: symbol('Q_PUJT_BEB') } } };

type Options = { readonly part?: string; readonly isReversed?: boolean; readonly re: string; readonly ce: string; readonly see?: 'e' | 'b1'; readonly analysis: string };

describe.each(ENGINES)('%s', (_, engine) => {
  /** 教科書の弛張発振器。`see` の所を読む。 */
  async function oscillate({ part = 'Device/Q_NUJT_BEB 2N2646', isReversed = false, re, ce, see = 'e', analysis }: Options) {
    const source = [
      'parts:', `  VS: vsource ${isReversed ? '1,9 1,1' : '1,1 1,9'} 12`, '  G1: ground 1,9', `  RE: resistor 3,1 3,4 ${re}`, `  CE: capacitor 3,4 3,9 ${ce}`, `  Q1: kicad 8,5 ${part}`,
      '  R2: resistor 14,1 14,3 330', '  R1: resistor 14,7 14,9 47', `  out: port ${see === 'e' ? '3,4' : '14,7'}`,
      'wires:', '  - 1,1 -- 3,1 -- 14,1', '  - 1,9 -- 3,9 -- 14,9', '  - Q1.E |- 3,4', '  - Q1.B2 |- 14,3', '  - Q1.B1 |- 14,7',
      'spice:', `  analysis: ${analysis}`, '  CE: ic=0V', '',
    ].join('\n');
    const result = await simulate({ source, cards }, engine);
    expect(result.problems).toEqual([]);
    return (key: string): number | null => [...result.operating, ...result.measured].find((row) => row.key === key)?.value ?? null;
  }

  // 放電は 1 V あまりで止まり、ピークには接合の電圧が乗るので、よく使う近似 1 / (RE・CE・ln(1 / (1 − η))) より 7 % ほど高い。
  const expected = (seconds: number, peak: number, valley: number): number => 1 / (seconds * Math.log((12 - valley) / (12 - peak)));

  test.each([
    ['100k', '100n', 1e-2, 'tran 10u 200m'], ['100k', '10n', 1e-3, 'tran 10u 20m'], ['10k', '100n', 1e-3, 'tran 10u 20m'], ['100k', '1n', 1e-4, 'tran 1u 2m'],
  ])('2N2646 の弛張発振 (RE %s・CE %s) の周波数は、山と谷から出した式と合う (誤差 0.05 まで)', async (re, ce, seconds, analysis) => {
    const value = await oscillate({ re, ce, analysis });
    const [hertz, peak] = [value('out.hertz'), value('out.max')];
    if (hertz === null || peak === null) throw new Error('発振していません');
    // ピーク点: η・VBB (R2 と R1 の分だけ下がる) + 接合の電圧。
    expect(peak).toBeGreaterThan(7.7);
    expect(peak).toBeLessThan(8.2);
    expect(Math.abs(hertz / expected(seconds, peak, 1.1) - 1)).toBeLessThan(0.05);
  });

  test('B1 には正のパルスが出る', async () => {
    const value = await oscillate({ re: '100k', ce: '100n', see: 'b1', analysis: 'tran 10u 30m' });
    expect(value('out.max')).toBeGreaterThan(3);
    expect(value('out.min')).toBeLessThan(0.1);
  });

  test('RE が小さすぎると (谷点の電流を越えて流れ続ける)、オンのまま止まる', async () => {
    const value = await oscillate({ re: '1k', ce: '100n', analysis: 'tran 10u 20m' });
    expect(value('out.hertz')).toBeNull();
    expect(value('out.end')).toBeLessThan(2);
  });

  test('RE が大きすぎると (ピーク点の電流に届かない)、オフのまま止まる', async () => {
    const value = await oscillate({ re: '10M', ce: '1n', analysis: 'tran 100u 200m' });
    expect(value('out.hertz')).toBeNull();
    expect(value('out.end')).toBeGreaterThan(7);
  });

  test('2N2647 はスタンドオフ比が高いので、ピーク点が高い', async () => {
    const value = await oscillate({ part: 'Device/Q_NUJT_BEB 2N2647', re: '100k', ce: '100n', analysis: 'tran 10u 200m' });
    expect(value('out.max')).toBeGreaterThan(8.7);
    expect(value('out.hertz')).not.toBeNull();
  });

  test('P 型は、電源を逆にすると同じ周波数で発振する', async () => {
    const [n, p] = [await oscillate({ re: '100k', ce: '100n', analysis: 'tran 10u 200m' }),
      await oscillate({ part: 'Device/Q_PUJT_BEB 2N2646', isReversed: true, re: '100k', ce: '100n', analysis: 'tran 10u 200m' })];
    expect((p('out.hertz') ?? 0) / (n('out.hertz') ?? 1)).toBeCloseTo(1, 2);
    expect(p('out.min')).toBeCloseTo(-(n('out.max') ?? 0), 1);
  });

  /** エミッタに電流を流して、E と B1 の間の電圧を読む。`rb2` は B2 に入れる抵抗。 */
  async function emitter(part: string, vbb: number, amps: string, rb2 = '1m'): Promise<number> {
    const source = [
      'parts:', `  VB: vsource 14,1 14,9 ${vbb}`, `  RB: resistor 14,1 12,1 ${rb2}`, '  G1: ground 14,9', `  IE: isource 3,9 3,4 ${amps}`, `  Q1: kicad 8,5 Device/Q_NUJT_BEB ${part}`, '  out: port 3,4',
      'wires:', '  - 3,9 -- 14,9', '  - Q1.E |- 3,4', '  - Q1.B2 |- 12,1', '  - Q1.B1 |- 14,9', '',
    ].join('\n');
    const result = await simulate({ source, analysis: 'op', cards }, engine);
    expect(result.problems).toEqual([]);
    return result.operating.find((row) => row.key === 'v.out')?.value ?? Number.NaN;
  }

  test.each([
    // 型番、ピーク点の電流の上限 (25 V)、谷点の電流の範囲 (20 V、RB2 = 100 Ω)。
    ['2N2646', 5, ['4m', '6m']], ['2N2647', 2, ['8m', '18m']],
  ] as const)('%s の特性は、データシートの範囲に入る', async (part, peakMicro, [low, high]) => {
    // ピーク点より上では、電流を増やすと電圧が下がる (負性抵抗)。
    expect(await emitter(part, 25, `${peakMicro * 2}u`)).toBeLessThan(await emitter(part, 25, `${peakMicro}u`));
    // 谷点は `low` と `high` の間: 手前では下がり続け、先では上がり続ける。
    const [before, at] = [await emitter(part, 20, `${Number.parseFloat(low) * 0.9}m`, '100'), await emitter(part, 20, low, '100')];
    expect(at).toBeLessThan(before);
    const [past, further] = [await emitter(part, 20, high, '100'), await emitter(part, 20, `${Number.parseFloat(high) * 1.1}m`, '100')];
    expect(further).toBeGreaterThan(past);
    // エミッタの飽和電圧 (10 V、50 mA) は 2.5 V まで。
    expect(await emitter(part, 10, '50m')).toBeLessThan(2.5);
  });
});
