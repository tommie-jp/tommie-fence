import { afterAll, describe, expect, test } from 'vitest';
import { testEngine } from '../../engines/testing.ts';
import { reportOf } from '../../report.ts';
import { simulate } from '../../simulate.ts';
import type { SimRequest, SimResult } from '../../simulate.ts';

const engine = await testEngine();
afterAll(() => engine.dispose());

const run = async (request: SimRequest): Promise<SimResult> => {
  const result = await simulate(request, engine);
  expect(result.problems).toEqual([]);
  return result;
};
const cutNotes = ({ notes }: SimResult): readonly string[] => notes.filter((note) => note.includes('切れています'));

/** エミッタ接地。`low` はベースと GND の間の抵抗。51 Ω だと、ベースがほぼ 0 V に落ちる。 */
const amplifier = (low: string, analysis = 'ac dec 10 1k 1M'): string => `parts:
  VCC: vcc 5,1 5V
  V1: sine 1,3 1,5 10m
  C1: capacitor 1,3 3,3 10u
  R1: resistor 3,1 3,3 10k
  R2: resistor 3,3 3,5 ${low}
  Q1: npn 5,3 2SC1815
  RC: resistor 5,1 5,2 1k
  RE: resistor 5,4 5,5 470
  G1: ground 1,5
  out: port 7,2
wires:
  - 3,1 -- 5,1
  - 3,3 -- Q1.B
  - 5,2 -- Q1.C
  - 5,2 -- 7,2
  - Q1.E -- 5,4
  - 1,5 -- 3,5 -- 5,5
spice:
  analysis: ${analysis}
  V1: freq=10k
`;

/** 直流だけの 1 石。ゲート (ベース) と、上 (下) の端の電圧を決める。 */
const single = (type: string, gate: number, supply: number): string => `parts:
  V1: battery 1,3 1,5
  V2: battery 7,1 7,5
  R1: resistor 5,1 7,1 1k
  Q1: ${type} 3,3
  G1: ground 1,5
wires:
  - 1,3 -- Q1.${/n?p?n$|npn|pnp/.test(type) ? 'B' : 'G'}
  - 5,1 -| Q1.${/npn|pnp/.test(type) ? 'C' : 'D'}
  - Q1.${/npn|pnp/.test(type) ? 'E' : 'S'} -- 3,5
  - 1,5 -- 3,5 -- 7,5
spice:
  analysis: op
  V1: v=${gate}
  V2: v=${supply}
`;

describe('動作点で切れているトランジスタを言う', () => {
  test('入力の 51 Ω がベースを引き下げた増幅回路は、切れていると言う', async () => {
    const result = await run({ source: amplifier('51') });
    expect(cutNotes(result)).toEqual([expect.stringMatching(/^Q1 は動作点で切れています \(ベース–エミッタ間 2\d(\.\d+)? mV/)]);
    expect(reportOf('題', result, false)).toContain('お知らせ: Q1 は動作点で切れています');
  });

  test('バイアスの合った増幅回路では言わない', async () => {
    expect(cutNotes(await run({ source: amplifier('4.7k') }))).toEqual([]);
  });

  test('時間波形では言わない (スイッチの回路は、切れた所から始まる)', async () => {
    expect(cutNotes(await run({ source: amplifier('51', 'tran 1u 1m') }))).toEqual([]);
  });

  test('値を振ったときは、切れた組の行にだけ出す', async () => {
    const result = await run({ source: amplifier('4.7k'), sweep: { R2: ['51', '4.7k'] } });
    const off = result.rows.map(({ measured }) => measured.find(({ key }) => key === 'off')?.text ?? null);
    expect(off).toEqual(['Q1', null]);
    expect(cutNotes(result)).toEqual([]);
    expect(reportOf('題', result, false)).toContain('切れているトランジスタ Q1');
  });

  test.each([
    ['npn', 0.2, 5, true], ['npn', 0.7, 5, false],
    ['pnp', -0.2, -5, true], ['pnp', -0.7, -5, false],
    ['nmos', 1, 5, true], ['nmos', 3, 5, false],
    ['pmos', -1, -5, true], ['pmos', -3, -5, false],
    ['nmos-d', -3, 5, true], ['nmos-d', 0, 5, false],
    ['njfet', -3, 5, true], ['njfet', -1, 5, false],
    ['pjfet', 3, -5, true], ['pjfet', 1, -5, false],
  ])('%s: 制御の電圧 %d V・電源 %d V → 切れている %s', async (type, gate, supply, off) => {
    expect(cutNotes(await run({ source: single(type, gate, supply) })).length).toBe(off ? 1 : 0);
  });

  test('計算の残りかすの電圧は、0 V と言う', async () => {
    expect(cutNotes(await run({ source: single('npn', 0.0000001, 5).replace('v=1e-7', 'v=0.0000001') }))).toEqual([expect.stringContaining('ベース–エミッタ間 0 V')]);
  });

  test('ゲルマニウムのように、低い電圧で流れるモデルは、その数で決める', async () => {
    const source = single('npn', 0.2, 5).replace('Q1: npn 3,3', 'Q1: npn 3,3 GE1');
    expect(cutNotes(await run({ source, models: { GE1: '.model GE1 NPN(IS=2u BF=80)' } }))).toEqual([]);
  });

  test('渡されたモデルのしきい値は、文に出さない', async () => {
    const source = single('nmos', 1, 5).replace('Q1: nmos 3,3', 'Q1: nmos 3,3 FET1');
    const [note = ''] = cutNotes(await run({ source, models: { FET1: '.model FET1 VDMOS(nchan VTO=3.217 KP=5)' } }));
    expect(note).toContain('ゲート–ソース間 1 V');
    expect(note).not.toContain('3.217');
  });
});
