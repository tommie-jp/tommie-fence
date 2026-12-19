import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

/** 自前で描いた SVG (描けない図は null)。 */
const draw = (source: string): string | null => compileCircuit(source, { draw: true }).drawn ?? null;

const RC = [
  'parts:',
  '  IN: port 1,1',
  '  R1: resistor 1,1 3,1 10k',
  '  C1: capacitor 3,1 3,3 100n',
  '  G1: ground 3,3',
  'wires:',
  '  - 3,1 -- 5,1',
  'style:',
  '  stamp: off',
].join('\n');

const texts = (svg: string): string[] =>
  [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map(([, inner = '']) => inner.replace(/<[^>]*>/g, ''));

describe('自前で描ける図', () => {
  test('draws nothing unless it is asked to', () => {
    expect(compileCircuit(RC).drawn).toBeUndefined();
    expect(compileCircuit(RC, { draw: true, target: 'latex' }).drawn).toBeUndefined();
  });

  test('draws a figure of resistors, capacitors, rails, grounds and ports', () => {
    const svg = draw(RC);

    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[\d.]+" height="[\d.]+" viewBox="/);
    expect(texts(svg ?? '')).toEqual(['IN', 'R1', '10 kΩ', 'C1', '100 nF']);
  });

  test('uses no TeX font and leaves no mark behind', () => {
    const svg = draw(RC) ?? '';

    expect(svg).not.toMatch(/font-family="cm/);
    expect(svg).not.toContain('#fe00fe');
  });

  test('writes the colours the finishing step repaints, as the TeX engine did', () => {
    const svg = draw(`${RC}\n  grid: on`) ?? '';

    // 線は #000、升目は gray。仕上げ (render/theme.ts) がテーマの色に塗り替える。
    expect(svg).toContain('stroke="#000"');
    expect(svg).toContain('fill="gray"');
  });

  test('sets the subscript of an id and the unit of a value, as the fence text does', () => {
    const svg = draw(RC) ?? '';

    expect(svg).toContain('>R<tspan dy="0.262em" font-size="80%">1</tspan></text>');
    expect(svg).toContain('>10 kΩ</text>');
  });

  test('escapes what the writer wrote', () => {
    const svg = draw('title: "<b>&"\nparts:\n  R1: resistor 1,1 2,1') ?? '';

    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).not.toContain('<b>');
  });
});

describe('TeX の図から測った置き場', () => {
  // 1 cm = 28.4528 pt、番地の間は 2 cm。数は circuitikz 1.0 の図を測った物 (52 の docs/185)。
  test('draws the zigzag of a resistor half a line width past its body and shifted the same way', () => {
    const svg = draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  stamp: off') ?? '';

    // 真ん中は x = 56.906。始まりは体の半分 13.657 と線の太さ 0.8 だけ手前、山は 4.686 おき。
    expect(svg).toContain('stroke-width="1.6" stroke-linejoin="bevel" d="M42.448 0L45.591 -5.121L50.277 5.121');
    expect(svg).toContain('L71.363 0"');
  });

  test('draws the leads up to the body', () => {
    const svg = draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  stamp: off') ?? '';

    expect(svg).toContain('d="M0 0L43.248 0"');
    expect(svg).toContain('d="M70.563 0L113.811 0"');
  });

  test('draws the plates of a capacitor a fifth of the symbol apart', () => {
    const svg = draw('parts:\n  C1: capacitor 1,1 3,1\nstyle:\n  stamp: off') ?? '';

    expect(svg).toContain('d="M53.491 10.243L53.491 -10.243"');
    expect(svg).toContain('d="M60.32 10.243L60.32 -10.243"');
  });

  test('puts the name under a resistor and its value over it', () => {
    const svg = draw('parts:\n  R1: resistor 1,1 3,1 10k\nstyle:\n  stamp: off') ?? '';

    expect(svg).toMatch(/<text x="56\.906" y="15\.648"[^>]*text-anchor="middle">R</);
    expect(svg).toMatch(/<text x="56\.906" y="-8\.863"[^>]*text-anchor="middle">10 kΩ</);
  });

  test('widens the ground with the wire, so its bars stay apart', () => {
    const thin = draw('parts:\n  G1: ground 1,1\nstyle:\n  stamp: off\n  wire-width: 0.4') ?? '';
    const thick = draw('parts:\n  G1: ground 1,1\nstyle:\n  stamp: off') ?? '';

    expect(thin).toContain('d="M0 0L0 10.243"');
    expect(thick).toContain('d="M0 0L0 13.93"');
  });

  test('dots a node where three ends meet, and only there', () => {
    const svg = draw(RC) ?? '';

    expect([...svg.matchAll(/<circle [^>]*fill="#000"/g)]).toHaveLength(1);
    expect(svg).toContain('<circle cx="113.811" cy="0" r="1.366" fill="#000"');
  });

  test('bends a wire across first for -| and down first for |-', () => {
    const wires = (operator: string): string =>
      draw(`parts:\n  R1: resistor 1,1 2,1\nwires:\n  - 2,1 ${operator} 3,2\nstyle:\n  stamp: off`) ?? '';

    expect(wires('-|')).toContain('d="M56.906 0L113.811 0L113.811 56.906"');
    expect(wires('|-')).toContain('d="M56.906 0L56.906 56.906L113.811 56.906"');
  });

  test('sizes the figure as the TeX engine did', () => {
    // 抵抗 1 本 (4 cm) と名札と値: 114.611 × 28.493 pt (TeX の図の viewBox)。
    const svg = draw('parts:\n  R1: resistor 1,1 3,1 10k\nstyle:\n  stamp: off') ?? '';
    const [, , , width, height] = (/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg) ?? []).map(Number);

    expect(width).toBeCloseTo(114.611, 1);
    expect(height).toBeGreaterThan(20);
  });
});

describe('題と刻印', () => {
  test('sets the title in bold over the figure and the stamp under it', () => {
    const svg = draw('title: 題\nparts:\n  R1: resistor 1,1 3,1') ?? '';

    expect(svg).toMatch(/font-size="17\.28" font-weight="bold">題<\/text>/);
    expect(svg).toMatch(/fill="gray"[^>]*text-anchor="end">circuit-fence [\d.]+<\/text>/);
  });

  test('leaves the stamp out when it is turned off', () => {
    expect(draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  stamp: off')).not.toContain('circuit-fence');
  });
});

describe('自前で描けない図は TeX に任せる', () => {
  const part = (line: string): string | null => draw(`parts:\n  R1: resistor 1,1 3,1\n  ${line}`);

  test('a symbol it has not learned yet', () => {
    expect(part('D1: diode 3,1 5,1')).toBeNull();
    expect(part('Q1: npn 4,2')).toBeNull();
  });

  test('a current or a voltage arrow', () => {
    expect(draw('parts:\n  R1: resistor 1,1 3,1 i=I')).toBeNull();
    expect(draw('parts:\n  R1: resistor 1,1 3,1 v=V')).toBeNull();
  });

  test('a turned ground', () => {
    expect(part('G1: ground 3,1 r90')).toBeNull();
  });

  test('a note that is a shape', () => {
    expect(draw('parts:\n  R1: resistor 1,1 3,1\nnotes:\n  - circle R1 red')).toBeNull();
  });

  test('another standard of symbols', () => {
    expect(draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  standard: european')).toBeNull();
  });
});
