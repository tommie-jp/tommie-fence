import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import { testEngine } from './engines/testing.ts';
import { simulate } from './simulate.ts';

/** KiCad の `Simulation_SPICE/` の、折れ線・波の電流源・制御電源・スイッチ・線を、手計算と比べる。記号は手で書いた物。 */
const engine = await testEngine();
afterAll(() => engine.dispose());

const symbol = (name: string, pins: readonly string[]): { readonly text: string } => ({
  text: `(kicad_symbol_lib (symbol "${name}" (symbol "${name}_1_1" ${pins.map((pin, index) => `(pin passive line (at ${index * 5.08} 0 0) (length 2.54) (name "${pin}") (number "${index + 1}"))`).join(' ')})))`,
});
const CONTROL = ['N+', 'N-', 'C+', 'C-'];
const PINS: Readonly<Record<string, readonly string[]>> = {
  VPWL: ['', ''], IPWL: ['', ''], ISIN: ['', ''], ESOURCE: CONTROL, GSOURCE: CONTROL, SWITCH: CONTROL, TLINE: ['', '', '', ''], VOLTMETER_DIFF: ['+', '-', 'out'],
};
const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: Object.fromEntries(Object.entries(PINS).map(([name, pins]) => [`Simulation_SPICE/${name}`, symbol(name, pins)])) };

/** 節点を、どの 2 点を結んでも重ならない所に置き、部品のピンを名前のネットへつなぐ。`OUT` に 1 kΩ の負荷。 */
async function run(parts: readonly (readonly [id: string, written: string, nets: readonly string[]])[], fixed: readonly string[], spice: readonly string[], analysis: string) {
  const nets = ['GND', 'OUT', 'IN', 'B'];
  const at = (net: string): string => `${nets.indexOf(net) * 3 + 1},${12 + nets.indexOf(net) ** 2}`;
  const source = [
    'parts:', `  G1: ground ${at('GND')}`, ...nets.slice(1).map((net) => `  ${net}: port ${at(net)}`),
    ...parts.map(([id, written], index) => `  ${id}: kicad ${index * 8 + 3},5 Simulation_SPICE/${written}`),
    ...fixed.map((row) => row.replace(/\b(GND|OUT|IN|B)\b/g, at)),
    'wires:', ...parts.flatMap(([id, , ends]) => ends.map((net, index) => `  - ${id}.${index + 1} -- ${at(net)}`)),
    'spice:', '  out: OUT', ...spice.map((row) => `  ${row}`), '',
  ].join('\n');
  const result = await simulate({ source, analysis, cards }, engine);
  expect(result.problems).toEqual([]);
  return {
    volts: result.operating.find(({ key }) => key === 'v.OUT')?.value ?? Number.NaN,
    seen: (key: string): number => result.measured.find((row) => row.key === `OUT.${key}`)?.value ?? Number.NaN,
  };
}
const LOAD = '  RL: resistor OUT GND 1k';
const FOUR = ['OUT', 'GND', 'IN', 'GND'];

describe('KiCad の計算用の記号', () => {
  test('電圧で動く電圧源は、利得の倍になる。電流源は、N+ から N- へ中を流れる', async () => {
    const input = ['  V1: vsource IN GND 2', LOAD];
    expect((await run([['E1', 'ESOURCE 10', FOUR]], input, [], 'op')).volts).toBeCloseTo(20, 6);
    expect((await run([['G1x', 'GSOURCE 1m', FOUR]], input, [], 'op')).volts).toBeCloseTo(-2, 6);
  });

  test('差を見る電圧計は、2 点の差を出す', async () => {
    const { volts } = await run([['U1', 'VOLTMETER_DIFF', ['IN', 'B', 'OUT']]], ['  V1: vsource IN GND 5', '  V2: vsource B GND 3', LOAD], [], 'op');
    expect(volts).toBeCloseTo(2, 6);
  });

  test('スイッチは、折れ線の電圧がしきい値を越えると閉じる', async () => {
    const parts = [['S1', 'SWITCH', ['OUT', 'B', 'IN', 'GND']], ['V1', 'VPWL', ['IN', 'GND']]] as const;
    const at = (points: string, analysis: string) => run(parts, ['  V2: vsource B GND 5', LOAD], ['S1: thr=2.5 ron=1', `V1: pwl=${points}`], analysis);
    expect((await at('0:0,1m:5', 'op')).volts).toBeCloseTo(0, 3);
    expect((await at('0:5,1m:5', 'op')).volts).toBeCloseTo((5 * 1000) / 1001, 3);
    const wave = await at('0:0,1m:5', 'tran 1u 1ms');
    expect(wave.seen('min')).toBeCloseTo(0, 3);
    expect(wave.seen('max')).toBeCloseTo((5 * 1000) / 1001, 3);
    // 半分の所で閉じるので、平均は半分。
    expect(wave.seen('mean')).toBeCloseTo(2.5, 1);
  });

  test('線は、書いた時間だけ遅れて届く', async () => {
    const parts = [['T1x', 'TLINE', ['B', 'GND', 'OUT', 'GND']], ['V1', 'VPWL', ['IN', 'GND']]] as const;
    const until = (stop: string) => run(parts, ['  RS: resistor IN B 50', '  RL: resistor OUT GND 50'], ['T1x: td=10n z0=50', 'V1: pwl=0:0,1n:0,2n:1'], `tran 100p ${stop}`);
    expect((await until('9ns')).seen('max')).toBeCloseTo(0, 3);
    expect((await until('30ns')).seen('max')).toBeCloseTo(0.5, 3);
  });

  test('線の先のコイルは、直流では電源を短絡したのと同じ。1 mΩ を入れて解く', async () => {
    const input = ['  V1: vsource IN GND 5', '  RS: resistor IN B 50', '  L1: inductor OUT GND 1m'];
    expect((await run([['T1x', 'TLINE', ['B', 'GND', 'OUT', 'GND']]], input, ['T1x: td=10n'], 'op')).volts).toBeCloseTo(0, 3);
    const direct = ['  V1: vsource IN GND 5', '  L1: inductor OUT GND 1m'];
    expect((await run([['T1x', 'TLINE', ['IN', 'GND', 'OUT', 'GND']]], direct, ['T1x: td=10n'], 'op')).volts).toBeCloseTo(5, 3);
  });

  test('正弦波の電流源は、振幅に抵抗を掛けた電圧になる', async () => {
    const wave = await run([['I1', 'ISIN 2m', ['GND', 'OUT']]], [LOAD], ['I1: freq=1k'], 'tran 1u 5ms');
    expect(wave.seen('max')).toBeCloseTo(2, 2);
    expect(wave.seen('min')).toBeCloseTo(-2, 2);
  });
});

test('写しを渡さなくても、内蔵の記号だけで制御電源を回せる', async () => {
  const source = [
    'parts:', '  V1: vsource 1,1 1,5 2', '  E1: kicad 5,3 Simulation_SPICE/ESOURCE 10', '  R1: resistor 9,1 9,5 1k', '  out: port 9,1', '  G1: ground 1,5',
    'wires:', '  - 1,1 -| E1.C+', '  - 1,5 -| E1.C-', '  - 9,1 -| E1.N+', '  - 9,5 -| E1.N-', '  - 1,5 -- 9,5', '',
  ].join('\n');
  const result = await simulate({ source, analysis: 'op' }, engine);
  expect(result.problems).toEqual([]);
  expect(result.operating.find(({ key }) => key === 'v.out')?.value).toBeCloseTo(20, 6);
});
