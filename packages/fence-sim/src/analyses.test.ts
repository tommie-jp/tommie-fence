import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { extractCircuitFences } from 'circuit-fence/src/core';
import { renderGraph } from 'graph-fence/src/core';
import type { Engine } from './core/types.ts';
import { wasmEngine } from './engines/wasm.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

/** 足した解析 (`fft` `noise` `pz` …) を、手計算か、別の解析で出した同じ数と突き合わせる。 */
const engine = wasmEngine({ worker: new URL('./engines/wasmWorker.mjs', import.meta.url) });
afterAll(() => engine.dispose());

const markdown = readFileSync(new URL('../../circuit-fence/examples/26-spice.md', import.meta.url), 'utf8');
const [DIVIDER, LOWPASS, , AMPLIFIER] = extractCircuitFences(markdown).map(({ source }) => source) as [string, string, string, string];

const run = async (source: string, analysis: string, more: object = {}): Promise<SimResult> => {
  const result = await simulate({ source, analysis, ...more }, engine);
  expect(result.problems).toEqual([]);
  return result;
};
const value = ({ measured, operating }: SimResult, key: string): number => [...operating, ...measured].find((row) => row.key === key)?.value ?? NaN;
const near = (actual: number, expected: number, share = 0.01): void => expect(Math.abs(actual / expected - 1)).toBeLessThan(share);

function expectReadable({ figure }: SimResult): void {
  const drawn = renderGraph(figure ?? '');
  expect(drawn.errors).toEqual([]);
  expect(drawn.notices).toEqual([]);
}

/** 2.2 kΩ と、逆向きに並べた 2 本のダイオード。 */
const CLIPPER = `parts:
  V1: sine 1,1 1,3 2
  R1: resistor 1,1 3,1 2.2k
  D1: diode 3,1 3,3 1N4148
  D2: diode 5,3 5,1 1N4148
  G1: ground 1,3
  out: port 6,1
wires:
  - 3,1 -- 6,1
  - 1,3 -- 5,3
spice:
  V1: freq=1k
`;

describe('fft', () => {
  test('ひずみ率は tran で測った値と同じで、偶数次は出ない', async () => {
    const result = await run(CLIPPER, 'fft 1u 20m');
    near(value(result, 'out.thd'), value(await run(CLIPPER, 'tran 1u 20m'), 'out.thd'), 0.001);
    expect(result.measured.find(({ key }) => key === 'out.h2')?.value).toBeNull();
    // 別の ngspice の fft (窓なし、振幅) では 1 次 −2.79 dB。実効値では 3.01 dB 小さい。
    expect(value(result, 'out.h1')).toBeCloseTo(-5.8, 1);
    expect(value(result, 'out.h3')).toBeCloseTo(-17.89, 1);
    expect(result.figure).toContain('y: レベル dBV -120..0');
    expectReadable(result);
  });

  test('電源の無い回路は、始めの値から鳴らして、いちばん大きい成分を言う', async () => {
    const ring = 'parts:\n  C1: capacitor 1,1 1,3 1u\n  L1: inductor 2,1 2,3 1m\n  R1: resistor 3,1 3,3 10k\n  G1: ground 1,3\n  out: port 4,1\nwires:\n  - 1,1 -- 4,1\n  - 1,3 -- 3,3\nspice:\n  C1: ic=1V\n';
    const result = await run(ring, 'fft 1u 10m');
    expect(result.measured[0]?.label).toMatch(/out の 5\.0\d+ kHz の成分/);
    expect(result.notes.join()).toContain('ハンの窓');
    expectReadable(result);
  });
});

describe('noise', () => {
  test('RC ローパスの雑音は √(kT/C) で頭打ちになり、全部 R1 から出る', async () => {
    const result = await run(LOWPASS, 'noise dec 20 1 100M');
    near(value(result, 'onoise.rms'), Math.sqrt((1.380649e-23 * 300.15) / 1e-7));
    near(value(result, 'onoise.max'), Math.sqrt(4 * 1.380649e-23 * 300.15 * 1000));
    expect(value(result, 'share.R1')).toBeCloseTo(100, 3);
    expect(result.figure).toContain('y: 雑音の密度 nV/√Hz log');
    expectReadable(result);
  });
});

describe('温度', () => {
  const LED = 'parts:\n  V1: vsource 1,1 1,3 5\n  R1: resistor 1,1 3,1 330\n  D1: led 3,1 3,3 red\n  G1: ground 1,3\n  out: port 4,1\nwires:\n  - 3,1 -- 4,1\n  - 1,3 -- 3,3\n';

  test('LED の順方向電圧は、1 ℃ で約 −2 mV。27 ℃ の値は op と同じ', async () => {
    const result = await run(LED, 'dc temp 27 77 10');
    expect(value(result, 'out.perC') * 1000).toBeCloseTo(-2, 0);
    expect(value(result, 'out.first')).toBeCloseTo(value(result, 'v.out'), 6);
    expect(result.figure).toContain('x: 温度 ℃ 27..77');
    expect(result.notes.join()).toContain('温度で変わるのは半導体だけ');
    expectReadable(result);
  });

  test('spice: の temp: は、どの解析にも効く', async () => {
    const hot = await run(`${LED}spice:\n  temp: 77\n`, 'op');
    expect(value(hot, 'v.out')).toBeCloseTo(value(await run(LED, 'dc temp 27 77 10'), 'out.end'), 3);
  });
});

describe('pz・tf・sens', () => {
  test('RC ローパスの極は 1/(2πRC)', async () => {
    const result = await run(LOWPASS, 'pz');
    near(value(result, 'pole1'), 1 / (2 * Math.PI * 1e3 * 1e-7), 1e-6);
    expect(result.figure).toBeNull();
  });

  test('ngspice が極を 1 つも見つけられない回路でも、尺度を変えて見つける', async () => {
    // サレンキーのローパス。fc = 1/(2πR√(C1C2)) = 1.073 kHz、Q = √(C1/C2)/2 = 0.742。
    const filter = 'parts:\n  V1: sine 1,1 1,5 1\n  R1: resistor 1,1 3,1 10k\n  R2: resistor 3,1 5,1 10k\n  C1: capacitor 3,1 3,3 22n\n  C2: capacitor 5,1 5,5 10n\n  U1: opamp 7,2 +up\n  G1: ground 1,5\n  out: port 9,2\nwires:\n  - 5,1 -- U1.+\n  - U1.out -- 9,2\n  - U1.- -- 7,3 -- 9,3 -- 9,2\n  - 3,3 -- 7,3\n  - 1,5 -- 5,5\n';
    const result = await run(filter, 'pz');
    near(value(result, 'pole1'), 1073);
    near(value(result, 'pole1.q'), 0.742);
  });

  test('増幅回路の極と零点は、ac と合うことを確かめてから出す', async () => {
    const result = await run(AMPLIFIER, 'pz');
    expect(result.notes.join()).toContain('1 % 以内で合う');
    near(value(result, 'pole2'), value(await run(AMPLIFIER, 'ac dec 20 10 1M'), 'lowHz'), 0.02);
  });

  test('極が合わなければ、答えにしない', async () => {
    const wrong: Engine = { ...engine, run: async (deck, options) => {
      const result = await engine.run(deck, options);
      return deck.includes('\n.pz ') && result.ok ? { ...result, vectors: [{ name: 'pole(1)', real: Float64Array.of(-5), imag: Float64Array.of(0) }] } : result;
    } };
    const result = await simulate({ source: LOWPASS, analysis: 'pz' }, wrong);
    expect(result.ok).toBe(false);
    expect(result.problems.join()).toContain('周波数特性と合いませんでした');
    expect(result.measured).toEqual([]);
  });

  test('分圧の利得と、入力・出力の抵抗', async () => {
    const result = await run(DIVIDER.replace('spice:\n', 'spice:\n  in: V1\n'), 'tf');
    near(value(result, 'gain'), 0.6);
    near(value(result, 'rin'), 25e3);
    near(value(result, 'rout'), 6e3);
    expect((await run(AMPLIFIER, 'tf')).notes.join()).toContain('直流ではつながっていない');
  });

  test('感度は、値を 1 % 変えて回し直した差と合う', async () => {
    const result = await run(AMPLIFIER, 'sens');
    const before = value(result, 'v.out');
    for (const [id, up] of [['R1', '47.47k'], ['R3', '4.747k'], ['R4', '1.01k']] as const) {
      near(value(result, `sens.${id}`), value(await run(AMPLIFIER, 'op', { values: { [id]: up } }), 'v.out') - before, 0.03);
    }
    expect(result.measured[0]?.key).toBe('sens.R1');
  });
});

describe('disto・sp', () => {
  test('小さい振幅のひずみは、fft で測った高調波と合う', async () => {
    const [guess, seen] = [await run(AMPLIFIER, 'disto lin 1 1k 1.001k'), await run(AMPLIFIER, 'fft 1u 20m')];
    expect(20 * Math.log10(value(guess, 'hd2.max') / 100)).toBeCloseTo(value(seen, 'out.h2') - value(seen, 'out.h1'), 0);
    expect(20 * Math.log10(value(guess, 'hd3.max') / 100)).toBeCloseTo(value(seen, 'out.h3') - value(seen, 'out.h1'), 0);
    expectReadable(await run(AMPLIFIER, 'disto dec 5 100 100k'));
  });

  test('線形の回路のひずみは 0 と言う', async () => {
    const result = await run(LOWPASS, 'disto dec 2 100 10k');
    expect(value(result, 'hd2.max')).toBeLessThan(1e-9);
    expect(result.notes.join()).toContain('ひずみは 0');
  });

  test('直列の 1 kΩ (コンデンサの効かない低い周波数) の S21 は 100/1100', async () => {
    const result = await run(LOWPASS, 'sp dec 20 10 1M');
    expect(value(result, 's21.max')).toBeCloseTo(20 * Math.log10(100 / 1100), 2);
    expect(result.notes.join()).toContain('S12 は S21 と同じ');
    expect(result.figure).toContain('  S11 dB:');
    expectReadable(result);
    const matched = await run(LOWPASS.replace('spice:\n', 'spice:\n  V1: z0=75\n'), 'sp dec 20 10 1M');
    expect(value(matched, 's21.max')).toBeCloseTo(20 * Math.log10(150 / 1150), 2);
  });

  test('トランジスタの増幅回路は、S12 も出す。口をつないでも動作点は変わらない', async () => {
    const result = await run(AMPLIFIER, 'sp dec 10 1k 1M');
    expect(value(result, 's12.max')).toBeLessThan(-40);
    expect(value(result, 'v.out')).toBeCloseTo(4.72, 1);
  });
});

describe('2 つの電源の dc と、始めの値', () => {
  const CURVES = 'parts:\n  V1: vsource 1,1 1,5 5\n  I1: isource 2,5 2,3 10u\n  A1: ammeter 1,1 5,1\n  Q1: npn 5,3 2SC1815\n  G1: ground 1,5\nwires:\n  - 5,1 -- Q1.C\n  - 2,3 -- Q1.B\n  - Q1.E -- 5,5\n  - 1,5 -- 2,5 -- 5,5\nspice:\n  out: A1\n';

  test('トランジスタの特性曲線は、ベース電流ごとの線になり、1 つの尺度で比べられる', async () => {
    const result = await run(CURVES, 'dc V1 0 5 100m I1 10u 50u 20u');
    expect(result.figure).toContain('y: 電流 mA');
    for (const label of ['I1=10µA', 'I1=30µA', 'I1=50µA']) expect(result.figure).toContain(`  ${label} mA:`);
    near(value(result, 'A1@I1=10µA.end'), value(result, 'i.A1'));
    expectReadable(result);
  });

  test('線が多すぎれば、間をあけて 8 本にして言う', async () => {
    const result = await run(CURVES, 'dc V1 0 5 100m I1 0A 50u 2u');
    expect(result.notes.join()).toContain('26 通り振りましたが');
    expect(result.figure).toContain('  I1=0A mA:');
    expect(result.figure).toContain('  I1=50µA mA:');
    expectReadable(result);
  });

  test('充電したコンデンサの放電は、時定数で 1/e になる', async () => {
    const source = 'parts:\n  C1: capacitor 1,1 1,3 1u\n  R1: resistor 3,1 3,3 1k\n  G1: ground 1,3\n  out: port 4,1\nwires:\n  - 1,1 -- 4,1\n  - 1,3 -- 3,3\nspice:\n  C1: ic=5V\n';
    const result = await run(source, 'tran 2u 1m');
    near(value(result, 'out.max'), 5);
    near(value(result, 'out.end'), 5 / Math.E);
    expect(result.notes.join()).toContain('動作点を求めずに始めます');
  });
});

test('値を振る表は、足した解析でも出る', async () => {
  const result = await run(LOWPASS, 'pz', { sweep: { R1: ['1k', '2.2k'] } });
  expect(result.rows.map(({ measured }) => Math.round(measured.find(({ key }) => key === 'pole1')?.value ?? 0))).toEqual([1592, 723]);
  expect(result.best).toBeNull();
});
