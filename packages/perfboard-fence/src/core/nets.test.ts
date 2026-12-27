import { expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';

/** 意図したつながり (`nets:`) と図の突き合わせ。比べ方の試験は fence-kit の `expectedNets.test.ts`。 */

const fence = (nets: readonly string[]): string => [
  'board: 20x12',
  'parts:',
  '  R1: resistor c3 c7 330',
  '  D1: led c9 c11 red',
  'wires:',
  '  - R1.2 -- D1.1',
  'nets:', ...nets.map((net) => `  ${net}`), '',
].join('\n');
const said = (...nets: string[]): string[] => renderPerfboard(fence(nets)).errors.map((one) => one.message);

test('合っていれば何も言わない', () => {
  expect(said('anode: [R1.2, D1.A]')).toEqual([]);
});

test('違えば、行番号つきのエラーで言う。図は描く', () => {
  const { svg, errors } = renderPerfboard(fence(['anode: [R1.2, D1.K]']));
  expect(errors.length).toBeGreaterThan(0);
  expect(errors[0]?.message).toContain('つながっていません');
  expect(errors[0]?.line).toBe(8);
  expect(svg).not.toBeNull();
});
