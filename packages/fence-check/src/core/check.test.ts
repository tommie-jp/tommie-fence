import type { Scene, SceneBody, SceneWire } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { checkScene } from './check.ts';

const body = (id: string, cx: number, cy: number, width: number, height: number, pins: { x: number; y: number }[] = []): SceneBody =>
  ({ id, rect: { cx, cy, width, height, angle: 0 }, pins, line: null });
const wire = (id: string, points: [number, number][], line: number | null = null): SceneWire =>
  ({ id, points: points.map(([x, y]) => ({ x, y })), line });
const scene = (over: Partial<Scene>): Scene => ({
  fence: 'breadboard', sheet: null, parts: [], wires: [], captions: [], approximate: false, skipped: 0, ...over,
});
const kinds = (found: readonly { kind: string }[]) => found.map((one) => one.kind);

describe('1. overlapping bodies', () => {
  test('reports the pair with the depth in px', () => {
    const found = checkScene(scene({ parts: [body('R1', 0, 0, 40, 10), body('C1', 30, 0, 30, 10)] }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'overlap', a: 'R1', b: 'C1', amount: 5, unit: 'px', grade: 'sure' });
  });

  test('keeps quiet below the threshold', () => {
    const found = checkScene(scene({ parts: [body('R1', 0, 0, 40, 10), body('C1', 34.6, 0, 30, 10)] }));
    expect(found).toEqual([]);
  });

  test('marks findings on approximate scenes as uncertain', () => {
    const found = checkScene(scene({ fence: 'circuit', approximate: true, parts: [body('R1', 0, 0, 40, 10), body('C1', 30, 0, 30, 10)] }));
    expect(found[0]?.grade).toBe('uncertain');
  });
});

describe('2. wires through bodies', () => {
  test('reports how far a wire runs inside a body', () => {
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 40, 20)], wires: [wire('wire#1', [[-50, 0], [50, 0]], 7)] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-part', a: 'wire#1', b: 'U1', amount: 40, line: 7 })]);
  });

  test('lets a wire reach a pin of the part', () => {
    const pin = { x: 10, y: 0 };
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 40, 20, [pin])], wires: [wire('wire#1', [[50, 0], [10, 0]])] }));
    expect(found).toEqual([]);
  });

  test('a wire leaving a pin straight back through its own box is reported', () => {
    // 箱の左の辺のピンから右へ引いた線 (52 の docs/149、Analog Discovery の箱)。
    const pin = { x: -20, y: 0 };
    const found = checkScene(scene({ parts: [body('AD', 0, 0, 40, 60, [pin])], wires: [wire('wire#1', [[-20, 0], [100, 0]])] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-part', b: 'AD', amount: 38 })]);
  });

  test('an end pin of a DIP may leave by the near side even when another side is nearer', () => {
    // 縦に置いた DIP の 8 番 (右上)。いちばん近いのは右の辺だが、上へ出る線は胴を渡らない。
    const pin = { x: 30, y: -25 };
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 70, 80, [pin])], wires: [wire('wire#1', [[30, -25], [30, -100]])] }));
    expect(found).toEqual([]);
  });

  test('a pin under its body may leave by the nearest edge (an IC or SMA on a perfboard)', () => {
    const pin = { x: 0, y: 10 };
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 80, 60, [pin])], wires: [wire('wire#1', [[0, 10], [0, 60]])] }));
    expect(found).toEqual([]);
  });

  test('a pin under its body that runs across the body is reported', () => {
    const pin = { x: 0, y: 10 };
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 80, 60, [pin])], wires: [wire('wire#1', [[0, 10], [0, -60]])] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-part', b: 'U1', amount: 18 })]);
  });

  test('a wire between two pins under the same body is reported (it is hidden)', () => {
    const pins = [{ x: -30, y: -5 }, { x: -30, y: 15 }];
    const found = checkScene(scene({ parts: [body('U1', 0, 0, 70, 80, pins)], wires: [wire('wire#1', [[-30, -5], [-30, 15]])] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-part', b: 'U1' })]);
  });

  test('a wire from a pin to the point the part was placed at is not hidden wiring', () => {
    // SMA のピンから、置いた番地 (記号の中心) へ引く短い線 (03-nanovna の治具)。
    const found = checkScene(scene({
      fence: 'perfboard',
      parts: [{ ...body('J2', 0, 0, 30, 30, [{ x: -12, y: 0 }]), joins: [{ x: 0, y: 0 }] }],
      wires: [wire('wire#2', [[-12, 0], [0, 0]]), wire('wire#1', [[-200, 0], [0, 0]])],
    }));
    expect(found).toEqual([]);
  });

  test('does not count a lead against its own body', () => {
    const found = checkScene(scene({ parts: [body('R1', 0, 0, 40, 10)], wires: [{ ...wire('R1', [[-50, 0], [50, 0]]), lead: true }] }));
    expect(found).toEqual([]);
  });
});

describe('3. crossings and four-way junctions', () => {
  test('counts a plus-shaped crossing between two wires', () => {
    const found = checkScene(scene({ wires: [wire('wire#1', [[-10, 0], [10, 0]]), wire('wire#2', [[0, -10], [0, 10]])] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'crossing', a: 'wire#1', b: 'wire#2', amount: 1, unit: 'point' })]);
  });

  test('a T is not a crossing', () => {
    // breadboard では T の字そのものが 1 つの穴に 2 本 (wire-pin) になるので、perf で見る。
    const found = checkScene(scene({ fence: 'perfboard', wires: [wire('wire#1', [[-10, 0], [10, 0]]), wire('wire#2', [[0, 0], [0, 10]])] }));
    expect(found).toEqual([]);
  });

  test('on a schematic, four arms meeting at one end point is a four-way junction', () => {
    const found = checkScene(scene({
      fence: 'circuit',
      wires: [wire('wire#1', [[-10, 0], [10, 0]]), wire('wire#2', [[0, 0], [0, 10]]), wire('wire#3', [[0, 0], [0, -10]])],
    }));
    expect(kinds(found)).toEqual(['junction4']);
  });

  test('a ladder node (two straight arms and two diagonals) is not a cross', () => {
    // コッククロフト・ウォルトンの梯子の節点 (52 の docs/149 で、よく見る定型として外した)。
    const found = checkScene(scene({
      fence: 'circuit',
      wires: [
        wire('C1', [[-10, 0], [0, 0]]), wire('C3', [[0, 0], [10, 0]]),
        wire('D1', [[-10, 10], [0, 0]]), wire('D2', [[0, 0], [10, 10]]),
      ],
    }));
    expect(found.filter((one) => one.kind === 'junction4')).toEqual([]);
  });

  test('a T on a schematic is fine', () => {
    const found = checkScene(scene({ fence: 'circuit', wires: [wire('wire#1', [[-10, 0], [10, 0]]), wire('wire#2', [[0, 0], [0, 10]])] }));
    expect(found).toEqual([]);
  });

  test('boards do not look for four-way junctions (holes join wires there)', () => {
    const found = checkScene(scene({
      wires: [wire('wire#1', [[-10, 0], [0, 0]]), wire('wire#2', [[10, 0], [0, 0]]), wire('wire#3', [[0, 10], [0, 0]]), wire('wire#4', [[0, -10], [0, 0]])],
    }));
    expect(found).toEqual([]);
  });
});

describe("9. wires that run on top of each other (wire-overlap)", () => {
  // ほかの項目 (ブレッドボードの wire-pin など) は見ない。
  const overlapsOf = (over: Partial<Scene>) => checkScene(scene(over)).filter((one) => one.kind === 'wire-overlap');
  test('two parallel wires 2 px apart over 30 px are one finding with the shared length', () => {
    const found = overlapsOf({ wires: [wire('wire#1', [[0, 0], [60, 0]]), wire('wire#2', [[20, 2], [50, 2]])] });
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-overlap', a: 'wire#1', b: 'wire#2', amount: 30, unit: 'px' })]);
  });

  test('lines 4 px apart (the lanes the router lays side by side) are separate lines', () => {
    expect(overlapsOf({ wires: [wire('wire#1', [[0, 0], [60, 0]]), wire('wire#2', [[0, 4], [60, 4]])] })).toEqual([]);
  });

  test('a short overlap (under 10 px) is not counted', () => {
    expect(overlapsOf({ wires: [wire('wire#1', [[0, 0], [60, 0]]), wire('wire#2', [[55, 1], [90, 1]])] })).toEqual([]);
  });

  test('wires that meet at an end are the same node and are not counted', () => {
    // 同じ穴・同じ節点へ集まる線 (同じネット) は重なって見えてよい。
    const found = overlapsOf({ wires: [wire('wire#1', [[0, 0], [0, 60]]), wire('wire#2', [[0, 20], [0, 60]])] });
    expect(found).toEqual([]);
  });

  test('wires on the same net (into the same strip of holes) are not counted', () => {
    const found = overlapsOf({
      wires: [{ ...wire('wire#1', [[0, 0], [0, 60]]), net: 'N3' }, { ...wire('wire#2', [[0, 20], [0, 80]]), net: 'N3' }],
    });
    expect(found).toEqual([]);
  });

  test('wires on different nets are counted even when both nets are known', () => {
    const found = overlapsOf({
      wires: [{ ...wire('wire#1', [[0, 0], [0, 60]]), net: 'N3' }, { ...wire('wire#2', [[1, 20], [1, 80]]), net: 'GND' }],
    });
    expect(found).toHaveLength(1);
  });

  test('a wire laid along a lead of a part is counted (schematics)', () => {
    const found = checkScene(scene({
      fence: 'circuit',
      wires: [{ ...wire('R1', [[0, 0], [80, 0]]), lead: true }, wire('wire#3', [[10, 1], [70, 1]])],
    }));
    expect(found).toEqual([expect.objectContaining({ kind: 'wire-overlap', a: 'R1', b: 'wire#3', amount: 60 })]);
  });

  test('crossing wires are not parallel', () => {
    expect(overlapsOf({ wires: [wire('wire#1', [[0, 0], [60, 0]]), wire('wire#2', [[30, -30], [30, 30]])] })).toEqual([]);
  });
});

describe('6. power and GND wires bend (power-branch)', () => {
  const branchesOf = (over: Partial<Scene>) => checkScene(scene(over)).filter((one) => one.kind === 'power-branch');
  const power = (id: string, points: [number, number][], ends: ['hole' | 'rail' | 'device', 'hole' | 'rail' | 'device']): SceneWire =>
    ({ ...wire(id, points), net: '+t', power: true, ends });

  test('a power wire from a hole to the rail with a bend is counted, by its bends', () => {
    const found = branchesOf({ wires: [power('wire(a5-+t7)', [[0, 0], [0, -20], [40, -20], [40, -40]], ['hole', 'rail'])] });
    // 縦・横・縦の 3 区間なので、折れ点は 2 つ。
    expect(found).toEqual([expect.objectContaining({ kind: 'power-branch', a: 'wire(a5-+t7)', amount: 2, unit: 'point' })]);
  });

  test('a straight power wire down its own column is fine', () => {
    expect(branchesOf({ wires: [power('wire(a5-+t5)', [[0, 0], [0, -40]], ['hole', 'rail'])] })).toEqual([]);
  });

  test('wires from an off-board supply and wires joining two rails may bend', () => {
    expect(branchesOf({
      wires: [
        power('wire(PSU.+-+t2)', [[0, 0], [0, 20], [40, 20]], ['device', 'rail']),
        power('wire(+t60-+b60)', [[0, 0], [20, 0], [20, 200]], ['rail', 'rail']),
      ],
    })).toEqual([]);
  });

  test('signal wires and scenes without nets are not looked at', () => {
    expect(branchesOf({
      wires: [
        { ...wire('wire(a5-a20)', [[0, 0], [0, 20], [40, 20]]), net: 'N1', power: false, ends: ['hole', 'hole'] },
        wire('wire(a3-+t9)', [[0, 0], [0, 20], [40, 20]]),
      ],
    })).toEqual([]);
  });
});

describe('4. captions', () => {
  const caption = (owner: string, cx: number, cy: number, width = 30, height = 10) =>
    ({ owner, rect: { cx, cy, width, height, angle: 0 } });

  test('a caption sitting on its own body is reported against the body', () => {
    const found = checkScene(scene({ parts: [body('P2', 0, 0, 10, 38)], captions: [caption('P2', 0, 20)] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'caption', a: 'caption:P2', b: 'P2(body)' })]);
  });

  test('two captions on top of each other', () => {
    const found = checkScene(scene({ captions: [caption('R1', 0, 0), caption('D1', 10, 2)] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'caption', a: 'caption:R1', b: 'caption:D1' })]);
  });

  test('a wire struck through a caption', () => {
    const found = checkScene(scene({ captions: [caption('R2', 0, 0)], wires: [wire('wire#9', [[0, -20], [0, 20]])] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'caption', a: 'caption:R2', b: 'wire#9', amount: 10 })]);
  });

  test('a caption clear of everything is not reported', () => {
    const found = checkScene(scene({ parts: [body('R1', 0, 0, 30, 10)], captions: [caption('R1', 0, 20)] }));
    expect(found).toEqual([]);
  });

  test('on an approximate scene a caption is not held against its own estimated body', () => {
    const found = checkScene(scene({
      fence: 'circuit', approximate: true, parts: [body('F1', 0, 0, 10, 38), body('R9', 0, 60, 10, 38)], captions: [caption('F1', 0, 20), caption('F1', 0, 60)],
    }));
    // 自分の胴 (F1) とは数えず、ほかの部品の胴 (R9) とは数える。
    expect(found.map(({ a, b }) => [a, b])).toEqual([['caption:F1', 'R9']]);
  });
});

describe("4'. captions that read as one word (caption-gap)", () => {
  const caption = (owner: string, left: number, width: number, role?: 'name' | 'value', cy = 0) =>
    ({ owner, ...(role === undefined ? {} : { role }), rect: { cx: left + width / 2, cy, width, height: 12, angle: 0 } });

  test('a value and the next name on one line, closer than a word space', () => {
    // ゲルマラジオの例: L1 の値 `240 µH` の右端と VC1 の名前の左端の間が 0.5 px。
    const found = checkScene(scene({ fence: 'circuit', approximate: true, captions: [caption('L1', 55, 43, 'value'), caption('VC1', 98.5, 20, 'name')] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'caption-gap', a: 'value:L1', b: 'caption:VC1', amount: 0.5, unit: 'px', grade: 'uncertain' })]);
  });

  test('touching captions count as a gap of 0, not as an overlap', () => {
    const found = checkScene(scene({ captions: [caption('R1', 0, 30), caption('R2', 29.5, 30)] }));
    expect(found).toEqual([expect.objectContaining({ kind: 'caption-gap', a: 'caption:R1', b: 'caption:R2', amount: 0 })]);
  });

  test('a clear word space apart is fine', () => {
    expect(checkScene(scene({ captions: [caption('R1', 0, 30), caption('R2', 34, 30)] }))).toEqual([]);
  });

  test('captions on different lines are not a pair', () => {
    expect(checkScene(scene({ captions: [caption('R1', 0, 30), caption('R2', 31, 30, undefined, 14)] }))).toEqual([]);
  });

  test('overlapping captions stay an overlap', () => {
    const found = checkScene(scene({ captions: [caption('R1', 0, 30), caption('R2', 20, 30)] }));
    expect(kinds(found)).toEqual(['caption']);
  });
});

describe('5. wires over pins and wire ends (52 docs/151)', () => {
  const only = (found: readonly { kind: string }[], kind: string) => found.filter((one) => one.kind === kind);

  test('a wire over a pin of another part is reported, one finding per part with the hole count', () => {
    const r1 = body('R1', 30, 20, 40, 8, [{ x: 0, y: 20 }, { x: 60, y: 20 }]);
    const r3 = body('R3', 100, 60, 20, 8, [{ x: 0, y: 60 }]);
    const found = checkScene(scene({ parts: [r1, r3], wires: [wire('wire(SC.1+-a0)', [[0, 0], [0, 200]])] }));
    expect(only(found, 'wire-pin')).toEqual([
      expect.objectContaining({ a: 'wire(SC.1+-a0)', b: 'R1', amount: 1, unit: 'point' }),
      expect.objectContaining({ a: 'wire(SC.1+-a0)', b: 'R3', amount: 1, unit: 'point' }),
    ]);
  });

  test('a wire ending on a pin is fine', () => {
    const r1 = body('R1', 30, 20, 40, 8, [{ x: 0, y: 20 }]);
    const found = checkScene(scene({ parts: [r1], wires: [wire('w', [[0, 200], [0, 20]])] }));
    expect(only(found, 'wire-pin')).toEqual([]);
  });

  test('a wire over the end of another wire is reported against that wire', () => {
    const found = checkScene(scene({ wires: [wire('long', [[0, 0], [0, 200]]), wire('short', [[0, 100], [80, 100]])] }));
    expect(only(found, 'wire-pin')).toEqual([expect.objectContaining({ a: 'long', b: 'short', amount: 1 })]);
  });

  test('a wire half a hole away from a pin is fine', () => {
    const r1 = body('R1', 30, 20, 40, 8, [{ x: 10, y: 20 }]);
    const found = checkScene(scene({ parts: [r1], wires: [wire('w', [[0, 0], [0, 200]])] }));
    expect(only(found, 'wire-pin')).toEqual([]);
  });

  test.each(['circuit', 'perfboard'] as const)('%s is not checked (a wire may run through a junction or along a net)', (fence) => {
    const r1 = body('R1', 30, 20, 40, 8, [{ x: 0, y: 20 }]);
    const found = checkScene(scene({ fence, parts: [r1], wires: [wire('w', [[0, 0], [0, 200]])] }));
    expect(only(found, 'wire-pin')).toEqual([]);
  });
});

describe('5b. on a schematic, a wire over the tip of an IC pin', () => {
  // 箱の右の縁が x = 0。ピンの先は x = -10 にあり、箱へ向かう短い線が右 (0 度) へ伸びる。
  const chip = body('U1', 40, 20, 80, 80, []);
  const trig = (net: string | null) => ({ part: 'U1', name: 'TRIG', at: { x: -10, y: 20 }, inward: 0 as const, net, line: 2 });
  const on = (id: string, points: [number, number][], net: string): SceneWire => ({ ...wire(id, points), net });
  const found = (net: string | null, wires: readonly SceneWire[]) => checkScene(scene({ fence: 'circuit', parts: [chip], terminals: [trig(net)], wires }))
    .filter(({ kind }) => kind === 'wire-pin' || kind === 'junction4' || kind === 'crossing');

  test('of another net looks joined, so it is a wire-pin', () => {
    const wires = [on('w6', [[-10, 0], [-10, 40]], 'N2'), on('w2', [[-10, 20], [-40, 20]], 'N4')];
    expect(found('N4', wires)).toEqual([expect.objectContaining({ kind: 'wire-pin', a: 'w6', b: 'U1.TRIG', amount: 1, unit: 'point' })]);
  });

  test('that nothing is wired to is a wire-pin too', () => {
    expect(kinds(found(null, [on('w6', [[-10, 0], [-10, 40]], 'N2')]))).toEqual(['wire-pin']);
  });

  test('of the same net is a T, which is how the two pins are tied', () => {
    expect(found('N2', [on('w6', [[-10, 0], [-10, 40]], 'N2')])).toEqual([]);
  });

  test('of the same net with a wire leaving the other way makes a cross (NE555, pins 2 and 6)', () => {
    const wires = [on('w6', [[-10, 0], [-10, 40]], 'N2'), on('w2', [[-10, 20], [-40, 20]], 'N2')];
    expect(found('N2', wires)).toEqual([expect.objectContaining({ kind: 'junction4' })]);
  });

  test('is fine when the wire ends there, or passes beside it', () => {
    expect(found('N2', [on('w', [[-10, 0], [-10, 20]], 'N2')])).toEqual([]);
    expect(found('N4', [on('w', [[-20, 0], [-20, 40]], 'N2')])).toEqual([]);
  });
});

describe('6. a device box on the far side of the ravine (52 docs/151)', () => {
  const only = (found: readonly { kind: string }[]) => found.filter((one) => one.kind === 'device-side');
  const device = (pins: { x: number; y: number }[]): SceneBody => ({ ...body('SC', 0, -40, 100, 40, pins), offBoard: true });

  test('a box above the board whose wires all go below the ravine is reported per wire', () => {
    const found = checkScene(scene({
      ravines: [100],
      parts: [device([{ x: -20, y: -20 }, { x: 20, y: -20 }])],
      wires: [wire('wire(SC.1+-f1)', [[-20, -20], [-20, 150]]), wire('wire(SC.1--f9)', [[20, -20], [20, 150]])],
    }));
    expect(only(found)).toEqual([
      expect.objectContaining({ a: 'wire(SC.1+-f1)', b: 'SC', amount: 1, unit: 'point', grade: 'sure' }),
      expect.objectContaining({ a: 'wire(SC.1--f9)', b: 'SC', grade: 'sure' }),
    ]);
  });

  test('wires that stay on the near half are fine', () => {
    const found = checkScene(scene({
      ravines: [100],
      parts: [device([{ x: -20, y: -20 }])],
      wires: [wire('w', [[-20, -20], [-20, 50]])],
    }));
    expect(only(found)).toEqual([]);
  });

  test('a box with wires on both halves is reported as uncertain (split it or move an end)', () => {
    const found = checkScene(scene({
      ravines: [100],
      parts: [device([{ x: -20, y: -20 }, { x: 20, y: -20 }])],
      wires: [wire('near', [[-20, -20], [-20, 50]]), wire('far', [[20, -20], [20, 150]])],
    }));
    expect(only(found)).toEqual([expect.objectContaining({ a: 'far', b: 'SC', grade: 'uncertain' })]);
  });

  test('parts on the board are not devices', () => {
    const found = checkScene(scene({
      ravines: [100],
      parts: [body('R1', 0, 50, 40, 8, [{ x: 0, y: 50 }])],
      wires: [wire('w', [[0, 50], [0, 150]])],
    }));
    expect(only(found)).toEqual([]);
  });
});

describe('6 (second half). crossings name the kind of nets they cross', () => {
  const powered = (id: string, points: [number, number][], power: boolean): SceneWire => ({ ...wire(id, points), power });
  const crossingOf = (one: SceneWire, other: SceneWire) =>
    checkScene(scene({ wires: [one, other] })).find((found) => found.kind === 'crossing');

  test('a power wire across a signal wire is power-signal', () => {
    expect(crossingOf(powered('p', [[0, 0], [100, 0]], true), powered('s', [[50, -50], [50, 50]], false))?.nets).toBe('power-signal');
  });

  test('two signal wires are signal-signal; two power wires are power-power', () => {
    expect(crossingOf(powered('a', [[0, 0], [100, 0]], false), powered('b', [[50, -50], [50, 50]], false))?.nets).toBe('signal-signal');
    expect(crossingOf(powered('a', [[0, 0], [100, 0]], true), powered('b', [[50, -50], [50, 50]], true))?.nets).toBe('power-power');
  });

  test('scenes without nets leave it out', () => {
    expect(crossingOf(wire('a', [[0, 0], [100, 0]]), wire('b', [[50, -50], [50, 50]]))?.nets).toBeUndefined();
  });
});

describe('7. wires that take the long way (detour)', () => {
  const detoursOf = (over: Partial<Scene>) => checkScene(scene(over)).filter((one) => one.kind === 'detour');

  test('a wire twice as long as its ends are apart', () => {
    // 端の隔たり 40 px、長さ 40 + 40 + 40 = 120 px (3 倍)。
    const found = detoursOf({ wires: [wire('wire(a1-a3)', [[0, 0], [0, 40], [40, 40], [40, 0]], 3)] });
    expect(found).toEqual([expect.objectContaining({ kind: 'detour', a: 'wire(a1-a3)', amount: 120, unit: 'px', line: 3 })]);
  });

  test('a long straight wire of 15 pitches or more', () => {
    expect(detoursOf({ wires: [wire('long', [[0, 0], [320, 0]])] })).toHaveLength(1);
  });

  test('a short L-shaped wire is fine', () => {
    expect(detoursOf({ wires: [wire('l', [[0, 0], [0, 40], [60, 40]])] })).toEqual([]);
  });

  test('leaves out wires from an off-board device and a straight drop to a rail', () => {
    const device: SceneWire = { ...wire('dev', [[0, 0], [0, 400]]), ends: ['device', 'hole'] };
    const rail: SceneWire = { ...wire('rail', [[0, 0], [0, 320]]), ends: ['hole', 'rail'] };
    expect(detoursOf({ wires: [device, rail] })).toEqual([]);
  });

  test('leaves out a jumper between the top and bottom rails, even when it steps aside between columns', () => {
    // 上下のレールを渡す線は基板をまたぐのが当たり前。列の上を避けて半列ずれる (5 区間、348 px)。
    const points: [number, number][] = [[602, 30], [602, 40], [612, 40], [612, 348], [602, 348], [602, 358]];
    const jumper: SceneWire = { ...wire('wire(+t29-+b29)', points), ends: ['rail', 'rail'] };
    expect(detoursOf({ wires: [jumper] })).toEqual([]);
  });

  test('still counts a long wire with only one end on a rail', () => {
    const points: [number, number][] = [[0, 0], [0, 10], [10, 10], [10, 330], [0, 330], [0, 340]];
    const half: SceneWire = { ...wire('wire(-t1-j1)', points), ends: ['rail', 'hole'] };
    expect(detoursOf({ wires: [half] })).toHaveLength(1);
  });

  test('is not looked for on schematics', () => {
    expect(detoursOf({ fence: 'circuit', wires: [wire('w', [[0, 0], [0, 40], [40, 40], [40, 0]])] })).toEqual([]);
  });
});

describe('8. slanted wires (diagonal)', () => {
  const diagonalsOf = (over: Partial<Scene>) => checkScene(scene(over)).filter((one) => one.kind === 'diagonal');

  test('a perfboard wire longer than a pitch that is neither level nor upright', () => {
    const found = diagonalsOf({ fence: 'perfboard', wires: [wire('wire(a1-c4)', [[0, 0], [60, 40]], 2)] });
    expect(found).toEqual([expect.objectContaining({ kind: 'diagonal', a: 'wire(a1-c4)', amount: 72.1, unit: 'px' })]);
  });

  test('a one-pitch slant on a perfboard is fine (a lead bent to the next hole)', () => {
    expect(diagonalsOf({ fence: 'perfboard', wires: [wire('w', [[0, 0], [12, 12]])] })).toEqual([]);
  });

  test('any slanted segment on a schematic, graded uncertain', () => {
    const found = diagonalsOf({ fence: 'circuit', approximate: true, wires: [wire('w', [[0, 0], [0, 20], [10, 30]])] });
    expect(found).toEqual([expect.objectContaining({ kind: 'diagonal', amount: 14.1, grade: 'uncertain' })]);
  });

  test('breadboards are left alone (holes are joined by straight wires on purpose)', () => {
    expect(diagonalsOf({ wires: [wire('w', [[0, 0], [60, 40]])] })).toEqual([]);
  });
});
