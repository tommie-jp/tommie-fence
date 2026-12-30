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

test('SOT-23 の型番の直付けは、ピンを名前で呼ぶ。番号でも指せる', () => {
  const read = (part: string, pin: string) => renderCopper([
    'board: 40x20mm', 'copper:', '  D: pad 20,11 2x2mm', '  E: pad 30,11 2x2mm', 'parts:', `  Q1: ${part}`, '  R1: resistor D E 330',
    'nets:', `  OUT: [Q1.${pin}, R1.1]`, '',
  ].join('\n'));
  for (const pin of ['D', '3']) {
    const { errors, netlist } = read('transistor/sot23 20,10 2N7002', pin);
    expect(errors, pin).toEqual([]);
    expect(netlist.flatMap(({ refs }) => refs)).toEqual(expect.arrayContaining(['Q1.G', 'Q1.S', 'Q1.D']));
  }
  // 表が TO-92 の足の順の型番と、別の SOT の姿は、番号のまま。
  for (const part of ['transistor/sot23 20,10 2SC1815', 'transistor/sot346 20,10 2N7002']) {
    expect(read(part, '3').netlist.flatMap(({ refs }) => refs), part).toEqual(expect.arrayContaining(['Q1.1', 'Q1.2', 'Q1.3']));
  }
});
