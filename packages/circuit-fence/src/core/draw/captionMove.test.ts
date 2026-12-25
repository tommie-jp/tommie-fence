import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { captionMoves, newTrace } from './captionMove.ts';
import type { Box, Caption } from './canvas.ts';

/** 名札と値が、ほかの物に掛かったときだけ逃げる。 */
const caption = (role: 'name' | 'value', cx: number, up: number): Caption => ({ owner: 'R1', role, cx, cy: -up, width: 12, height: 8, angle: 0 });
const BODY: Box = { left: 0, right: 4, bottom: -10, top: 10 };
const NAME = caption('name', -10, 14);
const VALUE = caption('value', -10, -14);
const wall = (left: number, right: number, bottom: number, top: number): Box => ({ left, right, bottom, top });
const movedBox = ({ cx, cy, width, height }: Caption, by: { readonly x: number; readonly y: number } | undefined): Box => ({
  left: cx - width / 2 + (by?.x ?? 0), right: cx + width / 2 + (by?.x ?? 0), bottom: -cy - height / 2 + (by?.y ?? 0), top: -cy + height / 2 + (by?.y ?? 0),
});
const hits = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
const move = (boxes: Box[]) => captionMoves([NAME, VALUE], [{ part: 0, body: BODY }], { ...newTrace(), boxes, owners: [0, 0] });

describe('名札と値の逃がし先', () => {
  test('どれにも掛かっていなければ、動かさない', () => {
    expect(move([wall(100, 120, 0, 10)]).size).toBe(0);
  });

  test('左の線に掛かったら、名札と値を並べて右へ逃がす', () => {
    const wire = wall(-11, -10, -100, 100);
    const by = move([wire]).get(0);
    const [name, value] = [movedBox(NAME, by?.name), movedBox(VALUE, by?.value)];
    expect(name.left).toBeGreaterThan(BODY.right);
    expect(value.left).toBeCloseTo(name.left, 6);
    expect(value.top).toBeLessThan(name.bottom);
  });

  test('右も塞がっていれば、空いている上か下へ逃がす', () => {
    const boxes = [wall(-11, -10, -100, 100), wall(6, 30, -100, 9)];
    const by = move(boxes).get(0);
    const places = [movedBox(NAME, by?.name), movedBox(VALUE, by?.value)];
    for (const place of places) for (const box of boxes) expect(hits(place, box)).toBe(false);
    expect(hits(places[0] as Box, places[1] as Box)).toBe(false);
  });

  test('斜めの線は、近くを通る所だけを見る。長い線が何本あっても、すぐ決まる', () => {
    const trace = { ...newTrace(), owners: [0, 0] };
    const slant = (shift: number) => ({ from: [-4000 + shift, -4000] as const, to: [4000 + shift, 4000] as const, pad: 0.4 });
    const started = performance.now();
    expect(captionMoves([NAME, VALUE], [{ part: 0, body: BODY }], { ...trace, slants: Array.from({ length: 2000 }, (_, at) => slant(1000 + at)) }).size).toBe(0);
    expect(performance.now() - started).toBeLessThan(1000);
    // y = x + 24 は、名札 (-16〜-4, 10〜18) の角を通る。
    expect(captionMoves([NAME, VALUE], [{ part: 0, body: BODY }], { ...trace, slants: [slant(-24)] }).size).toBe(1);
  });

  test('どこも塞がっていれば、悪くはしない', () => {
    expect(move([wall(-200, 200, -200, 200)]).size).toBe(0);
  });

  test('同じ ID の端子が何個あっても、掛かった 1 個だけを動かす', () => {
    const twins: readonly Caption[] = [caption('name', 0, 0), caption('name', 100, 0)];
    const moves = captionMoves(twins, [{ part: 0, body: BODY }, { part: 1, body: { left: 107, right: 109, bottom: -5, top: -3 } }], { ...newTrace(), boxes: [wall(99, 100, -50, 50)], owners: [0, 1] });
    expect([...moves.keys()]).toEqual([1]);
  });
});

const R = '(kicad_symbol_lib (symbol "R" (symbol "R_0_1" (rectangle (start -1.016 -2.54) (end 1.016 2.54) (stroke (width 0.254)) (fill (type none)))) (symbol "R_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "") (number "2")))))';
const cards = { ...EMPTY_CARD_TABLE, kicad: { 'Device/R': { text: R } } };
const textAt = (svg: string | null, written: string): readonly [number, number] => {
  const found = new RegExp(`<text x="([-\\d.]+)" y="([-\\d.]+)"[^>]*>${written}`).exec(svg ?? '');
  return [Number(found?.[1]), Number(found?.[2])];
};

describe('図の中での逃がし先', () => {
  test('隣の線に掛かった KiCad の値は、反対の側へ移る。線が無ければ動かない', () => {
    const draw = (wire: string) => compileCircuit(`parts:\n  R1: kicad 5,5 Device/R 10k\n${wire}`, { cards });
    const [free, blocked] = [draw(''), draw('wires:\n  - 4.7,2 -- 4.7,8\n')];
    expect(blocked.errors).toEqual([]);
    const [before, after] = [textAt(free.svg, '10'), textAt(blocked.svg, '10')];
    expect(before[0]).not.toBeNaN();
    expect(after[0]).toBeGreaterThan(before[0]);
  });

  test('逃がす先は、2 端子の部品の胴を避ける。丸で囲んだだけでは動かない', () => {
    const at = (parts: string, rest = '') => textAt(compileCircuit(`parts:\n  R1: kicad 5,5 Device/R 10\n${parts}${rest}`, { cards }).svg, '10');
    const wire = 'wires:\n  - 4.7,2 -- 4.7,8\n';
    const [still, freed, beside] = [at(''), at('', wire), at('  D1: diode 5.35,4 5.35,6\n', wire)];
    expect(freed[0]).toBeGreaterThan(still[0]);
    expect(beside).not.toEqual(freed);
    expect(at('', 'notes:\n  - circle R1\n')).toEqual(still);
  });

  test('電源の印と同じ点に、別名の端子を置ける。どちらの名前も重ならずに出て、1 つのネットになる', () => {
    const { errors, svg, netlist } = compileCircuit('parts:\n  VCC: vcc 3,1 5V\n  VA: port 3,1\n  R1: resistor 3,1 3,3 1k\n  R2: resistor 6,1 6,3 1k\n  G1: ground 3,3\n  G2: ground 6,3\n  VA2: port 6,1\nwires:\n  - 3,1 -- 6,1\n');
    expect(errors).toEqual([]);
    expect(svg).toContain('>VA<');
    expect(netlist.some(({ refs }) => refs.includes('R1.1') && refs.includes('R2.1'))).toBe(true);
  });

  test('同じ名前の端子の重ね書きと、部品の重なりは、今までどおり言う', () => {
    expect(compileCircuit('parts:\n  A: antenna 1,1\n  B: port 1,1\n').errors[0]?.message).toContain('同じ場所に重なっています');
    expect(compileCircuit('parts:\n  A: vcc 1,1\n  B: vee 1,1\n').errors[0]?.message).toContain('同じ場所に重なっています');
  });
});
