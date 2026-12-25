import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { afterAll, describe, expect, test } from 'vitest';
import { testEngine } from './engines/testing.ts';
import { simulate } from './simulate.ts';
import type { SimResult } from './simulate.ts';

/** 手元の KiCad の記号 (カードの表) で描いた回路を回す。記号は手で書いた物。 */
const engine = await testEngine();
afterAll(() => engine.dispose());

const pin = (number: string, name: string, x: number): string => `(pin passive line (at ${x} 0 0) (length 2.54) (name "${name}") (number "${number}"))`;
const R = `(kicad_symbol_lib (symbol "R" (symbol "R_1_1" ${pin('1', '', 0)} ${pin('2', '', 5.08)})))`;
const NPN = `(kicad_symbol_lib (symbol "2N3904" (property "Description" "NPN Transistor") (symbol "2N3904_1_1" ${pin('1', 'E', 0)} ${pin('2', 'B', 5.08)} ${pin('3', 'C', 10.16)})))`;
const two = (name: string): string => `(kicad_symbol_lib (symbol "${name}" (symbol "${name}_1_1" ${pin('1', '', 0)} ${pin('2', '', 5.08)})))`;
/** 種類のあるピン (`output` など)。 */
const kind = (row: string, electrical: string): string => row.replace('passive', electrical);
const OPAMP = `(kicad_symbol_lib (symbol "OPAMP" (symbol "OPAMP_1_1" ${pin('1', '+', 0)} ${pin('2', '-', 5.08)} ${pin('3', 'V+', 10.16)} ${pin('4', 'V-', 15.24)} ${kind(pin('5', '', 20.32), 'output')})))`;
const SPDT = `(kicad_symbol_lib (symbol "SW_SPDT" (symbol "SW_SPDT_1_1" ${pin('1', 'A', 0).replace('0 0 0', '5.08 2.54 180')} ${pin('2', 'B', -5.08)} ${pin('3', 'C', 0).replace('0 0 0', '5.08 -2.54 180')})))`;
const SIM = {
  'Simulation_SPICE/VSIN': { text: two('VSIN') }, 'Simulation_SPICE/VDC': { text: two('VDC') }, 'Simulation_SPICE/OPAMP': { text: OPAMP }, 'Switch/SW_SPDT': { text: SPDT },
};
const cards: CardTable = { ...EMPTY_CARD_TABLE, kicad: { 'Device/R': { text: R }, 'Transistor_BJT/2N3904': { text: NPN }, ...SIM } };

const value = ({ operating }: SimResult, key: string) => operating.find((row) => row.key === key)?.value;

const DIVIDER = [
  'parts:', '  V1: vsource 1,1 1,5 5', '  U1: kicad 3,3 Device/R', '  R2: resistor 5,1 5,5 1k', '  OUT: port 5,1', '  G1: ground 1,5',
  'wires:', '  - 1,1 -- U1.1', '  - U1.2 -- 5,1', '  - 5,5 -- 1,5', 'spice:', '  U1: r=1k', '',
].join('\n');

describe('手元の KiCad の記号', () => {
  test('抵抗の記号を入れた分圧は、手計算の 2.5 V になる', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'op', cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeCloseTo(2.5, 6);
  });

  test('値の差し替えも、同じ表で読む', async () => {
    const result = await simulate({ source: DIVIDER, analysis: 'op', values: { R2: '3k' }, cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeCloseTo(3.75, 6);
  });

  test('KiCad の部品の値も差し替えられる。spice: の r= が決めているときは、効かないと言う', async () => {
    const drawn = DIVIDER.replace('Device/R', 'Device/R 1k').replace('spice:\n  U1: r=1k\n', '');
    const result = await simulate({ source: drawn, analysis: 'op', values: { U1: '3k' }, cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeCloseTo(1.25, 6);
    expect((await simulate({ source: DIVIDER, analysis: 'op', values: { U1: '3k' }, cards }, engine)).problems.join()).toMatch(/U1.*spice:/);
  });

  test('トランジスタは、ピンの名前で結ばれて導通する', async () => {
    const source = [
      'parts:', '  VCC: vcc 5,1 5V', '  R1: resistor 1,3 3,3 10k', '  R2: resistor 5,1 5,2 1k', '  U1: kicad 5,5 Transistor_BJT/2N3904', '  B: vcc 1,3 5V', '  OUT: port 5,2', '  G1: ground 9,9',
      'wires:', '  - 3,3 -- U1.B', '  - 5,2 -- U1.C', '  - U1.E -- 9,9', '',
    ].join('\n');
    const result = await simulate({ source, analysis: 'op', cards }, engine);
    expect(result.problems).toEqual([]);
    expect(value(result, 'v.OUT')).toBeLessThan(0.2);
  });

  test('Simulation_SPICE の電源とオペアンプで組んだ反転増幅は、−10 倍で、電源で振り切れる', async () => {
    const source = (volts: string): string => [
      'parts:', '  G1: ground 1,9', `  V1: kicad 2,5 Simulation_SPICE/VSIN ${volts}`, '  VP: kicad 14,5 Simulation_SPICE/VDC 12', '  VN: kicad 18,5 Simulation_SPICE/VDC 12',
      '  U1: kicad 8,5 Simulation_SPICE/OPAMP', '  R1: kicad 4,12 Device/R 1k', '  R2: kicad 8,12 Device/R 10k', '  OUT: port 12,2',
      'wires:', '  - V1.2 -- 1,9', '  - VP.2 -- 1,9', '  - VN.1 -- 1,9', '  - VP.1 -- U1.V+', '  - VN.2 -- U1.V-', '  - U1.+ -- 1,9', '  - V1.1 -- R1.1', '  - R1.2 -- U1.-', '  - R2.1 -- U1.-', '  - R2.2 -- 12,2', '  - U1.5 -- 12,2',
      'spice:', '  V1: freq=1k', '',
    ].join('\n');
    const gain = await simulate({ source: source('100m'), analysis: 'ac dec 10 10 100k', cards }, engine);
    expect(gain.problems).toEqual([]);
    expect(gain.measured.find(({ key }) => key === 'peakDb')?.value).toBeCloseTo(20, 1);
    const wave = await simulate({ source: source('5'), analysis: 'tran 5u 5m', cards }, engine);
    expect(wave.problems).toEqual([]);
    expect(wave.measured.find(({ key }) => key === 'OUT.max' || key === 'out.max')?.value).toBeCloseTo(12, 0);
  });

  test('切り替えスイッチは、state= に書いた側へつながる', async () => {
    const source = (state: string): string => [
      'parts:', '  V1: vsource 1,1 1,9 5', '  V2: vsource 3,1 3,9 3', '  S1: kicad 6,5 Switch/SW_SPDT', '  RL: resistor 9,1 9,9 1k', '  OUT: port 9,1', '  G1: ground 1,9',
      'wires:', '  - 1,9 -- 9,9', '  - 1,1 -- S1.1', '  - 3,1 -- S1.3', '  - S1.2 -- 9,1', 'spice:', `  S1: state=${state}`, '',
    ].join('\n');
    const out = async (state: string) => value(await simulate({ source: source(state), analysis: 'op', cards }, engine), 'v.OUT');
    expect(await out('A')).toBeCloseTo(5, 2);
    expect(await out('C')).toBeCloseTo(3, 2);
    expect(await out('off')).toBeCloseTo(0, 6);
  });
});
