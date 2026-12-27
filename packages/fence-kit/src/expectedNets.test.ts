import { describe, expect, test } from 'vitest';
import { netProblems } from './expectedNets.ts';
import type { NetPart } from './expectedNets.ts';

const lead = (id: string, type: string): NetPart =>
  ({ id, type, isMark: false, pins: [{ ref: `${id}.1`, names: ['1'] }, { ref: `${id}.2`, names: ['2'] }] });
const PARTS: readonly NetPart[] = [
  lead('R1', 'resistor'), lead('R2', 'resistor'), lead('D1', 'led'),
  { id: 'U1', type: 'dip8', isMark: false, pins: [{ ref: 'U1.GND', names: ['GND', '1'] }, { ref: 'U1.OUT', names: ['OUT', '3'] }, { ref: 'U1.VCC', names: ['VCC', '8'] }] },
  { id: 'G1', type: 'ground', isMark: true, pins: [{ ref: 'G1', names: [] }] },
];
const NETS = [{ refs: ['U1.OUT', 'R1.1'] }, { refs: ['R1.2', 'D1.1'] }, { refs: ['D1.2', 'U1.GND', 'G1'] }];
const said = (...lines: string[]): string[] => netProblems(['parts:', ...lines].join('\n'), NETS, PARTS).map((one) => one.message);

describe('nets: と図の突き合わせ', () => {
  test('書いていなければ何も言わない', () => expect(said()).toEqual([]));

  test('合っていれば何も言わない (並びの 3 つの書き方)', () => {
    expect(said('nets:', '  out: [U1.OUT, R1.1]', '  GND: U1.GND D1.2', '  led:', '    - R1.2', '    - D1.1', 'wires:')).toEqual([]);
    expect(said('nets:', '  out: [U1.OUT,', '    R1.1]  # 出口', '  GND: [U1.GND, D1.2]')).toEqual([]);
  });

  test('番号でも、極性の名前でも書ける', () => {
    expect(said('nets:', '  out: [U1.3, R1.1]', '  GND: [U1.1, D1.K]')).toEqual([]);
  });

  test('抵抗の両端は、入れ替わっていても合う', () => {
    expect(said('nets:', '  out: [U1.OUT, R1.2]', '  led: [R1.1, D1.A]')).toEqual([]);
  });

  test('LED の両端は、入れ替わっていたら言う', () => {
    expect(said('nets:', '  led: [R1.2, D1.K]').join()).toContain('つながっていません');
  });

  test('つながっていないピンを言う', () => {
    expect(said('nets:', '  out: [U1.OUT, R1.1, R2.1]')).toEqual(['nets: の out のうち R2.1 が、図ではほかのピン (U1.OUT・R1.1) につながっていません']);
  });

  test('余分につながっているピンを言う。電源と GND の印は言わない', () => {
    const joined = [{ refs: ['U1.OUT', 'R1.1', 'U1.VCC', 'G1'] }];
    const messages = netProblems('nets:\n  out: [U1.OUT, R1.1]', joined, PARTS).map((one) => one.message);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('に無い U1.VCC が');
  });

  test('無い部品・無いピン・2 つのネットに書いたピンは、行番号つきで断る', () => {
    const problems = netProblems('nets:\n  a: [U9.1, R1.1]\n  b: [U1.RESET, R1.2]\n  c: [R1.1, D1.1]', NETS, PARTS);
    expect(problems.find((one) => one.message.includes('U9 という部品はありません'))?.line).toBe(2);
    expect(problems.find((one) => one.message.includes('U1 にピン RESET はありません (GND・OUT・VCC)'))?.line).toBe(3);
    expect(problems.find((one) => one.message.includes('a にも書いてあります'))?.line).toBe(4);
  });

  test('印の無い 1 本だけのネットと、1 行に畳んだ形を断る', () => {
    expect(said('nets:', '  a: R1.1').join()).toContain('2 本以上');
    expect(said('nets: {a: [R1.1, R1.2]}').join()).toContain('1 行に 1 つ');
  });

  test('文面に、マークアップの字を通さない', () => {
    expect(said('nets:', '  <b>: [<script>.1, R1.1]').join()).not.toMatch(/[<>]/);
  });
});
