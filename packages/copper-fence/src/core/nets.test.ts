import { expect, test } from 'vitest';
import { renderCopper } from './index.ts';

/** 意図したつながり (`nets:`) と図の突き合わせ。比べ方の試験は fence-kit の `expectedNets.test.ts`。 */

const fence = (nets: readonly string[]): string => [
  'board: 40x20mm',
  'copper:',
  '  A: pad 10,10 4x4mm',
  '  B: pad 13,10 1x1mm',
  '  C: pad 20,10 4x4mm',
  'parts:',
  '  R1: resistor A C 330',
  '  R2: resistor A B 1k',
  'nets:', ...nets.map((net) => `  ${net}`), '',
].join('\n');
const said = (...nets: string[]): string[] => renderCopper(fence(nets)).errors.map((one) => one.message);

test('合っていれば何も言わない', () => {
  expect(said('x: [R1.1, R2.1]')).toEqual([]);
});

test('違えば、行番号つきのエラーで言う。図は描く', () => {
  const { svg, errors } = renderCopper(fence(['x: [R1.1, R2.1, R1.2]']));
  expect(errors.length).toBeGreaterThan(0);
  expect(errors[0]?.message).toContain('つながっていません');
  expect(errors[0]?.line).toBe(10);
  expect(svg).not.toBeNull();
});
