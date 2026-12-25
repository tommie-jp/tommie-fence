import { describe, expect, test } from 'vitest';
import { scenesOfCircuit } from '../index.ts';

const fence = (...lines: string[]) => lines.join('\n');

describe('the scene that fence-check reads (52 docs/148)', () => {
  test('two-terminal parts give a body and a lead; wires bend at their corner', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  V1: dc 1,3 1,1 5V',
      '  R1: resistor 1,1 3,1 1k',
      'wires:',
      '  - 3,1 -| 1,3',
    ));
    expect(scene?.approximate).toBe(true);
    expect(scene?.parts.map((part) => part.id)).toEqual(['V1', 'R1']);
    expect(scene?.wires.filter((wire) => wire.lead === true).map((wire) => wire.id)).toEqual(['V1', 'R1']);
    const bent = scene?.wires.find((wire) => wire.id === 'wire(3,1-1,3)');
    expect(bent?.points).toHaveLength(3);
  });

  test('wires to pins of multi-terminal parts are followed to the pin', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  Q1: npn 3,3',
      '  R1: resistor 1,1 3,1 1k',
      'wires:',
      '  - 3,1 -- Q1.C',
    ));
    expect(scene?.skipped).toBe(0);
    expect(scene?.wires.some((wire) => wire.id === 'wire(3,1-Q1.collector)')).toBe(true);
  });

  test('wires carry the name of their net; wires that reach no part still differ', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  G1: ground 1,3',
      '  R1: resistor 1,1 1,3 1k',
      'wires:',
      '  - 1,3 -- 3,3',
      '  - 3,3 -- 5,3',
      '  - 1,5 -- 3,5',
      '  - 1,7 -- 3,7',
    ));
    const nets = scene?.wires.filter((wire) => wire.lead !== true).map((wire) => wire.net);
    expect(nets?.slice(0, 2)).toEqual(['GND', 'GND']);
    expect(new Set(nets).size).toBe(3);
  });

  test('a short has a lead but no body', () => {
    const [scene] = scenesOfCircuit(fence('parts:', '  S1: short 1,1 3,1'));
    expect(scene?.parts).toEqual([]);
    expect(scene?.wires).toHaveLength(1);
  });

  test('no parts, no scene', () => {
    expect(scenesOfCircuit('title: 空\n')).toEqual([]);
  });
});

describe('captions: the names and values the drawer placed (52 docs/148 step C)', () => {
  const edges = ({ rect }: { readonly rect: { cx: number; cy: number; width: number; height: number } }) => ({
    left: rect.cx - rect.width / 2, right: rect.cx + rect.width / 2, top: rect.cy - rect.height / 2, bottom: rect.cy + rect.height / 2,
  });

  test('a name and a value per two-terminal part, a name for a one-terminal part', () => {
    const [scene] = scenesOfCircuit(fence(
      'parts:',
      '  ANT: antenna 1,1',
      '  R1: resistor 1,1 3,1 1k',
      '  GND1: ground 3,1',
    ));
    expect(scene?.captions.map(({ owner, role }) => `${owner}:${role}`)).toEqual(['ANT:name', 'R1:name', 'R1:value']);
    // 横に置いた部品は、値が上 (y が小さい)・名前が下。どちらも部品の真ん中の x。
    const [, name, value] = scene!.captions;
    expect(value!.rect.cy).toBeLessThan(name!.rect.cy);
    expect(value!.rect.cx).toBeCloseTo(name!.rect.cx, 3);
    expect(scene!.captions.every(({ rect }) => rect.angle === 0 && rect.width > 0 && rect.height > 0)).toBe(true);
  });

  test('the germanium radio at pitch 1.2: the value of L1 ends where the name of VC1 begins', () => {
    const [scene] = scenesOfCircuit(fence(
      'style:',
      '  pitch: 1.2',
      'parts:',
      '  L1: inductor 2,2 2,5 240uH',
      '  VC1: capacitor-var 4,2 4,5 20p-270p',
    ));
    const value = scene!.captions.find(({ owner, role }) => owner === 'L1' && role === 'value')!;
    const name = scene!.captions.find(({ owner, role }) => owner === 'VC1' && role === 'name')!;
    // 同じ行にあり、間は 1 px も無い (図では `240 µHVC1` と読める)。
    expect(edges(value).top).toBeCloseTo(edges(name).top, 3);
    const gap = edges(name).left - edges(value).right;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(1);
  });

  test('a slanted part turns its captions with it', () => {
    const [scene] = scenesOfCircuit(fence('parts:', '  R1: resistor 1,3 3,1 1k'));
    expect(scene?.captions).toHaveLength(2);
    // 右上がりの部品は反時計回りに 45 度 (SVG の向きでは負)。
    for (const { rect } of scene!.captions) expect(rect.angle).toBeCloseTo(-Math.PI / 4, 3);
  });

  test('a KiCad part gives its name and its symbol name; a generic symbol gives only its name', () => {
    const [scene] = scenesOfCircuit(fence('parts:', '  U1: kicad 5,4 Timer/NE555P', '  R9: kicad 9,4 Device/R'));
    expect(scene?.captions.map(({ owner, role }) => `${owner}:${role}`)).toEqual(['U1:name', 'U1:value', 'R9:name']);
    // 名札は胴の上、記号の名前は胴の下。
    const [name, value] = scene!.captions;
    expect(name!.rect.cy).toBeLessThan(value!.rect.cy);
  });
});

describe('pin positions come from the drawer (52 docs/148)', () => {
  const source = fence(
    'parts:',
    '  Q1: npn 3,3',
    '  R1: resistor 1,1 3,1 1k',
    'wires:',
    '  - 3,1 -- Q1.C',
  );

  test('pin wires are checked and the part gets a body, with no probe', () => {
    const [scene] = scenesOfCircuit(source);
    expect(scene?.skipped).toBe(0);
    const pin = scene?.wires.find((wire) => wire.id === 'wire(3,1-Q1.collector)')?.points;
    expect(pin).toHaveLength(2);
    expect(pin?.[0]?.y).toBeCloseTo(0, 1);
    const body = scene?.parts.find((part) => part.id === 'Q1');
    expect(body?.rect?.width).toBeGreaterThan(0);
    expect(body?.rect?.height).toBeGreaterThan(0);
    expect(body?.pins).toHaveLength(1);
    expect(body?.pins?.[0]).toEqual(pin?.[1]);
  });

  test('a bent wire to a pin has a corner', () => {
    const bent = fence('parts:', '  Q1: npn 3,3', '  R1: resistor 1,1 2,1 1k', 'wires:', '  - 2,1 -| Q1.C');
    const [scene] = scenesOfCircuit(bent);
    expect(scene?.wires.find((wire) => wire.id === 'wire(2,1-Q1.collector)')?.points).toHaveLength(3);
  });
});

describe('the pins of a multi-terminal part, wired or not', () => {
  const chip = (...wires: string[]) => scenesOfCircuit(fence('parts:', '  U1: ic 6,4 NE555', ...(wires.length > 0 ? ['wires:', ...wires] : [])))[0]!.terminals!;

  test('every pin has its name, the way into the box and its net', () => {
    const pins = chip('  - U1.THRES |- 2,6', '  - U1.TRIG -- 2,4.5');
    expect(pins).toHaveLength(8);
    const [thres, trig, out, vcc] = ['THRES', 'TRIG', 'OUT', 'VCC'].map((name) => pins.find((pin) => pin.name === name)!);
    expect([thres!.inward, out!.inward, vcc!.inward]).toEqual([0, 180, 90]);
    expect(thres!.at.x).toBeCloseTo(trig!.at.x, 3);
    expect(thres!.net).not.toBeNull();
    expect(thres!.net).not.toBe(trig!.net);
    expect(out!.net).toBeNull();
  });

  test('the net of a pin is written as the net of its wire', () => {
    const [scene] = scenesOfCircuit(fence('parts:', '  U1: ic 6,4 NE555', 'wires:', '  - U1.TRIG -- 2,4.5'));
    const pin = scene!.terminals!.find(({ name }) => name === 'TRIG')!;
    expect(pin.net).toBe(scene!.wires[0]!.net);
  });

  test('a KiCad symbol gives the pins it shows, without the ones it hides', () => {
    const names = (ref: string) => scenesOfCircuit(fence('parts:', `  U1: kicad 5,4 ${ref}`))[0]!.terminals!.map(({ name }) => name);
    expect(names('Timer/NE555P')).toHaveLength(8);
    // LM741 の 8 番 (NC) は隠れている。
    expect(names('Amplifier_Operational/LM741')).toHaveLength(7);
  });
});
