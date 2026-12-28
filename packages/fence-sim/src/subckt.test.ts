import { readFileSync } from 'node:fs';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import { readGivenSubckt } from 'circuit-fence/src/core/spice/givenSubckt.ts';
import { evaluateExpr, parseExpr, resolveExpr } from 'circuit-fence/src/core/spice/subcktExpr.ts';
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
    const result = await simulate({ source, analysis, cards, models: { '2N2646': UJT } }, engine);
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
    const result = await simulate({ source, analysis: 'op', models: { DUT: `.subckt DUT a b c\n${rows}\n.ends` } }, each);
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

  test.each([
    ['R のモデル', 'R1 a c RM 500\n.model RM RES(R=2 TC1=1m)', 2.5], ['R の式', 'R1 a c R={500*V(b)}', 2.5],
    ['L の寄生', 'L1 a c 1m Rser=1k', 2.5], ['C の寄生', 'C1 a c 1n Rpar=1k Rser=1', 2.5],
    ['コイル 3 つの K', 'L1 a x 1m\nL2 x y 1m\nL3 y c 1m\nK1 L1 L2 L3 0.5\nR1 a c 1k', 0],
    ['B の電流', 'B1 a c I={V(b)*1m}', 3], ['B の寄生', 'B1 a c I=0 Rpar=1k tripdt=1n', 2.5], ['E の VALUE', 'E1 a c VALUE={LIMIT(V(b)*10,0,3)}', 3],
    ['G の TABLE', 'G1 a c TABLE {V(b)} = (0,0) (4,4m)', 3], ['素子の電流', 'R1 b c 2k\nH1 a c VX 0\nVX z 0 0\nRz z 0 1\nB2 q 0 V=I(R1)*1k\nRq q 0 1\nRa a c 1g', 0],
    ['W が入る', 'V1 b x 0\nR1 x c 1k\nW1 a c V1 WM\n.model WM CSW(IT=1m IH=0.1m RON=1k ROFF=1G)', 2.5],
    ['VSWITCH が入る', 'S1 a c b c SM\n.model SM VSWITCH(VON=1 VOFF=0 RON=1k ROFF=1G)', 2.5], ['VSWITCH が切れる', 'S1 a c b c SM\n.model SM VSWITCH(VON=5 VOFF=3 RON=1k ROFF=1G)', 5],
    // 入と切の真ん中では、抵抗は両方の相乗平均 (√(10·100k) = 1 kΩ)。
    ['VSWITCH の途中', 'S1 a c b c SM\n.model SM VSWITCH(VON=3 VOFF=1 RON=10 ROFF=100k)', 2.5],
    ['ISWITCH が入る', 'V1 b x 0\nR1 x c 1k\nW1 a c V1 WM\n.model WM ISWITCH(ION=1m IOFF=0 RON=1k ROFF=1G)', 2.5],
    ['LTspice の理想ダイオード', 'D1 a c DI\n.model DI D(Ron=1k Roff=1G Vfwd=1)', 3], ['その逆の降伏', 'D1 c a DI\n.model DI D(Ron=1 Roff=1G Vfwd=1 Vrev=3 Rrev=1k)', 4],
    ['伝送線路', 'T1 a c d c Z0=50 TD=1n\nR1 d c 1k', 2.5], ['時刻で動く電源の始め', 'V1 a c PULSE(2 5 1u 1n 1n 1u 2u)', 2], ['PARAMS と .func', 'X1 a c S PARAMS: R={half(2k)}\n.func half(x) {x/2}\n.ends\n.subckt S p q PARAMS: R=1\nR1 p q {R}', 2.5],
    ['VDMOS でないゲートの抵抗', 'M1 a b c c MX\n.model MX NMOS(VTO=1 KP=1m L=1u W=1u RG=10)\nRx a c 1g', 4.5],
  ])('方言の書き方: %s', async (__, rows, volts) => {
    if (volts === 0) expect(await at(rows)).toBeGreaterThanOrEqual(0);
    else expect(await at(rows)).toBeCloseTo(volts, 1);
  });

  test('式は、自分の計算と同じ答えになる (負の数の累乗・表の外・条件も)', async () => {
    const written = [
      'V(a)+V(b)*2-1', 'V(a)/V(b)', '-V(a)**2', 'V(a)**2', 'V(a)**3', 'V(a)**0.5', 'V(a)**-1', 'V(a)^2', 'pow(V(b),3)', 'pwr(V(a),1.5)', 'pwrs(V(a),1.5)', '2**V(a)', '(V(a)>V(b))*3+1',
      'V(a)>=V(b) & V(b)<5', 'V(a)>0 | V(b)>0', '!(V(a)>0)', '(V(a)>0)^(V(b)>0)', 'if(V(a)>0,V(b),2)', 'V(a)>0?V(b)>0?1:2:3', 'sqrt(abs(V(a)))', 'exp(V(a))', 'ln(abs(V(a)))', 'log(abs(V(a)))', 'log10(abs(V(a)))',
      'sin(V(a))', 'cos(V(a))', 'tan(V(a))', 'atan(V(a))', 'asin(V(a)/10)', 'acos(V(a)/10)', 'atan2(V(a),V(b))', 'sinh(V(a))', 'cosh(V(a))', 'tanh(V(a))', 'floor(V(a))', 'ceil(V(a))', 'int(V(a))', 'sgn(V(a))',
      'min(V(a),V(b))', 'max(V(a),V(b))', 'limit(V(a),-1,1)', 'limit(V(a),1,-1)', 'u(V(a))', 'stp(V(a))', 'uramp(V(a))', 'buf(V(a))', 'inv(V(a))', 'hypot(V(a),V(b))', 'table(V(a),-2,5,0,1,2,7)', 'table(V(a),-0.5,1,0.5,2)', 'V(a,b)*2',
    ];
    const none = { number: () => null, func: () => null };
    for (const [a, b] of [[3, 2], [-3, 2], [0.7, -1.3], [-0.4, -2.2]] as const) {
      const volts = { a, b };
      const known = written.map((text) => evaluateExpr(resolveExpr(parseExpr(text), none), (plus, minus) => volts[plus as 'a'] - (minus === null ? 0 : volts[minus as 'a'])));
      const usable = written.flatMap((text, index) => (Number.isFinite(known[index]) ? [{ text, index, value: known[index] as number }] : []));
      const read = readGivenSubckt('X', `.subckt X a b ${usable.map(({ index }) => `o${index}`).join(' ')}\n${usable.map(({ text, index }) => `B${index} o${index} 0 V=${text}\nR${index} o${index} 0 1k`).join('\n')}\nRa a 0 1k\nRb b 0 1k\n.ends`);
      if (!read.ok) throw new Error(read.message);
      const deck = ['* t', `V1 a 0 ${a}`, `V2 b 0 ${b}`, `X1 a b ${usable.map(({ index }) => `o${index}`).join(' ')} S`, `.subckt S ${read.subckt.pins.map((_, index) => `p${index + 1}`).join(' ')}`, ...read.subckt.body, '.ends', ...read.subckt.extra, '.op', '.end', ''];
      const ran = await each.run(deck.join('\n'), { timeoutMs: 10_000, maxValues: 100_000 });
      if (!ran.ok) throw new Error(ran.message);
      for (const { text, index, value } of usable) {
        const got = ran.vectors.find(({ name }) => name === `v(o${index})`)?.real[0];
        expect(Math.abs((got ?? Number.NaN) - value), `${text} (a=${a} b=${b}): ${got} と ${value}`).toBeLessThan(1e-6 * Math.max(1, Math.abs(value)));
      }
    }
  });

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
