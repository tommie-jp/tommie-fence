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

test('sipN のピンは、型番の名前でも番号でも指せる。r180 でも 1 番は 1 番のピン', () => {
  for (const turn of ['', 'r180 ']) {
    for (const [pin, name] of [['VCC', 'VCC'], ['1', 'VCC'], ['3', 'VOUT']]) {
      const { errors, netlist } = renderBreadboard([
        'board: full', 'parts:', `  U1: sip3 c3 ${turn}A1324`, '  R1: resistor j40 j44 330',
        'wires:', `  - U1.${pin} -- f40`, 'nets:', `  A: [U1.${pin}, R1.1]`, '',
      ].join('\n'));
      expect(errors, `${turn}${pin}`).toEqual([]);
      expect(netlist.find(({ refs }) => refs.includes('R1.1'))?.refs).toContain(`U1.${name}`);
    }
  }
});
