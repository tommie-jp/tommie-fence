import { EMPTY_CARD_TABLE } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit, scenesOfCircuit } from '../index.ts';
import { buildCircuit } from '../model/circuit.ts';
import { parseFence } from '../parser/parseFence.ts';
import { captionsOfCircuit } from './drawCircuit.ts';
import { captionMoves, newTrace } from './captionMove.ts';
import type { CaptionMove, Movable } from './captionMove.ts';
import type { Box, Caption } from './canvas.ts';
import type { Vec } from './metrics.ts';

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

/** 図の中の名前の帯 (y は下向き)。 */
const namesIn = (source: string) => {
  const { doc, errors } = parseFence(source);
  expect(errors).toEqual([]);
  return captionsOfCircuit(buildCircuit(doc).circuit, { style: doc.style }) ?? [];
};
const overlaps = (source: string) => scenesOfCircuit(source).flatMap((scene) => scene.captions.flatMap((caption, index) => scene.wires
  .filter((wire) => wire.points.slice(1).some((end, at) => {
    const start = wire.points[at] ?? end;
    const { cx, cy, width, height, angle } = caption.rect;
    const [w, h] = Math.abs(Math.sin(angle)) > 0.5 ? [height, width] : [width, height];
    return Math.max(start.x, end.x) > cx - w / 2 && Math.min(start.x, end.x) < cx + w / 2 && Math.max(start.y, end.y) > cy - h / 2 && Math.min(start.y, end.y) < cy + h / 2;
  })).map((wire) => `${caption.owner}#${index} × ${wire.id}`)));

/** 半マスおきに並んだ横の線と、線の途中の名前 (KiCad の IC のまわりによくある形)。 */
const rows = (count: number, name: (row: number) => string, wire: (y: number) => string): string => [
  'parts:', ...Array.from({ length: count }, (_, row) => `  ${name(row)}: port 5,${3 + row / 2}`),
  'wires:', ...Array.from({ length: count }, (_, row) => `  - ${wire(3 + row / 2)}`), 'style:', '  pitch: 0.79', '',
].join('\n');

describe('線の途中の名前', () => {
  test('詰まって並ぶ線でも、名前はどの線にも掛からず、自分の線のすぐ上に添う', () => {
    const source = rows(8, (row) => `P${row + 1}0`, (y) => `2,${y} -- 8,${y}`);
    expect(overlaps(source)).toEqual([]);
    const names = namesIn(source);
    // 並びの順に、上から下へ 1 行ずつ。隣の線の名前と入れ替わって見えない。
    const middles = names.map(({ cy }) => cy);
    expect(middles).toEqual([...middles].sort((a, b) => a - b));
    expect(names.every(({ angle }) => angle === 0)).toBe(true);
  });

  test('縦の線が詰まって並べば、名前を線に沿って縦に回す', () => {
    const source = ['parts:', ...[0, 1, 2, 3].map((at) => `  DATA${at}: port ${4 + at / 2},5`), 'wires:', ...[0, 1, 2, 3].map((at) => `  - ${4 + at / 2},1 -- ${4 + at / 2},9`), 'style:', '  pitch: 0.79', ''].join('\n');
    expect(overlaps(source)).toEqual([]);
    expect(namesIn(source).some(({ angle }) => angle !== 0)).toBe(true);
  });

  test('ふつうの大きさで入らない名前だけを、少し小さく描く', () => {
    const source = ['parts:', '  SCSI_SD0: port 5,4', '  SCSI_SD1: port 5,4.5', '  IN: port 5,8', 'wires:', '  - 2,3.5 -- 9,3.5', '  - 2,4 -- 5,4', '  - 2,4.5 -- 5,4.5', '  - 2,5 -- 9,5', '  - 7,2 -- 7,6', '  - 3,2 -- 3,6', 'style:', '  pitch: 0.79', ''].join('\n');
    const names = namesIn(source);
    const [small, , normal] = names;
    expect(small!.height).toBeLessThan(normal!.height);
    expect(overlaps(source)).toEqual([]);
  });

  test('線に掛からない名前は動かさない', () => {
    const [name] = namesIn('parts:\n  IN: port 3,3\nwires:\n  - 3,3 -- 6,3\n');
    const [alone] = namesIn('parts:\n  IN: port 3,3\n');
    expect(name).toEqual(alone);
  });
});

describe('電源の印の名前', () => {
  const at = (rest: string) => namesIn(`parts:\n  VCC: vcc 4,4\n${rest}`)[0]!;

  test('線が名前を横切れば、矢の横へ逃がす', () => {
    const blocked = 'wires:\n  - 2,3.66 -- 7,3.66\n';
    expect(at(blocked).cx).not.toBeCloseTo(at('').cx, 0);
    expect(overlaps(`parts:\n  VCC: vcc 4,4\n${blocked}`)).toEqual([]);
  });

  test('注釈の行の余白が触れただけでは、矢の先から動かさない', () => {
    expect(at('notes:\n  - text 4,3.2 center: 電源\n')).toEqual(at(''));
  });
});

test('名前が何十個も詰まって並んでも、すぐ決まる', () => {
  const source = rows(180, (row) => `NET_${row}`, (y) => `2,${y} -- 8,${y}`);
  const started = performance.now();
  namesIn(source);
  expect(performance.now() - started).toBeLessThan(3000);
});

/** 動かした先の帯。縦に回せば幅と高さが入れ替わり、縮めれば小さくなる。 */
const placed = ({ cx, cy, width, height }: Caption, by: CaptionMove | undefined): Box => {
  const scale = by?.scale ?? 1;
  const [w, h] = by?.isUpright === true ? [height * scale, width * scale] : [width * scale, height * scale];
  const [x, y] = [cx + (by?.x ?? 0), -cy + (by?.y ?? 0)];
  return { left: x - w / 2, right: x + w / 2, bottom: y - h / 2, top: y + h / 2 };
};

describe('詰まった所の部品の名札', () => {
  const only = (boxes: Box[], more: readonly Movable[] = []) => captionMoves([NAME], [{ part: 0, body: BODY }, ...more], { ...newTrace(), boxes, owners: [0] }).get(0)?.name;
  // 胴の左右に、`gap` pt おきの縦の線。上と下は塞ぐ。
  const fence = (gap: number): Box[] => [
    ...Array.from({ length: 9 }, (_, at) => at + 1).flatMap((at) => [wall(-gap * at - 0.4, -gap * at, -60, 60), wall(4 + gap * at, 4.4 + gap * at, -60, 60)]),
    wall(-200, 200, 10.5, 60), wall(-200, 200, -60, -10.5),
  ];

  test('横のままでは入らない名札を、縦に回して線の間に入れる', () => {
    const boxes = fence(10.5);
    const by = only(boxes);
    expect(by?.isUpright).toBe(true);
    expect(by?.scale).toBeUndefined();
    for (const box of boxes) expect(hits(placed(NAME, by), box)).toBe(false);
  });

  test('それでも入らなければ、小さくする', () => {
    const boxes = fence(8);
    const by = only(boxes);
    expect(by?.scale).toBeLessThan(1);
    for (const box of boxes) expect(hits(placed(NAME, by), box)).toBe(false);
  });

  test('どう縮めても掛かるなら、回しも縮めもしない', () => {
    const by = only(fence(4));
    expect(by?.isUpright).toBeUndefined();
    expect(by?.scale).toBeUndefined();
  });

  test('隣の部品の物に見える所へは、回しも縮めもして逃がさない', () => {
    // 空いているのは、隣の部品 (12〜16) のすぐ右だけ。
    const boxes = [wall(-200, 16.5, 10.5, 60), wall(-200, 16.5, -60, -10.5), wall(-60, -0.5, -60, 60), wall(4.5, 12, -60, 60), wall(30, 200, -60, 60)];
    const by = only(boxes, [{ part: 1, body: wall(12, 16, -10, 10) }]);
    expect(placed(NAME, by).left).toBeLessThan(16);
  });

  test('詰まった名札が何十あっても、すぐ決まる', () => {
    const count = 100;
    const at = (index: number): Vec => ({ x: (index % 20) * 30, y: Math.floor(index / 20) * 30 });
    const captions = Array.from({ length: count }, (_, index): Caption => ({ ...NAME, owner: `R${index}`, cx: at(index).x, cy: -at(index).y }));
    const movable = Array.from({ length: count }, (_, index): Movable => ({ part: index, body: wall(at(index).x - 2, at(index).x + 2, at(index).y - 10, at(index).y + 10) }));
    const boxes = Array.from({ length: 160 }, (_, line) => wall(line * 4 - 20, line * 4 - 19.6, -40, 500));
    const started = performance.now();
    captionMoves(captions, movable, { ...newTrace(), boxes, owners: captions.map((_, index) => index) });
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
