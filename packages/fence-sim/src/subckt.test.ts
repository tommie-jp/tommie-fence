import { readFileSync } from 'node:fs';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import { nativeVersion, testEngine, testWasm } from './engines/testing.ts';
import { processEngine } from './engines/process.ts';
import { reportOf } from './report.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

/** 渡された `.subckt` を、本物の ngspice に通す。 */

const engine = await testEngine();
afterAll(() => engine.dispose());

const valueOf = ({ measured, operating }: SimResult, key: string): number => [...measured, ...operating].find((row) => row.key === key)?.value ?? Number.NaN;

describe('UJT (examples/2N2646.sub)', () => {
  const UJT = readFileSync(new URL('../examples/2N2646.sub', import.meta.url), 'utf8');
  const pin = (number: string, name: string, x: number): string => `(pin passive line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
  // 記号は手で書いた物。ピンの番号と名前の並びだけを KiCad の UJT の記号に合わせた。
  const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Device/Q_NUJT_BEB': { text: `(kicad_symbol_lib (symbol "Q_NUJT_BEB" (symbol "Q_NUJT_BEB_1_1" ${pin('1', 'B2', 0)} ${pin('2', 'E', 5.08)} ${pin('3', 'B1', 10.16)})))` } } };
  const run = async (source: string, analysis: string): Promise<SimResult> => {
    const result = await simulate({ source, analysis, cards, models: { '2N2646': UJT }, subcircuits: true }, engine);
    expect(result.problems).toEqual([]);
    return result;
  };
  /** 弛張発振器: 12 V、RE、CE = 100 nF。 */
  const oscillator = (re: string): string => [
    'parts:', '  VBB: vsource 1,1 1,9 12', `  RE: resistor 3,1 3,4 ${re}`, '  CE: capacitor 3,4 3,9 100n', '  Q1: kicad 6,5 Device/Q_NUJT_BEB 2N2646', '  R1: resistor 8,7 8,9 47', '  out: port 4,4', '  G1: ground 1,9',
    'wires:', '  - 1,1 -- 3,1 -- 8,1 -- Q1.B2', '  - 3,4 -- 4,4', '  - 4,4 -- Q1.E', '  - Q1.B1 -- 8,7', '  - 1,9 -- 3,9 -- 8,9', 'spice:', '  CE: ic=0V', '',
  ].join('\n');
  /** エミッタに電流を流し込む。 */
  const curve = (volts: number): string => [
    'parts:', `  VBB: vsource 1,1 1,9 ${volts}`, '  I1: isource 3,9 3,4 1m', '  Q1: kicad 6,5 Device/Q_NUJT_BEB 2N2646', '  out: port 4,4', '  G1: ground 1,9',
    'wires:', '  - 1,1 -- 8,1 -- Q1.B2', '  - 3,4 -- 4,4', '  - 4,4 -- Q1.E', '  - Q1.B1 -- 8,9', '  - 1,9 -- 3,9 -- 8,9', '',
  ].join('\n');

  test.each([['10k', 'tran 1u 20m 10m'], ['100k', 'tran 10u 200m 100m'], ['1M', 'tran 100u 2s 1s']])('RE = %s で発振し、周期は谷から山まで充電する時間と合う', async (re, analysis) => {
    const result = await run(oscillator(re), analysis);
    const [low, high, hertz] = [valueOf(result, 'out.min'), valueOf(result, 'out.max'), valueOf(result, 'out.hertz')];
    // 山は η·VBB + 接合の電圧。R1 の分で少しだけ高い。
    expect(high).toBeGreaterThan(12 * 0.657);
    expect(high).toBeLessThan(12 * 0.657 + 0.7);
    const ohms = { '10k': 1e4, '100k': 1e5, '1M': 1e6 }[re] ?? Number.NaN;
    const period = ohms * 100e-9 * Math.log((12 - low) / (12 - high));
    expect(hertz * period).toBeCloseTo(1, 1);
  });

  test('RE が小さすぎると谷の電流を下回れず、大きすぎるとピークの電流に届かず、どちらも止まる', async () => {
    expect(valueOf(await run(oscillator('1k'), 'tran 1u 20m 10m'), 'out.pp')).toBeLessThan(0.01);
    expect(valueOf(await run(oscillator('4.7M'), 'tran 1m 20s 15s'), 'out.pp')).toBeLessThan(0.01);
  });

  test('静特性は、データシートの範囲に入る', async () => {
    const points = (result: SimResult): (readonly [number, number])[] => [...(result.figure ?? '').matchAll(/- (-?[\d.e-]+) (-?[\d.e-]+)$/gm)].map(([, x, y]) => [Number(x), Number(y)] as const);
    const extreme = (rows: readonly (readonly [number, number])[], pick: (a: number, b: number) => boolean) => rows.reduce((best, row) => (pick(row[1], best[1]) ? row : best));
    // 横軸は µA と mA。
    const [peak] = extreme(points(await run(curve(25), 'dc I1 0A 20u 100n')), (a, b) => a > b);
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThan(5);
    const [valley] = extreme(points(await run(curve(20), 'dc I1 0A 60m 200u')), (a, b) => a < b);
    expect(valley).toBeGreaterThan(4);
    expect(valley).toBeLessThan(59);
    expect(valueOf(await run(curve(10), 'dc I1 0A 50m 1m'), 'out.end')).toBeLessThan(2.5);
  });

  test('返すネットリストと文面には、中身を載せない', async () => {
    const result = await run(oscillator('100k'), 'op');
    expect(result.deck).toContain('* .subckt G_S1_2N2646 (渡されたモデル。中身は載せない)');
    expect(result.deck).not.toMatch(/GX_|\.ends|p1|4600|B__|BG__/);
    expect(JSON.stringify(result)).not.toMatch(/4600|DEMIT/);
    expect(reportOf('題', result, true)).toContain('渡された 2N2646 の .subckt で回します (.subckt の足=図のピン: E=E・B1=B1・B2=B2');
  });
});

/**
 * 組み直した行の書き方の全部を、**両方の** ngspice に読ませて、手計算と比べる。
 * WebAssembly 版は、読めない行があると返事をせずに止まることがある (時間切れになる)。
 */
const natives = (await nativeVersion()) === null ? [] : [processEngine()];
describe.each([testWasm(), ...natives].map((one) => [one.name, one] as const))('素子の行 (%s)', (_, each) => {
  afterAll(() => each.dispose());
  /** 足 a に 1 kΩ で 5 V、b は 2 V、c は GND。a の電圧を見る。 */
  const at = async (rows: string): Promise<number> => {
    const source = 'parts:\n  V1: vsource 1,1 1,9 5\n  V2: vsource 9,1 9,9 2\n  R1: resistor 1,1 4,1 1k\n  X1: nmos 5,5 DUT\n  out: port 4,2\n  G1: ground 1,9\nwires:\n  - 4,1 -- 4,2 -- X1.D\n  - 9,1 -- X1.G\n  - X1.S -- 5,9\n  - 1,9 -- 5,9 -- 9,9\nspice:\n  X1: nodes=D,G,S\n';
    const result = await simulate({ source, analysis: 'op', models: { DUT: `.subckt DUT a b c\n${rows}\n.ends` }, subcircuits: true }, each);
    expect(result.problems).toEqual([]);
    return valueOf(result, 'v.out');
  };
  test.each([
    ['R', 'R1 a c 1k TC=1m,1u', 2.5], ['C と L と K', 'L1 a x 1m IC=0\nL2 x c 1m\nK1 L1 L2 0.5\nC1 a c 1n IC=0\nR1 a c 1k', 0],
    ['V', 'V1 a x 1\nR1 x c 1k', 3], ['I', 'I1 a c 1m', 4], ['E', 'E1 a c b c 0.5', 1], ['G', 'G1 a c b c 1m', 3],
    ['F', 'V1 b x 0\nR1 x c 2k\nF1 a c V1 1', 4], ['H', 'V1 b x 0\nR1 x c 2k\nH1 a c V1 500', 0.5],
    ['E POLY', 'E1 a c POLY(1) (b,c) 1 0.5 0.25', 3], ['G POLY 2 入力', 'G1 a c POLY(2) (b,c) (b,c) 0 0 0 0 0.5m', 3],
    ['F POLY', 'V1 b x 0\nR1 x c 2k\nF1 a c POLY(1) V1 2', 3], ['H POLY', 'V1 b x 0\nR1 x c 2k\nH1 a c POLY(1) V1 1 500', 1.5],
    ['S が入る', 'S1 a c b c SM\n.model SM SW(VT=1 VH=0.1 RON=1k ROFF=1G)', 2.5], ['S が切れる', 'S1 a c b c SM ON\n.model SM SW(VT=3 VH=0.1 RON=1k ROFF=1G)', 5],
    ['X の入れ子', 'X1 a c S\n.ends\n.subckt S p q\nR1 p q 2k\nR2 p q 2k', 2.5],
  ])('%s', async (__, rows, volts) => expect(await at(rows)).toBeCloseTo(volts, 2));

  test('半導体の行 (大きさの鍵も) を読む', async () => {
    const between = async (rows: string, low: number, high: number): Promise<void> => {
      const volts = await at(rows);
      expect(volts).toBeGreaterThan(low);
      expect(volts).toBeLessThan(high);
    };
    await between('D1 a c DX 2 OFF\nD2 a c DX AREA=2 M=2\n.model DX D(IS=1n)', 0.2, 0.7);
    await between('RB b x 10k\nQ1 a x c QX 1 M=2\n.model QX NPN(BF=200)', 0, 0.3);
    await between('RB b x 10k\nQ1 a x c c QX\n.model QX NPN(BF=200)', 0, 0.3);
    await between('J1 a c c JX M=1\n.model JX NJF(VTO=-2 BETA=1m)', 0.1, 4);
    await between('M1 a b c c MX L=1u W=100u AD=1p AS=1p PD=1u PS=1u NRD=1 NRS=1 M=2\n.model MX NMOS(VTO=1 KP=1m)', 0, 0.5);
    await between('M1 a b c MX M=2\n.model MX VDMOS(VTO=1 KP=10)', 0, 0.1);
  });
});
