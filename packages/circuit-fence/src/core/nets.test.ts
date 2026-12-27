import { expect, test } from 'vitest';
import { compileCircuit } from './index.ts';

/** 意図したつながり (`nets:`) と図の突き合わせ。比べ方の試験は fence-kit の `expectedNets.test.ts`。 */

const fence = (nets: readonly string[]): string => [
  'parts:',
  '  V1: vcc 1,1 5V',
  '  R1: resistor 1,1 1,3 330',
  '  D1: led 1,3 1,5 red',
  '  G1: ground 1,5',
  '  Q1: npn 5,3',
  'wires:',
  '  - 1,3 -- Q1.B',
  'nets:', ...nets.map((net) => `  ${net}`), '',
].join('\n');
const said = (...nets: string[]): string[] => compileCircuit(fence(nets)).errors.map((one) => one.message);

test('合っていれば何も言わない', () => {
  expect(said('anode: [R1.2, D1.A, Q1.B]')).toEqual([]);
});

test('違えば、行番号つきのエラーで言う。図は描く', () => {
  const { svg, errors } = compileCircuit(fence(['anode: [R1.2, D1.K, Q1.B]']));
  expect(errors.length).toBeGreaterThan(0);
  expect(errors[0]?.message).toContain('つながっていません');
  expect(errors[0]?.line).toBe(10);
  expect(svg).not.toBeNull();
});
