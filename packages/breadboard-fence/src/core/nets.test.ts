import { expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';

/** 意図したつながり (`nets:`) と図の突き合わせ。比べ方の試験は fence-kit の `expectedNets.test.ts`。 */

const fence = (nets: readonly string[]): string => [
  'parts:',
  '  V1: {type: device, at: top, pins: ["+", "-"]}',
  '  R1: resistor a5 a10 330',
  '  D1: led b10 b12 red',
  'wires:',
  '  - V1.+ -- b5',
  'nets:', ...nets.map((net) => `  ${net}`), '',
].join('\n');
const said = (...nets: string[]): string[] => renderBreadboard(fence(nets)).errors.map((one) => one.message);

test('合っていれば何も言わない', () => {
  expect(said('anode: [R1.2, D1.A]')).toEqual([]);
});

test('違えば、行番号つきのエラーで言う。図は描く', () => {
  const { svg, errors } = renderBreadboard(fence(['anode: [R1.2, D1.K]']));
  expect(errors.length).toBeGreaterThan(0);
  expect(errors[0]?.message).toContain('つながっていません');
  expect(errors[0]?.line).toBe(8);
  expect(svg).not.toBeNull();
});
