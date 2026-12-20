import { describe, expect, test } from 'vitest';
import { MULTIPOLES } from './multipoles.generated.ts';
import { tipOf } from './drawCircuit.ts';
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

describe('TeX の図から取り出した記号', () => {
  const one = (line: string, style = ''): string | null => draw(`parts:\n  ${line}\nstyle:\n  stamp: off${style}`);

  test('draws a diode from the captured shape, turned along the part', () => {
    const across = one('D1: diode 1,1 3,1') ?? '';
    const down = one('D1: diode 1,1 1,3') ?? '';

    // 横向きの三角形の先は真ん中の 6.829 pt 先。縦向きでは同じ形が 90 度回る。
    expect(across).toContain('63.734 0');
    expect(down).toContain('0 63.734');
  });

  test('stops the leads where the body of the symbol begins', () => {
    expect(one('D1: diode 1,1 3,1')).toContain('d="M0 0L50.077 0"');
  });

  test('keeps the letter of a meter upright whichever way the meter runs', () => {
    const down = one('M1: voltmeter 1,1 1,3') ?? '';

    // 字は記号の真ん中 (x = 0、取り出しの丸めで 0.001 ずれる) に、回さずに置く。
    expect(down).toMatch(/<text x="-?0(\.00\d)?" y="[\d.]+"[^>]*text-anchor="middle">V<\/text>/);
    expect(down).not.toMatch(/rotate\([^)]*\)">V</);
  });

  test('turns the letter circuitikz draws inside a varistor with the symbol', () => {
    expect(one('R1: varistor 1,1 1,3')).toMatch(/transform="rotate\(90 [^)]*\)">U</);
  });

  test('draws the signs of a dc source along the part, plus on the side written first', () => {
    const up = one('V1: vsource 1,3 1,1') ?? '';

    // 先に書いた番地 (下) が + 側。+ は横棒と縦棒、− は横棒だけ。
    const bars = [...up.matchAll(/d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)"/g)]
      .map(([, x1, y1, x2, y2]) => [Number(x1), Number(y1), Number(x2), Number(y2)])
      .filter(([x1 = 0, y1 = 0, x2 = 0, y2 = 0]) => Math.hypot(x2 - x1, y2 - y1) < 6);
    expect(bars).toHaveLength(3);
    expect(bars.filter(([x1, , x2]) => x1 === x2)).toHaveLength(1);
  });

  test('draws the box resistor of the european and jis standards', () => {
    const boxed = one('R1: resistor 1,1 3,1', '\n  standard: jis') ?? '';

    expect(boxed).not.toContain('stroke-linejoin="bevel"');
    expect(boxed).toContain('Z"');
  });

  test('sets the value of an led beyond its light arrows', () => {
    const svg = one('D1: led 1,1 3,1 red') ?? '';

    // 矢の先 0.6 cm + 間 0.2 cm の外。ふつうの値 (縁から 3.2 pt) よりずっと遠い。
    const y = Number(/<text x="56\.906" y="(-[\d.]+)"[^>]*>red</.exec(svg)?.[1]);
    expect(y).toBeLessThan(-22);
  });
});

describe('形の注釈と回した記号', () => {
  const noted = (note: string): string =>
    draw(`parts:\n  R1: resistor 1,1 3,1\nnotes:\n  - ${note}\nstyle:\n  stamp: off`) ?? '';

  test('rings a part in the colour of the note', () => {
    expect(noted('circle R1 red')).toContain('<circle cx="56.906" cy="0" r="25.607" fill="none" stroke="#e5534b"');
  });

  test('frames an area with a dashed round-cornered box, and a solid one when asked', () => {
    expect(noted('box 1,2 3,3 blue')).toMatch(/stroke="#4c8eda"[^>]*stroke-dasharray="3 3"/);
    expect(noted('box 1,2 3,3 blue solid')).not.toContain('stroke-dasharray');
  });

  test('stops the line of an arrow short of its tip, and the tip at what it points to', () => {
    const svg = noted('arrow 5,1 4,1 red');

    // 指し先は x = 170.717。線は 5.485 手前で止まり、矢じりの先は 0.895 手前 (線の太さ 0.8 pt の tipOf)。
    expect(svg).toMatch(/L176\.20[23] 0"/);
    expect(svg).toContain('fill="#e5534b"');
    // 矢じりの奥の 2 点は先から 6.544、くぼみは 4.39 (TeX の図と同じ)。
    expect(svg).toMatch(/M171\.61[12] 0L178\.15[67] 3\.288L176\.00[12] 0/);
  });

  test('draws a plain line without a tip', () => {
    expect(noted('line 5,1 4,1 blue')).not.toContain('fill="#4c8eda"');
  });

  test('turns a ground about its terminal', () => {
    const svg = draw('parts:\n  G1: ground 1,1 r90\nstyle:\n  stamp: off') ?? '';

    // 時計回りに 90 度: 線は左へ伸びる。
    expect(svg).toContain('d="M0 0L-13.93 0"');
  });
});

describe('線の太さと記号の形', () => {

  test('draws a symbol whose points do not move in proportion to the line width, in its 0.8 pt shape', () => {
    // 按分で TeX と合わない記号 (XOR の 2 本目の弧・電池) も、0.8 pt の形のまま描く (52 の docs/182 の段 3)。
    expect(draw('parts:\n  U1: xor 6,4\nstyle:\n  wire-width: 1.6')).not.toBeNull();
    expect(draw('parts:\n  B1: battery 1,1 3,1\nstyle:\n  wire-width: 1.6')).not.toBeNull();
  });

  test('draws the current and voltage arrows, the port arrows and the pointer on any line width', () => {
    // 電流・電圧・端子の向きの矢は、TeX でも線の太さで形が変わらない。指し棒の矢じりは太さの式で描く (tipOf)。
    for (const width of ['0.4', '1.6', '2.4']) {
      const source = `parts:\n  R1: resistor 1,1 3,1 i=I\n  C1: capacitor 5,1 7,1 v=V\n  P1: port 1,4 in\nnotes:\n  - arrow 4,6 2,1\nstyle:\n  wire-width: ${width}`;
      expect(draw(source)).not.toBeNull();
    }
  });

  test('draws a symbol whose arrow heads grow in proportion to the line width, sized between the two captured widths', () => {
    for (const width of ['0.4', '1.2', '2.4']) {
      expect(draw(`parts:\n  Q1: npn 6,4\n  D1: led 1,1 3,1\n  T1: transformer 10,4\nstyle:\n  wire-width: ${width}`)).not.toBeNull();
    }
    const thin = draw('parts:\n  Q1: npn 6,4\nstyle:\n  stamp: off\n  wire-width: 0.4') ?? '';
    const thick = draw('parts:\n  Q1: npn 6,4\nstyle:\n  stamp: off\n  wire-width: 2.4') ?? '';
    expect(thin.replace(/stroke-width="[^"]*"/g, '')).not.toBe(thick.replace(/stroke-width="[^"]*"/g, ''));
  });

  test('draws a symbol whose shape does not change with the line width, on any line width', () => {
    for (const width of ['0.4', '1.6', '2.4']) {
      expect(draw(`parts:\n  U1: pico2 6,4\n  J1: sip4 12,4\n  U2: dip8 16,4\n  C1: capacitor 1,1 1,3\n  G1: and 20,4\nstyle:\n  wire-width: ${width}`)).not.toBeNull();
    }
  });

  test('draws the voltage of a tunable symbol in every standard, though its options change with the direction', () => {
    for (const standard of ['american', 'european', 'jis']) {
      expect(draw(`parts:\n  VR1: resistor-var 1,3 1,1 v=V\nstyle:\n  standard: ${standard}`)).not.toBeNull();
    }
    expect(draw('parts:\n  FB1: ferrite-bead 1,1 3,1 v=V')).not.toBeNull();
  });

  test('the american signs of a source, set from the middle of the symbol', () => {
    expect(texts(draw('parts:\n  B1: battery 1,1 3,1 v=V\nstyle:\n  stamp: off') ?? '')).toEqual(['B1', '+', '−', 'V']);
  });

  test('a captured symbol whose shape does not change with the line width, on a wire of another width', () => {
    expect(draw('parts:\n  D1: diode 1,1 3,1\nstyle:\n  wire-width: 1.2')).not.toBeNull();
    expect(draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  wire-width: 1.2')).not.toBeNull();
    expect(draw('parts:\n  R1: resistor 1,1 3,1\nstyle:\n  wire-width: 1.2\n  standard: jis')).not.toBeNull();
  });

  test('a wire that points at a pin of a gate on a thicker line', () => {
    expect(draw('parts:\n  R1: resistor 1,1 3,1\n  U1: xor 6,4\nwires:\n  - 3,1 -- U1.in1\nstyle:\n  wire-width: 1.6')).not.toBeNull();
  });
});

describe('斜めに置いた 2 行の名札', () => {
  test('turns both rows along the part, as a one-line name is turned', () => {
    const svg = draw('parts:\n  TH1: thermistor-ntc 1,1 3,3 10k\nstyle:\n  stamp: off') ?? '';
    expect(svg.match(/<text [^>]*transform="rotate\(/g)?.length).toBe(3);
  });
});

describe('european と jis の電圧の矢', () => {
  const arrow = (standard: string, written = 'v=V'): string => draw(`parts:\n  R1: resistor 1,1 3,1 ${written}\nstyle:\n  stamp: off\n  standard: ${standard}`) ?? '';

  test('bends an arc over the symbol in european, and draws a straight arrow in jis', () => {
    expect(arrow('european')).toMatch(/d="M[-\d. ]+C[-\d. ]+"/);
    expect(arrow('jis')).not.toMatch(/d="M[-\d. ]+C[-\d. ]+"/);
    expect(texts(arrow('jis'))).toContain('V');
  });

  test('turns the arc round when written with <', () => {
    expect(arrow('european', 'v<=V')).not.toBe(arrow('european'));
  });
});

describe('IEC の論理ゲート (standard: european)', () => {
  const gate = (line: string): string | null => draw(`parts:\n  ${line}\nstyle:\n  stamp: off\n  standard: european`);

  test('prints the sign inside the box, glyph by glyph where TeX put it', () => {
    expect(texts(gate('U1: and 2,2') ?? '')).toEqual(['&amp;', 'U1']);
    expect(texts(gate('U1: or 2,2') ?? '')).toEqual(['≥', '1', 'U1']);
    expect(texts(gate('U1: xor 2,2') ?? '')).toEqual(['=', '1', 'U1']);
  });

  test('turns the sign with the gate', () => {
    expect(gate('U1: and 2,2 r90')).toMatch(/<text [^>]*transform="rotate\(90 /);
  });

  // TeX は反転したゲートの字を鏡文字にする (読めない)。自前では字を反転せず、字の並びの置き場だけを左右に返す。
  test('draws a mirrored gate with the sign readable, its run of glyphs moved to the mirrored place', () => {
    const xs = (svg: string): number[] => [...svg.matchAll(/<text [^>]*\bx="([-\d.]+)"[^>]*>(?:≥|1)</g)].map((m) => Number(m[1]));
    const plain = gate('U1: or 2,2') ?? '';
    const mirrored = gate('U1: or 2,2 mirror') ?? '';
    expect(texts(mirrored)).toEqual(['≥', '1', 'U1']);
    expect(mirrored).not.toMatch(/scale\(-1/);
    const [a, b] = xs(plain);
    const [c, d] = xs(mirrored);
    // 字の順 (≥ が左、1 が右) と間隔は同じ。並び全体 (左端の ≥ から 1 の右端まで) は、ゲートの真ん中を軸に左右に返る。
    expect((d ?? 0) - (c ?? 0)).toBeCloseTo((b ?? 0) - (a ?? 0), 2);
    expect((c ?? 0) - (a ?? 0)).not.toBeCloseTo(0, 0);
  });
});

describe('多端子の部品 (TeX の図から取り出した形とアンカー)', () => {
  const SMA = 'parts:\n  J1: sma 2,2 CH0\n  G1: ground 2,3\nwires:\n  - J1.2 -- 2,3\nstyle:\n  stamp: off';

  test('draws a coaxial connector with its value above and its name on the free side', () => {
    const svg = draw(SMA) ?? '';

    // 型番が先、名札が後 (TeX の図の字の順)。
    expect(texts(svg)).toEqual(['CH0', 'J1']);
    // 型番は scriptsize。
    expect(svg).toMatch(/font-size="7"[^>]*>CH0</);
  });

  test('a wire from a pin starts at the anchor taken from the TeX figure', () => {
    const svg = draw(SMA) ?? '';
    // 外皮のピン (2) は真ん中から 19.917 pt 下。番地 2,2 は (56.906, -56.906) pt、2,3 は 56.906 pt 下。
    expect(svg).toContain('d="M56.906 76.823L56.906 113.811"');
  });

  test('a mirrored connector puts its name on the other side', () => {
    const plain = draw(SMA) ?? '';
    const mirrored = draw(SMA.replace('sma 2,2 CH0', 'sma 2,2 mirror CH0')) ?? '';
    // 名札は添字を tspan で組むので、頭の字 `J` で探す。
    const xOf = (svg: string): number => Number(/x="([-\d.]+)"[^>]*>J</.exec(svg)?.[1]);

    expect(xOf(plain)).toBeGreaterThan(56.906);
    expect(xOf(mirrored)).toBeLessThan(56.906);
  });

  test('draws transistors and FETs, turned or not', () => {
    for (const type of ['npn', 'pnp', 'nmos', 'pmos', 'njfet', 'nmos-e', 'pmos-d']) {
      for (const turn of ['', ' r90', ' mirror', ' r180 mirror']) {
        expect(draw(`parts:\n  Q1: ${type} 4,2${turn} 2SC1815\n  R1: resistor 1,2 3,2\nwires:\n  - 3,2 -- Q1.${type.includes('npn') || type.includes('pnp') ? 'B' : 'G'}`), `${type}${turn}`).not.toBeNull();
      }
    }
  });

  test('a long part number beside the stem stays off the lower lead (besideStem)', () => {
    const svg = draw('parts:\n  Q1: npn 4,2 2SC1815\nstyle:\n  stamp: off') ?? '';
    // 型番は記号の下で、エミッタの縦線の x で終わる (右寄せの箱の右端が線)。
    expect(texts(svg)).toEqual(['2SC1815', 'Q1']);
  });

  test('draws op amps with the ± marks as straight lines, turned or not', () => {
    const svg = draw('parts:\n  U1: opamp 4,2 +up TL071\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['TL071', 'U1']);
    // 三角形 1 本と、± の棒 3 本 (+ は横と縦、− は横)。
    expect(svg.match(/<path fill="none" stroke="#000" stroke-width="0.8" d="M[-\d.]+ [-\d.]+L[-\d.]+ [-\d.]+"/g)).toHaveLength(3);
    for (const turn of ['r90', 'r180 mirror']) expect(draw(`parts:\n  U1: opamp 4,2 ${turn} +down`)).not.toBeNull();
  });

  test('draws logic gates in every standard', () => {
    expect(draw('parts:\n  U1: nand 4,2\n  R1: resistor 1,1 3,1\nwires:\n  - 3,1 -- U1.in 1')).not.toBeNull();
    expect(draw('parts:\n  U1: nand 4,2\nstyle:\n  standard: european')).not.toBeNull();
    expect(draw('parts:\n  U1: nand 4,2\nstyle:\n  standard: jis')).not.toBeNull();
  });
});

describe('ゲートのピンの番号', () => {
  test('writes the IC pin numbers by the pins, the left one ending at the pin', () => {
    const svg = draw('parts:\n  U1B: nand 4,2 74HC00\nstyle:\n  stamp: off') ?? '';
    // 2 つ目の回路 (B) は 4・5 → 6。
    expect(texts(svg)).toEqual(['74HC00', 'U1B', '4', '5', '6']);
    expect(svg).toMatch(/text-anchor="end">4</);
  });
});

describe('トランスと切り替えスイッチ', () => {
  test('draws a transformer, and its mirrored coils as TeX redraws them', () => {
    const plain = draw('parts:\n  T1: transformer 4,4 1:10\nstyle:\n  stamp: off') ?? '';
    const mirrored = draw('parts:\n  T1: transformer 4,4 mirror 1:10\nstyle:\n  stamp: off') ?? '';
    expect(texts(plain)).toEqual(['1:10', 'T1']);
    expect(mirrored).not.toBe('');
    // 反転した形は鏡写しではない (巻線のふくらみが外を向く) ので、反転して描かせた形を別に控えてある。
    expect(MULTIPOLES.american['transformer|mirror']).toBeDefined();
  });

  test('draws a changeover switch and a slide switch with the same symbol', () => {
    const spdt = draw('parts:\n  S1: spdt 4,4 r90\nstyle:\n  stamp: off');
    expect(spdt).not.toBeNull();
    expect(draw('parts:\n  S1: slide-switch 4,4 r90\nstyle:\n  stamp: off')).toBe(spdt);
  });
});

describe('箱の部品 (機器)', () => {
  const DEVICE = (turn: string): string => [
    'parts:', '  M1:', '    type: device', '    at: 6,3', '    label: HC-SR04', '    pins: [VCC, TRIG, ECHO, GND]',
    ...(turn === '' ? [] : [`    turn: ${turn}`]),
    '  R1: resistor 1,2 3,2 1k', 'wires:', '  - 3,2 -- M1.TRIG', 'style:', '  stamp: off',
  ].join('\n');

  test('draws the box with the device name, the part name and the pin names in TeX order', () => {
    const svg = draw(DEVICE('')) ?? '';
    expect(texts(svg)).toEqual(['HC-SR04', 'M1', 'VCC', 'TRIG', 'ECHO', 'GND', 'R1', '1 kΩ']);
  });

  test('right-hand pin names end at the left edge of the TeX mark, and turned names are written upright to the pin', () => {
    const mirrored = draw(DEVICE('mirror')) ?? '';
    expect(mirrored).toMatch(/text-anchor="end">VCC</);
    const turned = draw(DEVICE('r90')) ?? '';
    expect(turned).toMatch(/transform="rotate\(90 [-\d.]+ [-\d.]+\)" dy="0.35em">VCC</);
  });
});

describe('TeX の図から取り出した箱の部品 (ボード・リレー・7 セグ・端子台)', () => {
  const part = (line: string): string => draw(`parts:\n  R1: resistor 1,1 3,1\n  ${line}\nstyle:\n  stamp: off`) ?? '';

  test('a relay keeps the dashed link of its contacts and writes the part number inside', () => {
    const svg = part('K1: relay 5,3 G5V-1');
    expect(texts(svg)).toEqual(['R1', 'G5V-1', 'K1']);
    expect(svg).toContain('stroke-dasharray');
  });

  test('a board writes its name and the pin names with their numbers', () => {
    const names = texts(part('U1: pico2 6,4'));
    expect(names.slice(0, 4)).toEqual(['R1', 'pico2', 'U1', '01 GP0']);
    expect(names.at(-1)).toBe('VBUS 40');
  });

  test('a 7-segment display, a USB socket and a terminal block write their pin names', () => {
    expect(texts(part('D1: seg7 6,3'))).toEqual(['R1', 'D1', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp', 'COM1', 'COM2']);
    expect(texts(part('J1: usb-c 6,3'))).toEqual(['R1', 'J1', 'VBUS', 'GND', 'D+', 'D-', 'CC1', 'CC2']);
    expect(texts(part('J1: terminal3 6,3'))).toEqual(['R1', 'J1', '1', '2', '3']);
  });

  test('a solar cell and a short are drawn, the short with no symbol of its own', () => {
    expect(texts(part('B1: solar 3,1 5,1'))).toEqual(['R1', 'B1']);
    expect(texts(part('W1: short 3,1 5,1'))).toEqual(['R1']);
  });

  test('a short writes its value and its voltage in every standard, the european one straight as in jis', () => {
    expect(texts(part('W1: short 3,1 5,1 abc'))).toEqual(['R1', 'abc']);
    expect(texts(draw('parts:\n  W1: short 1,1 4,1 v=V\nstyle:\n  stamp: off') ?? '')).toEqual(['+', '−', 'V']);
    expect(draw('parts:\n  W1: short 1,1 4,1 v=V\nstyle:\n  standard: jis')).not.toBeNull();
    // european の素の線の矢は、TeX が置く向きで弓なりにしたりまっすぐにしたりするので、jis と同じまっすぐな矢で描く。
    const european = draw('parts:\n  W1: short 1,1 4,1 v=V\nstyle:\n  standard: european\n  stamp: off') ?? '';
    expect(texts(european)).toEqual(['V']);
    expect(european).not.toMatch(/d="M[-\d. ]+C[-\d. ]+"/);
  });

  test('a thermistor with a mark takes the voltage of the plain thermistor', () => {
    for (const standard of ['american', 'european', 'jis']) {
      expect(draw(`parts:\n  TH1: thermistor-ntc 1,1 4,1 v=V\nstyle:\n  standard: ${standard}`)).not.toBeNull();
    }
  });
});

describe('フォトトランジスタ (光の矢は形と一緒に取り出す)', () => {
  test('draws the light arrows and puts the part number on the side away from them', () => {
    const svg = draw('parts:\n  Q1: phototransistor 4,2 PT204-6C\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['PT204-6C', 'Q1']);
  });
});

describe('電圧 (v=。american の ± と値)', () => {
  test('writes + on the first end, − on the second and the label, in TeX order', () => {
    expect(texts(draw('parts:\n  D1: led 3,1 3,3 v=VF\nstyle:\n  stamp: off') ?? '')).toEqual(['D1', '+', '−', 'VF']);
  });

  test('v< swaps the signs', () => {
    expect(texts(draw('parts:\n  C1: capacitor 1,1 3,1 v<=V\nstyle:\n  stamp: off') ?? '')).toEqual(['C1', '−', '+', 'V']);
  });
});

describe('2 行の名札 (NTC・PTC サーミスタ)', () => {
  test('writes the part name and the mark on two left-aligned rows, 12 pt apart', () => {
    const svg = draw('parts:\n  TH1: thermistor-ntc 1,1 3,1 10k\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['TH1', 'NTC', '10 kΩ']);
    const [first = 0, second = 0] = [...svg.matchAll(/<text\b[^>]*\sy="([-\d.]+)"/g)].map(([, y]) => Number(y));
    expect(second - first).toBeCloseTo(12, 2);
  });
});

describe('DIP の IC (circuitikz の式から組む形)', () => {
  const part = (line: string, pitch = ''): string => draw(`parts:\n  ${line}\nstyle:\n  stamp: off${pitch}`) ?? '';

  test('an unnamed DIP writes the pin numbers that circuitikz prints, in its order', () => {
    expect(texts(part('U1: dip8 4,2'))).toEqual(['4', '5', '3', '6', '2', '7', '1', '8', 'U1']);
  });

  test('the numbers on the right column end a space short of the edge, so they read the same way as in TeX', () => {
    const svg = part('U1: dip8 4,2');
    const xOf = (text: string): number => Number(new RegExp(`x="([-\\d.]+)"[^>]*>${text}<`).exec(svg)?.[1]);
    // 左の列は縁から空白 1 つ、右の列は数字 1 字と空白 1 つだけ縁の内側から始まる (cmr5)。箱の幅は 1.2 × 1.2 cm。
    expect(xOf('8') - xOf('1')).toBeCloseTo(1.2 * 1.2 * 28.4528 - 2 * 2.36111 - 3.40278, 2);
  });

  test('a DIP whose part number has pin names hides the numbers and widens the box', () => {
    const named = part('U1: dip8 4,2 NE555');
    expect(texts(named)).not.toContain('4');
    expect(named).toContain('TRIG');
  });

  test('a board and a DIP are drawn on the 1.2 grid too', () => {
    expect(part('U1: pico2 6,4', '\n  pitch: 1.2')).not.toBe('');
    expect(part('U1: dip16 6,4', '\n  pitch: 1.2')).not.toBe('');
    // ほかの刻み (pitch 1.1 の 0.55) のボードと SIP も、既定の刻みの形を縦に伸ばして描く。
    expect(part('U1: pico2 6,4', '\n  pitch: 1.1')).not.toBe('');
    expect(part('J1: sip4 6,4', '\n  pitch: 1.1')).not.toBe('');
  });
});

describe('ピンの名前を刷る箱 (レギュレータ・3 ピンの IC)', () => {
  test('draws the part number above, the name stacked over it, and the pin names inside', () => {
    const svg = draw('parts:\n  U1: regulator 4,2 7805\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['7805', 'U1', 'IN', 'GND', 'OUT']);
  });

  test('draws a 3-pin IC with the pin names it was given', () => {
    const svg = draw('parts:\n  U1:\n    type: ic3\n    at: 4,2\n    label: LM317\n    pins: [ADJ, OUT, IN]\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['LM317', 'U1', 'ADJ', 'OUT', 'IN']);
  });
});


describe('働きで並べた IC (ic)', () => {
  test('draws the part number in the middle, the name on the top-left corner and the pin names on all four sides', () => {
    const svg = draw('parts:\n  U1: ic 4,4 NE555\n  R1: resistor 1,1 1,4 10k\nwires:\n  - 1,4 -- U1.TRIG\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['NE555', 'U1', '1 GND', '2 TRIG', 'OUT 3', '4 RESET', '5 CONT', '6 THRES', '7 DISCH', '8 VCC', 'R1', '10 kΩ']);
    // 上下の辺のピンの名前は縦書き。
    expect(svg).toMatch(/transform="rotate\(90 [-\d.]+ [-\d.]+\)" dy="0.35em">8 VCC</);
  });

  test('leaves an IC whose part number has no pinout to TeX', () => {
    expect(draw('parts:\n  U1: ic 4,4 XYZ123')).toBeNull();
  });
});

describe('電流の矢 (i=)', () => {
  /** 塗った矢じりの、尻と先の x。 */
  const arrows = (svg: string): (readonly [number, number])[] =>
    [...svg.matchAll(/<path fill="#000" stroke="#000" stroke-width="0.8" d="M([-\d.]+) [-\d.]+L[-\d.]+ [-\d.]+L([-\d.]+) /g)]
      .map((match) => [Number(match[1]), Number(match[2])] as const);

  test('draws a filled arrow on the lead before the symbol, and the name after the value', () => {
    const svg = draw('parts:\n  R1: resistor 1,1 3,1 1k i=I\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['R1', '1 kΩ', 'I']);
    // 矢は 1 本で、右 (後の番地) を向く。大きさは記号の長さの 1/8 の 1.7 倍。
    const [[tail = 0, tip = 0] = []] = arrows(svg);
    expect(arrows(svg)).toHaveLength(1);
    expect(tip - tail).toBeCloseTo((1.2 * 28.4528 / 8) * 1.7, 2);
  });

  test('turns the arrow back with i<=', () => {
    const [[tail = 0, tip = 0] = []] = arrows(draw('parts:\n  R1: resistor 1,1 3,1 i<=I') ?? '');
    expect(tip).toBeLessThan(tail);
  });
});

describe('可変の記号と、3 本目のピンのある 2 端子', () => {
  test('draws the tunable arrow turned the way TeX turns it for each direction', () => {
    const shapes = ['1,1 3,1', '3,1 1,1', '1,3 1,1', '1,1 1,3']
      .map((at) => draw(`parts:\n  VR1: resistor-var ${at}\nstyle:\n  stamp: off\n  standard: jis`));
    for (const svg of shapes) expect(svg).not.toBeNull();
  });

  test('wires reach the wiper of a potentiometer', () => {
    const svg = draw('parts:\n  P1: potentiometer 2,2 4,2 10k\nwires:\n  - 3,4 -- P1.w\nstyle:\n  stamp: off') ?? '';
    expect(svg).not.toBe('');
    expect(texts(svg)).toEqual(['P1', '10 kΩ']);
  });
});

describe('1 端子の記号 (端子の向き・vee・アンテナ)', () => {
  test('puts the port arrow on the first wire that touches the port, pointing away for in and toward for out', () => {
    // 矢じりは塗りの曲線 (`C`)。先は端子から 0.45 cm の点で、尻は先から 7.8 pt 戻った所。
    const tipAndBack = (direction: string): readonly [number, number] => {
      const match = /<path fill="#000" stroke="none" d="M([-\d.]+) [-\d.]+C[-\d. ]+ ([-\d.]+) /.exec(
        draw(`parts:\n  P1: port 1,1 ${direction}\nwires:\n  - 1,1 -- 5,1`) ?? '',
      ) ?? [];
      return [Number(match[1]), Number(match[2])];
    };
    const [inTip, inBack] = tipAndBack('in');
    const [outTip, outBack] = tipAndBack('out');
    expect(inTip).toBeCloseTo(outTip, 3);
    expect(inTip - inBack).toBeCloseTo(7.8, 2);
    expect(outBack - outTip).toBeCloseTo(7.8, 2);
  });

  test('draws vee upside down from vcc, with the voltage below', () => {
    const svg = draw('parts:\n  E1: vee 2,2 5V\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['−5V']);
  });

  test('draws an antenna with its name above left', () => {
    const svg = draw('parts:\n  A1: antenna 2,2\nstyle:\n  stamp: off') ?? '';
    expect(texts(svg)).toEqual(['A1']);
  });
});

describe('tipOf (指し棒の矢じり)', () => {
  test('matches the Stealth tip TeX draws on a 0.8 pt line', () => {
    const tip = tipOf(0.8);
    // TeX の図で測った数 (指し先からの距離・軸からの幅)。
    expect(tip.start).toBeCloseTo(0.895, 2);
    expect(tip.back).toBeCloseTo(7.439, 2);
    expect(tip.notch).toBeCloseTo(5.285, 2);
    expect(tip.half).toBeCloseTo(3.288, 2);
    expect(tip.cut).toBeCloseTo(5.485, 2);
  });

  test('stops growing the outline at 1.44 pt, as TeX does', () => {
    expect(tipOf(2.4)).toEqual(tipOf(1.44));
    expect(tipOf(2.4).line).toBe(1.44);
    expect(tipOf(0.4).line).toBe(0.4);
  });
});
