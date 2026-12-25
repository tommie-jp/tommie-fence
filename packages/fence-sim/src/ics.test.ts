import { afterAll, describe, expect, test } from 'vitest';
import type { Engine } from './core/types.ts';
import { processEngine } from './engines/process.ts';
import { nativeVersion, testWasm } from './engines/testing.ts';
import { simulate } from './simulate.ts';

/**
 * 内蔵の IC のモデル (circuit-fence の `spice/ics.ts`) を回し、**データシートの式と標準値**に照らす。
 * NE555 は TI SLFS022K、TLC555 は SLFS043K、LM358 は SLOS068AB、TL072 は SLOS080W、LM741 は SNOSC25D、NE5532 は SLOS075K、NJM4556A は日清紡の 2025-03-06 版、MCP6002 は Microchip DS20001733L、LM393 は SLCS005AH、78xx は SLVS056P、78Lxx は SLVS010X、LM317 は SLVS044Z。
 * 合わないと分かっている所は `docs/01-syntax.md` の「内蔵の IC」に書いてある。
 *
 * WebAssembly 版では常に、ネイティブ版は ngspice のある機械でだけ回す (版が違うと、式の素子とスイッチの解き方が変わりうる)。
 */
const native = await nativeVersion();
const ENGINES: readonly (readonly [string, Engine])[] = [
  ['WebAssembly 版', testWasm()],
  ...(native === null ? [] : [[`ネイティブ版 ${native}`, processEngine()] as const]),
];
afterAll(async () => {
  for (const [, engine] of ENGINES) await engine.dispose();
});

/** `share` の割合の中で合う。 */
const near = (value: number, expected: number, share: number): void => {
  expect(Math.abs(value / expected - 1), `${value} と ${expected}`).toBeLessThan(share);
};

describe.each(ENGINES)('%s', (_, engine) => {
  /** 上の線 (n,1) が電源、下の線 (n,9) が GND の図を回して、読み値の引き方を返す。 */
  async function run(vcc: number, parts: readonly string[], wires: readonly string[], analysis: string, spice: readonly string[] = []) {
    const source = [
      'parts:', `  VS: vsource 1,1 1,9 ${vcc}`, '  G1: ground 1,9', ...parts.map((line) => `  ${line}`),
      'wires:', ...['1,1 -- 14,1', '1,9 -- 14,9', ...wires].map((line) => `  - ${line}`),
      'spice:', `  analysis: ${analysis}`, ...spice.map((line) => `  ${line}`), '',
    ].join('\n');
    const result = await simulate({ source }, engine);
    expect(result.problems).toEqual([]);
    return (key: string): number => {
      const found = [...result.operating, ...result.measured].find((row) => row.key === key)?.value;
      if (found === null || found === undefined) throw new Error(`${key} がありません (${[...result.operating, ...result.measured].map((row) => row.key).join(' ')})`);
      return found;
    };
  }

  const TIMER = ['U1.8 -- 1,1', 'U1.4 -- 1,1', 'U1.1 -- 5,9'];
  const astable = (ra: string, rb: string, c: string, model = 'NE555'): readonly [string[], string[]] => [
    [`U1: dip8 5,5 ${model}`, `RA: resistor 2,1 2,3 ${ra}`, `RB: resistor 2,3 2,6 ${rb}`, `C1: capacitor 2,6 2,9 ${c}`, 'C2: capacitor 7,7 7,9 10n', 'RL: resistor 12,3 12,9 10k', 'out: port 12,3'],
    [...TIMER, 'U1.7 -- 2,3', 'U1.6 -- 2,6', 'U1.2 -- 2,6', 'U1.5 -- 7,7', 'U1.3 -- 12,3'],
  ];

  describe('NE555・TLC555', () => {
    test.each([
      ['10k', '47k', '10n', 5, 'tran 10u 10m'], ['4.7k', '10k', '100n', 9, 'tran 50u 30m'], ['100k', '1M', '1u', 12, 'tran 50m 20s'], ['10k', '1k', '1u', 5, 'tran 100u 150m'],
    ])('無安定 (RA %s・RB %s・C %s・%d V) の周波数と H の割合は、f = 1.44 / ((RA + 2RB) C) の 2 %% 以内', async (ra, rb, c, vcc, analysis) => {
      const scale: Readonly<Record<string, number>> = { k: 1e3, M: 1e6, n: 1e-9, u: 1e-6 };
      const [a, b, farads] = [ra, rb, c].map((text) => Number.parseFloat(text) * (scale[text.slice(-1)] ?? 1)) as [number, number, number];
      const value = await run(vcc, ...astable(ra, rb, c), analysis);
      near(value('out.hertz'), 1 / (Math.LN2 * (a + 2 * b) * farads), 0.02);
      near(value('out.high'), (100 * (a + b)) / (a + 2 * b), 0.02);
    });

    test('粗い刻み (1 周期に 20 点) でも、止まらずに同じ周波数で発振する', async () => {
      const value = await run(5, ...astable('10k', '100k', '10n'), 'tran 70u 30m');
      near(value('out.hertz'), 1 / (Math.LN2 * 210e3 * 10e-9), 0.02);
    });

    test('TLC555 も同じ式で、出力は電源いっぱいまで振れる', async () => {
      const value = await run(5, ...astable('10k', '47k', '10n', 'TLC555'), 'tran 10u 10m');
      near(value('out.hertz'), 1 / (Math.LN2 * 104e3 * 10e-9), 0.02);
      expect(value('out.max')).toBeGreaterThan(4.8);
    });

    test('ic= で始めても (動作点を求めずに) 発振する', async () => {
      const value = await run(5, ...astable('10k', '47k', '10n'), 'tran 10u 10m', ['C1: ic=0V']);
      near(value('out.hertz'), 1 / (Math.LN2 * 104e3 * 10e-9), 0.02);
    });

    test('単安定の幅は 1.1 RA C の 1 % 以内', async () => {
      // 100 Hz の 2 % だけ低いトリガー。10 ms ごとに 1.1 × 10k × 100n = 1.1 ms の H が出る。
      const parts = ['U1: dip8 5,5 NE555', 'RA: resistor 2,1 2,5 10k', 'C1: capacitor 2,5 2,9 100n', 'V1: square 9,5 9,9 2.5', 'RL: resistor 12,3 12,9 10k', 'out: port 12,3'];
      const value = await run(5, parts, [...TIMER, 'U1.7 -- 2,5', 'U1.6 -- 2,5', 'U1.2 -- 9,5', 'U1.3 -- 12,3'], 'tran 10u 40m', ['V1: freq=100 offset=2.5 duty=98%']);
      near(value('out.mean') / value('out.max'), Math.log(3) * 1e-3 / 10e-3, 0.02);
    });

    test('CONT に電圧を掛けると、しきい値がその電圧と半分になる', async () => {
      const [parts, wires] = astable('10k', '47k', '10n');
      const value = await run(5, [...parts, 'V3: vsource 8,7 8,9 2.5'], [...wires, '7,7 -- 8,7'], 'tran 10u 10m');
      near(value('out.hertz'), 1 / (10e-9 * (57e3 * Math.log((5 - 1.25) / (5 - 2.5)) + 47e3 * Math.LN2)), 0.02);
    });

    const still = (trig: string, load: string, extra: readonly string[] = []): readonly [string[], string[]] => [
      ['U1: dip8 5,5 NE555', load, 'out: port 12,3', 'RD: resistor 9,1 9,5 100k'],
      ['U1.8 -- 1,1', 'U1.1 -- 5,9', `U1.2 -- ${trig}`, `U1.6 -- ${trig}`, 'U1.3 -- 12,3', 'U1.7 -- 9,5', ...(extra.length === 0 ? ['U1.4 -- 1,1'] : extra)],
    ];

    test.each([[5, 3.3], [15, 13.3]])('H の出力は、%d V・100 mA で標準 %d V', async (vcc, expected) => {
      const value = await run(vcc, ...still('5,9', 'I1: isource 12,3 12,9 100m'), 'op');
      expect(value('v.out')).toBeCloseTo(expected, 1);
    });

    test.each([['10m', 0.1, 0.02], ['50m', 0.4, 0.06]])('L の出力は、15 V・%sA で標準 %d V', async (amps, expected, off) => {
      const value = await run(15, ...still('1,1', `I1: isource 12,1 12,3 ${amps}`), 'op');
      expect(Math.abs(value('v.out') - expected)).toBeLessThan(off);
    });

    test.each([[5, '1,1', 3e-3], [15, '1,1', 10e-3], [5, '5,9', 2e-3], [15, '5,9', 9e-3]])('無負荷の消費電流は、%d V・TRIG を %s につないで標準 %d A', async (vcc, trig, expected) => {
      const value = await run(vcc, ...still(trig, 'RL: resistor 12,3 12,9 1M'), 'op');
      expect(Math.abs(value('i.VS') - expected)).toBeLessThan(0.3e-3);
    });

    test('放電の足は 8 mA で標準 0.15 V、RESET が低ければ TRIG が低くても L', async () => {
      const value = await run(5, ['U1: dip8 5,5 NE555', 'I1: isource 9,1 9,5 8m', 'dis: port 9,5', 'RL: resistor 12,3 12,9 1k', 'out: port 12,3'],
        ['U1.8 -- 1,1', 'U1.1 -- 5,9', 'U1.2 -- 5,9', 'U1.6 -- 5,9', 'U1.3 -- 12,3', 'U1.7 -- 9,5', 'U1.4 -- 5,9'], 'op');
      expect(value('v.dis')).toBeCloseTo(0.15, 1);
      expect(value('v.out')).toBeLessThan(0.01);
    });
  });

  describe('オペアンプ', () => {
    /** 非反転の増幅。入口は V1、電源は VS と (負の電源があれば) VE。 */
    const amp = (model: string, input: string, rf: string, rg: string, load = 'RL: resistor 12,3 12,9 10k', vee = 0): readonly [string[], string[]] => [
      [`U1: dip8 5,5 ${model}`, `V1: ${input}`, `RF: resistor 8,3 12,3 ${rf}`, ...(rg === '' ? [] : [`RG: resistor 8,3 8,9 ${rg}`]), load, 'out: port 12,3',
        ...(vee === 0 ? [] : [`VE: vsource 5,9 5,12 ${vee}`])],
      ['U1.8 -- 1,1', `U1.4 -- ${vee === 0 ? '5,9' : '5,12'}`, 'U1.3 -- 3,3', 'U1.2 -- 8,3', 'U1.1 -- 12,3'],
    ];

    test('5 V の LM358 を 100 倍にして 1 V を入れても、出力は電源 − 1.5 V で止まる (理想のモデルでは 100 V だった)', async () => {
      const value = await run(5, ...amp('LM358', 'vsource 3,3 3,9 1', '100k', '1k', 'RL: resistor 12,3 12,9 2k'), 'op');
      expect(value('v.out')).toBeCloseTo(3.5, 1);
    });

    test('opamp の記号でも、電源の電圧を書けば同じ所で止まる', async () => {
      const value = await run(5, ['U1: opamp 5,3 +up LM358', 'V1: vsource 3,3 3,9 1', 'RF: resistor 8,3 12,3 100k', 'RG: resistor 8,3 8,9 1k', 'RL: resistor 12,3 12,9 2k', 'out: port 12,3'],
        ['U1.+ -- 3,3', 'U1.- -- 8,3', 'U1.out -- 12,3'], 'op', ['U1: vp=5 vn=0']);
      expect(value('v.out')).toBeCloseTo(3.5, 1);
    });

    test('LM358 の L は、GND への 10 kΩ で標準 5 mV。200 mV で吸い込めるのは 30 µA', async () => {
      const low = await run(5, ...amp('LM358', 'vsource 3,3 3,9 0', '100k', '1k'), 'op');
      expect(low('v.out')).toBeLessThan(0.02);
      // − 入力を + 入力より 1 V 高くして、出力に 30 µA を流し込む。
      const weak = await run(5, ['U1: dip8 5,5 LM358', 'V1: vsource 3,3 3,9 1', 'I1: isource 12,1 12,3 30u', 'out: port 12,3'], ['U1.8 -- 1,1', 'U1.4 -- 5,9', 'U1.3 -- 5,9', 'U1.2 -- 3,3', 'U1.1 -- 12,3'], 'op');
      expect(Math.abs(weak('v.out') - 0.2)).toBeLessThan(0.02);
    });

    test('±15 V の TL072 は ±13.5 V まで', async () => {
      const [parts, wires] = amp('TL072', 'sine 3,3 3,9 1', '100k', '1k', undefined, 15);
      const value = await run(15, parts, wires, 'tran 5u 5m', ['V1: freq=1k']);
      expect(value('out.max')).toBeCloseTo(13.5, 0);
      expect(value('out.min')).toBeCloseTo(-13.5, 0);
      expect(value('out.clipped')).toBe(1);
    });

    test.each([['LM358', 0.7e6], ['TL072', 5.25e6], ['NE5532', 12e6], ['NJM4556A', 8e6]])('%s の 101 倍の増幅の −3 dB は、GBW / 101 の 2 %% 以内', async (model, gbw) => {
      const [parts, wires] = amp(model, 'sine 3,3 3,9 10m', '100k', '1k', undefined, 15);
      const value = await run(15, parts, wires, 'ac dec 40 10 10M');
      expect(value('peakDb')).toBeCloseTo(20 * Math.log10(101), 1);
      near(value('highHz'), gbw / 101, 0.02);
    });

    test.each([['LM358', 0.3e6], ['TL072', 20e6], ['NE5532', 5e6], ['NJM4556A', 3e6]])('%s の利得 1 の回路は、スルーレート %d V/s でしか動かない', async (model, slew) => {
      // ±10 V の方形波を、半周期に 10 V しか動けない速さで入れる。出口は p-p 10 V の三角波になる。
      const hertz = slew / 20;
      const [parts, wires] = amp(model, 'square 3,3 3,9 10', '1', '', undefined, 15);
      const micro = (seconds: number): string => `${(seconds * 1e6).toPrecision(3)}u`;
      const value = await run(15, parts, wires, `tran ${micro(1 / hertz / 100)} ${micro(8 / hertz)}`, [`V1: freq=${hertz}`]);
      near(value('out.pp'), 10, 0.05);
    });

    test('±15 V の NJM4556A は、150 Ω の負荷で標準の ±11 V、2 kΩ で ±13.5 V', async () => {
      const top = async (load: string): Promise<number> => {
        const [parts, wires] = amp('NJM4556A', 'vsource 3,3 3,9 1', '100k', '1k', `RL: resistor 12,3 12,9 ${load}`, 15);
        return (await run(15, parts, wires, 'op'))('v.out');
      };
      expect(Math.abs((await top('150')) - 11)).toBeLessThan(0.3);
      expect(Math.abs((await top('2k')) - 13.5)).toBeLessThan(0.2);
    });

    test('LM741 は 1 回路。±15 V・10 kΩ で ±14 V まで、出力の短絡は 25 mA を越えない', async () => {
      const wires = ['U1.7 -- 1,1', 'U1.4 -- 5,12', 'U1.3 -- 3,3', 'U1.2 -- 8,3', 'U1.6 -- 12,3'];
      const top = async (load: string): Promise<number> => {
        const [parts] = amp('LM741', 'vsource 3,3 3,9 1', '100k', '1k', `RL: resistor 12,3 12,9 ${load}`, 15);
        return (await run(15, parts, wires, 'op'))('v.out');
      };
      expect(Math.abs((await top('10k')) - 14)).toBeLessThan(0.2);
      const shorted = await top('1');
      expect(shorted).toBeGreaterThan(0.018);
      expect(shorted).toBeLessThan(0.026);
    });

    test('無負荷の消費電流は、LM358 の 2 回路で 0.7 mA', async () => {
      const value = await run(5, ['U1: dip8 5,5 LM358', 'V1: vsource 3,3 3,9 2.5', 'out: port 12,3', 'o2: port 13,5'],
        ['U1.8 -- 1,1', 'U1.4 -- 5,9', 'U1.3 -- 3,3', 'U1.2 -- 12,3', 'U1.1 -- 12,3', 'U1.5 -- 3,3', 'U1.6 -- 13,5', 'U1.7 -- 13,5'], 'op');
      expect(Math.abs(value('i.VS') - 0.7e-3)).toBeLessThan(0.15e-3);
    });

    test('5 V の MCP6002 は、電源の 25 mV 手前まで振れ、GBW は 1 MHz', async () => {
      const high = await run(5, ...amp('MCP6002', 'vsource 3,3 3,9 1', '100k', '1k'), 'op');
      expect(high('v.out')).toBeGreaterThan(4.95);
      expect(high('v.out')).toBeLessThan(4.985);
      const value = await run(5, ...amp('MCP6002', 'sine 3,3 3,9 1m', '100k', '1k'), 'ac dec 40 10 10M', ['V1: offset=10m']);
      near(value('highHz'), 1e6 / 101, 0.02);
    });

    test('正帰還の発振 (R 10k・C 10n) の周期は、2RC ln 3 の 5 % 以内', async () => {
      const parts = ['U1: opamp 5,3', 'R1: resistor 3,2 3,9 10k', 'R2: resistor 3,2 12,2 10k', 'R3: resistor 4,4 12,4 10k', 'C1: capacitor 4,4 4,9 10n', 'out: port 12,3'];
      const value = await run(5, parts, ['U1.+ -- 3,2', 'U1.- -- 4,4', 'U1.out -- 12,3', '12,2 -- 12,4'], 'tran 1u 5m', ['U1: vp=10 vn=-10', 'C1: ic=1V']);
      near(value('out.hertz'), 1 / (2 * 1e-4 * Math.log(3)), 0.05);
    });
  });

  describe('比較器 (LM393)', () => {
    const compare = (input: string, load: string): readonly [string[], string[]] => [
      ['U1: dip8 5,5 LM393', `V1: ${input}`, 'V2: vsource 8,3 8,9 2.5', load, 'out: port 12,3'],
      ['U1.8 -- 1,1', 'U1.4 -- 5,9', 'U1.3 -- 3,3', 'U1.2 -- 8,3', 'U1.1 -- 12,3'],
    ];

    test('+ 側が高ければ引き上げの抵抗で電源まで、低ければ 0 V の近くまで動く。5 mV の差で切り替わる', async () => {
      const at = async (volts: string): Promise<number> => (await run(5, ...compare(`vsource 3,3 3,9 ${volts}`, 'RL: resistor 12,1 12,3 10k'), 'op'))('v.out');
      expect(await at('2.505')).toBeCloseTo(5, 2);
      expect(await at('2.495')).toBeLessThan(0.05);
    });

    test.each([['4m', 0.15, 0.01], ['16m', 1.5, 0.05]])('%sA を吸わせた出力は、標準 %d V', async (amps, expected, off) => {
      const value = await run(5, ...compare('vsource 3,3 3,9 1.5', `I1: isource 12,1 12,3 ${amps}`), 'op');
      expect(Math.abs(value('v.out') - expected)).toBeLessThan(off);
    });

    test('引き上げの抵抗が無ければ、出力は上がらない', async () => {
      const value = await run(5, ...compare('vsource 3,3 3,9 5', 'RL: resistor 12,3 12,9 10k'), 'op');
      expect(Math.abs(value('v.out'))).toBeLessThan(0.01);
    });

    test('消費電流は、2 回路で標準 0.8 mA', async () => {
      const [parts, wires] = compare('vsource 3,3 3,9 5', 'RL: resistor 12,1 12,3 10k');
      const value = await run(5, [...parts, 'RM: resistor 13,1 13,5 10k'], [...wires, 'U1.5 -- 3,3', 'U1.6 -- 8,3', 'U1.7 -- 13,5'], 'op');
      expect(Math.abs(value('i.VS') - 0.8e-3)).toBeLessThan(0.1e-3);
    });

    test('正弦波を方形波にし、応答は標準 1.3 µs (それより短いパルスは通らない)', async () => {
      const [parts, wires] = compare('sine 3,3 3,9 1', 'RL: resistor 12,1 12,3 5.1k');
      const value = await run(5, parts, wires, 'tran 100n 200u', ['V1: freq=100k offset=2.5']);
      near(value('out.mean'), 2.5, 0.05);
      expect(value('out.max')).toBeGreaterThan(4.9);
      const lowest = async (duty: string): Promise<number> => {
        const [pulse, lines] = compare('square 3,3 3,9 1', 'RL: resistor 12,1 12,3 5.1k');
        return (await run(5, pulse, lines, 'tran 50n 400u', [`V1: freq=10k offset=2.5 duty=${duty}`]))('out.min');
      };
      expect(await lowest('98.85%')).toBeGreaterThan(4.5);
      expect(await lowest('98.4%')).toBeLessThan(1);
    });

    test.each([[5, '10n', 'tran 5u 20m'], [12, '100n', 'tran 50u 200m'], [5, '100p', 'tran 100n 200u']])('正帰還の発振 (%d V・C %s) は、釣り合ったまま止まらずに始まり、周期は 2RC ln 2 と応答の遅れから出した値に合う', async (vcc, farads, analysis) => {
      const parts = ['U1: dip8 5,5 LM393', 'RA: resistor 3,1 3,3 100k', 'RB: resistor 3,3 3,9 100k', 'RF: resistor 3,3 12,3 100k', 'RT: resistor 8,3 12,2 100k', 'CT: capacitor 8,3 8,9 '
        + farads, 'RL: resistor 12,1 12,3 1k', 'out: port 12,3'];
      const value = await run(vcc, parts, ['3,1 -- 1,1', 'U1.8 -- 1,1', 'U1.4 -- 5,9', 'U1.3 -- 3,3', 'U1.2 -- 8,3', 'U1.1 -- 12,3', '12,2 -- 12,3'], analysis);
      const [seconds, delay] = [Number.parseFloat(farads) * (farads.endsWith('p') ? 1e-12 : 1e-9) * 1e5, 1.3e-6];
      // しきい値は電源の 1/3 と 2/3。応答が遅れる間に行き過ぎた分だけ、戻りも長い。
      const half = delay + seconds * Math.log(3 - Math.exp(-delay / seconds));
      near(value('out.hertz'), 1 / (2 * half), 0.05);
      near(value('out.high'), 50, 0.05);
    });
  });

  describe('三端子レギュレーター', () => {
    const fixed = (model: string, amps: string): readonly [string[], string[]] => [
      [`U1: regulator 5,3 ${model}`, `I1: isource 12,3 12,9 ${amps}`, 'out: port 12,3'], ['1,1 -- U1.in', 'U1.gnd -- 5,9', 'U1.out -- 12,3'],
    ];

    test.each([['7805', 10, 5], ['7812', 19, 12], ['7815', 23, 15], ['78L05', 10, 5], ['78L12', 19, 12]])('%s は %d V を入れて %d V の 1 %% 以内', async (model, vin, expected) => {
      near((await run(vin, ...fixed(model, '40m'), 'op'))('v.out'), expected, 0.01);
    });

    test('7805 の負荷の変化 (5 mA〜1.5 A) は標準 15 mV、入力の変化 (7〜25 V) は標準 3 mV', async () => {
      const at = async (vin: number, amps: string): Promise<number> => (await run(vin, ...fixed('7805', amps), 'op'))('v.out');
      expect(Math.abs(await at(10, '5m') - await at(10, '1.5A') - 15e-3)).toBeLessThan(3e-3);
      expect(Math.abs(await at(25, '500m') - await at(7.1, '500m') - 3e-3)).toBeLessThan(1.5e-3);
    });

    test('7805 は、入力が 7 V を下回ると出力も下がり、入力より 2 V 低い', async () => {
      expect((await run(6, ...fixed('7805', '1A'), 'op'))('v.out')).toBeCloseTo(4, 1);
    });

    test('7805 の消費電流は標準 4.2 mA。無負荷でも 5 V のまま', async () => {
      const value = await run(10, ['U1: regulator 5,3 7805', 'C1: capacitor 12,3 12,9 100u', 'out: port 12,3'], ['1,1 -- U1.in', 'U1.gnd -- 5,9', 'U1.out -- 12,3'], 'op');
      expect(value('v.out')).toBeCloseTo(5, 2);
      expect(Math.abs(value('i.VS') - 4.2e-3)).toBeLessThan(0.1e-3);
    });

    test.each([['7805', 10, 78], ['7812', 19, 71], ['78L05', 13, 49], ['78L12', 20, 42]])('%s のリプル除去は、120 Hz で標準の値 (%d V を入れて %d dB) の 2 dB 以内', async (model, vin, expected) => {
      const parts = [`U1: regulator 5,3 ${model}`, 'V1: sine 3,3 1,1 1', 'RL: resistor 12,3 12,9 220', 'out: port 12,3'];
      const value = await run(vin, parts, ['3,3 -- U1.in', 'U1.gnd -- 5,9', 'U1.out -- 12,3'], 'ac dec 5 100 1k');
      expect(Math.abs(-value('peakDb') - expected)).toBeLessThan(2);
    });

    test.each([['240', '720', 12], ['240', '2k', 18], ['220', '0.001', 6]])('LM317 (R1 %s・R2 %s) は VO = 1.25 (1 + R2/R1) + 50 µA × R2 の 0.5 %% 以内', async (r1, r2, vin) => {
      const parts = ['U1: regulator 5,3 LM317', `R1: resistor 8,3 8,6 ${r1}`, `R2: resistor 8,6 8,9 ${r2}`, 'RL: resistor 12,3 12,9 100', 'out: port 12,3'];
      const value = await run(vin, parts, ['1,1 -- U1.in', 'U1.gnd -- 8,6', 'U1.out -- 8,3', '8,3 -- 12,3'], 'op');
      const [a, b] = [Number(r1), r2 === '2k' ? 2000 : Number(r2)];
      near(value('v.out'), 1.25 * (1 + b / a) + 50e-6 * b, 0.005);
    });

    test('リプルの乗った入力を平らにする (時間波形)', async () => {
      const parts = ['U1: regulator 5,3 7805', 'V1: sine 3,3 1,1 1', 'RL: resistor 12,3 12,9 100', 'C1: capacitor 13,3 13,9 100u', 'out: port 12,3'];
      const value = await run(10, parts, ['12,3 -- 13,3', '3,3 -- U1.in', 'U1.gnd -- 5,9', 'U1.out -- 12,3'], 'tran 50u 50m', ['V1: freq=100']);
      expect(value('out.pp')).toBeLessThan(1e-3);
      expect(value('out.mean')).toBeCloseTo(5, 2);
    });
  });

  test('IC と負荷の全部が 1 つの図にあっても回る (7805 → NE555 → LM358 のバッファ)', async () => {
    const [parts, wires] = astable('10k', '47k', '10n');
    const move = (line: string): string => line.replace(/^(RA: resistor )2,1/, '$115,1').replace('U1.8 -- 1,1', 'U1.8 -- 15,1').replace('U1.4 -- 1,1', 'U1.4 -- 15,1');
    const value = await run(12, [
      ...parts.filter((line) => !/^(out|RA)/.test(line)), 'RA: resistor 15,1 2,3 10k', 'U2: regulator 14.5,4 7805', 'C9: capacitor 15,1 15,9 100n',
      'U3: dip8 10,5 LM358', 'R9: resistor 16,3 16,9 1k', 'out: port 16,3',
    ], [
      ...wires.map(move), '1,1 -- U2.in', 'U2.gnd -- 14,9', 'U2.out -- 15,1', '14,9 -- 16,9', 'U3.8 -- 1,1', 'U3.4 -- 10,9', 'U3.3 -- 12,3', 'U3.2 -- 16,3', 'U3.1 -- 16,3',
    ], 'tran 10u 10m');
    near(value('out.hertz'), 1 / (Math.LN2 * 104e3 * 10e-9), 0.02);
    expect(value('out.max')).toBeCloseTo(3.7, 1);
  });
});
