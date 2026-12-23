import { bundledKicadRefs } from 'kicad-symbols';
import { describe, expect, test } from 'vitest';
import { compileCircuit } from './index.ts';
import { kicadPinPoint } from './draw/kicad.ts';
import { turnPart } from './edit/turn.ts';
import { kicadChipOf, kicadPinLine, kicadUnitOf } from './kicadPart.ts';
import { NO_TURN, lookupPin, pinPlaces } from './parts.ts';
import type { Turn } from './parts.ts';
import type { MultiTerminalPart } from './types.ts';
import { svgTextRows } from './testing/svgText.ts';

/**
 * KiCad の記号で描く部品 (`kicad`。52 の docs/197)。値が記号の参照 (`ライブラリ/記号`) で、
 * 描けるのは内蔵の記号 (`kicad-symbols`) だけ。ユニットは ID の末尾の大文字で選ぶ。
 */

const circuit = (...rows: string[]): string => [...rows, ''].join('\n');
const messages = (list: readonly { readonly message: string }[]): string[] => list.map((one) => one.message);

describe('読み手', () => {
  test('内蔵の記号を、番号でも部品カードの名前でも指せる', () => {
    const result = compileCircuit(circuit(
      'parts:', '  U1: kicad 5,4 Timer/NE555P', '  R1: resistor 6.5,4 8.5,4 330', '  R2: resistor 2,3.75 2,5 1k',
      'wires:', '  - U1.OUT -- 6.5,4', '  - U1.7 -- 2,3.75',
    ));

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.1'))?.refs).toContain('U1.OUT');
    expect(result.netlist.find((net) => net.refs.includes('R2.1'))?.refs).toContain('U1.DISCH');
  });

  test('まっすぐ届く線に「斜め」と言わず、どの記号と名前で描いたかを言う', () => {
    const result = compileCircuit(circuit('parts:', '  U1: kicad 5,4 Timer/NE555P', 'wires:', '  - U1.OUT -- 6.5,4', '  - U1.GND -- 5,6'));
    const said = messages(result.notices);

    expect(said.filter((message) => message.includes('斜め'))).toEqual([]);
    expect(said).toContain('U1 は KiCad の記号 Timer/NE555P で描きました (ピンの名前は部品カード NE555 から)');
  });

  test('行の合わない番地へ -- で引くと、斜めに入ると言う', () => {
    const result = compileCircuit(circuit('parts:', '  U1: kicad 5,4 Timer/NE555P', 'wires:', '  - U1.OUT -- 7,5'));

    expect(messages(result.notices).some((message) => message.startsWith('U1.OUT へ -- で引くと斜めに入ります'))).toBe(true);
  });

  test('対応するカードの無い記号は KiCad の名前で呼び、そう言う', () => {
    const result = compileCircuit(circuit('parts:', '  D1: kicad 3,3 Device/LED', '  R1: resistor 4,3 6,3 330', 'wires:', '  - D1.A -- 4,3'));

    expect(result.errors).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.1'))?.refs).toContain('D1.A');
    expect(messages(result.notices)).toContain('D1 は KiCad の記号 Device/LED で描きました (ピンの名前は KiCad のまま (データシートで未確認))');
  });

  test.each([
    ['  U1: kicad 5,4', 'kicad には KiCad の記号を「ライブラリ/記号」で書きます (例: Timer/NE555P。内蔵は'],
    ['  U1: kicad 5,4 Timer/NE556', 'kicad の記号 Timer/NE556 は内蔵にも手元の写しにもありません ('],
    ['  U1: kicad 5,4 NE555P', 'kicad の記号 NE555P は内蔵にも手元の写しにもありません (近い物: Timer/NE555P)'],
    ['  U1: kicad 5,4 74xx/74HC00', '74xx/74HC00 は 5 つのユニットに分かれた記号です。ID の末尾の大文字でユニットを選びます (U1A・U1B'],
    ['  U1F: kicad 5,4 74xx/74HC00', '74xx/74HC00 のユニットは 5 つです (U1F の F は 6 つ目)'],
  ])('%s は直し方を添えて断る', (row, said) => {
    const result = compileCircuit(circuit('parts:', row));

    expect(messages(result.errors).some((message) => message.includes(said)), messages(result.errors).join('\n')).toBe(true);
  });

  test('ユニットは ID の末尾の大文字で選ぶ (電源は最後のユニット)', () => {
    expect(kicadUnitOf('U2A', 'Amplifier_Operational/LM358')?.pins.map((placed) => placed.id)).toEqual(['OUT1', 'IN1-', 'IN1+']);
    expect(kicadUnitOf('U2C', 'Amplifier_Operational/LM358')?.pins.map((placed) => placed.id)).toEqual(['V-', 'V+']);
  });

  test('KiCad が名前を刷らないピンには刷らないが、呼び名はカードの名前', () => {
    const output = kicadUnitOf('U2A', 'Amplifier_Operational/LM358')?.pins.find((placed) => placed.pin.number === '1');

    expect(output).toMatchObject({ label: '', id: 'OUT1' });
  });

  test('ピンの乗る行と列を KiCad の座標から数える (2.54 mm が番地の 0.25)', () => {
    expect(kicadPinLine('U1', 'Timer/NE555P', 'pin 3', { row: 4, col: 5 }, 2)).toEqual({ axis: 'h', value: 4 });
    expect(kicadPinLine('U1', 'Timer/NE555P', 'pin 7', { row: 4, col: 5 }, 2)).toEqual({ axis: 'h', value: 3.75 });
    expect(kicadPinLine('U1', 'Timer/NE555P', 'pin 8', { row: 4, col: 5 }, 2)).toEqual({ axis: 'v', value: 5.25 });
  });
});

type Box = { readonly text: string; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };

/** 図の字の箱 (SVG の座標)。幅は 1 字 0.6 em、高さは大文字の高さで見積もる。版の字 (灰色) は除く。 */
function textBoxes(svg: string): Box[] {
  return [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].filter(([, look = '']) => !look.includes('fill="gray"')).map(([whole, look = '']) => {
    const read = (name: string): number => Number(new RegExp(` ${name}="([-\\d.]+)"`).exec(look)?.[1]);
    const [x, y, size] = [read('x'), read('y'), read('font-size')];
    const text = svgTextRows(whole)[0] ?? '';
    const [width, height] = [[...text].length * size * 0.6, size * 0.7];
    const before = look.includes('text-anchor="middle"') ? width / 2 : look.includes('text-anchor="end"') ? width : 0;
    if (!look.includes('rotate(270')) return { text, left: x - before, right: x - before + width, top: y - height, bottom: y };
    const right = look.includes('dy=') ? x + height / 2 : x;
    return { text, left: right - height, right, top: y + before - width, bottom: y + before };
  });
}

/** 重なっている字の組 (`GAIN × BYPASS`)。 */
function overlaps(svg: string): string[] {
  const boxes = textBoxes(svg);
  return boxes.flatMap((a, index) => boxes.slice(index + 1)
    .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0)
    .map((b) => `${a.text} × ${b.text}`));
}

describe('図', () => {
  test('形・ピンの名前・番号・名札・記号の名前を描く', () => {
    const result = compileCircuit(circuit('parts:', '  U1: kicad 5,4 Timer/NE555P'));
    const rows = svgTextRows(result.svg ?? '');

    expect(result.errors).toEqual([]);
    expect(rows).toEqual(expect.arrayContaining(['DISCH', 'THRES', 'TRIG', 'OUT', 'RESET', 'VCC', 'GND', 'CONT', '1', '8', 'NE555P']));
    expect(result.svg).toMatch(/<path fill="none"[^>]* d="M[^"]*Z"/);
  });

  test('KiCad の名前は上線を SVG で組み、字はエスケープして出す', () => {
    const result = compileCircuit(circuit('parts:', '  D1: kicad 3,3 Diode/1N4148', '  U1: kicad 7,3 Device/LED'));

    expect(result.errors).toEqual([]);
    expect(result.svg).not.toContain('~{');
  });

  test.each([
    ['Amplifier_Operational/LM741', ['OFFSET1', 'OFFSET2'], ['1', '5'], 'OFFSET1'],
    ['Amplifier_Operational/TL071', ['NC', 'NULL'], ['1', '5'], '1'],
    ['Amplifier_Audio/LM386', ['GAIN1', 'GAIN8', 'BYPASS'], ['1', '7', '8'], 'BYPASS'],
  ])('KiCad が字を縮めた名前は刷らず番号だけにするが、名前では指せる (%s)', (ref, hidden, numbers, name) => {
    const result = compileCircuit(circuit('parts:', `  U1: kicad 5,5 ${ref}`, '  R1: resistor 8,5 10,5 1k', 'wires:', `  - U1.${name} |- 8,5`));
    const rows = svgTextRows(result.svg ?? '');

    expect(result.errors).toEqual([]);
    expect(rows).toEqual(expect.arrayContaining(numbers));
    expect(rows.filter((row) => hidden.includes(row))).toEqual([]);
    expect(result.netlist.find((net) => net.refs.includes('R1.1'))?.refs).toContain(`U1.${name}`);
  });

  test('オペアンプの入力は符号で刷り、部品カードの名前で指せる', () => {
    const result = compileCircuit(circuit('parts:', '  U1A: kicad 5,5 Amplifier_Operational/LM358', '  R1: resistor 1,4.75 3,4.75 1k', 'wires:', '  - U1A.IN1+ -- 3,4.75'));
    const rows = svgTextRows(result.svg ?? '');

    expect(result.errors).toEqual([]);
    expect(rows).toEqual(expect.arrayContaining(['+', '−']));
    expect(rows.some((row) => row.startsWith('IN'))).toBe(false);
  });

  test('記号の中の縦書きの字を縦に描く (MCP3008 の MUX・CNTRL)', () => {
    const svg = compileCircuit(circuit('parts:', '  U1: kicad 5,5 Analog_ADC/MCP3008')).svg ?? '';

    expect(svg).toMatch(/<text[^>]*rotate\(270[^>]*>MUX</);
    expect(svg).toMatch(/<text[^>]*rotate\(270[^>]*>CNTRL</);
    expect(svg).not.toMatch(/<text[^>]*rotate\([^>]*>ADC</);
  });

  test('汎用の記号 (Device/…) には記号の名前を刷らない', () => {
    const result = compileCircuit(circuit('parts:', '  R1: kicad 3,3 Device/R'));

    expect(svgTextRows(result.svg ?? '')).not.toContain('R');
  });

  test.each(bundledKicadRefs())('内蔵の %s は全ユニットが描け、字が重ならない', (ref) => {
    const count = kicadUnitOf('U1A', ref)?.symbol.units ?? 0;
    expect(count).toBeGreaterThan(0);
    for (let unit = 0; unit < count; unit += 1) {
      const id = `U1${String.fromCharCode(65 + unit)}`;
      const result = compileCircuit(circuit('parts:', `  ${id}: kicad 5,5 ${ref}`));
      expect(messages(result.errors), `${ref} ${id}`).toEqual([]);
      expect(result.svg, `${ref} ${id}`).not.toBeNull();
      expect(overlaps(result.svg ?? ''), `${ref} ${id} の字の重なり`).toEqual([]);
      const type = kicadChipOf(id, ref);
      for (const placed of kicadUnitOf(id, ref)?.pins ?? []) expect(type === null ? null : lookupPin(type, placed.pin.number)).toBe(placed.anchor);
    }
  });
});

const TURNS: readonly (readonly [string, Turn])[] = ([0, 90, 180, 270] as const).flatMap((rotate) => [false, true].map((mirror) =>
  [[rotate === 0 ? '' : `r${rotate}`, mirror ? 'mirror' : ''].filter((word) => word !== '').join(' '), { rotate, mirror }] as const));

describe('向き (r90・r180・r270・mirror)', () => {
  test('回転は時計回り、反転は左右で、反転してから回す', () => {
    const at = { row: 4, col: 5 };
    const line = (turn: Turn, pin: string) => kicadPinLine('U1', 'Timer/NE555P', pin, at, 2, turn);

    // OUT (3 番) は右の辺の真ん中、VCC (8 番) は上の辺の右寄り。
    expect(line({ rotate: 90, mirror: false }, 'pin 3')).toEqual({ axis: 'v', value: 5 });
    expect(line({ rotate: 90, mirror: false }, 'pin 8')).toEqual({ axis: 'h', value: 4.25 });
    expect(line({ rotate: 180, mirror: false }, 'pin 8')).toEqual({ axis: 'v', value: 4.75 });
    expect(line({ rotate: 0, mirror: true }, 'pin 8')).toEqual({ axis: 'v', value: 4.75 });
    expect(line({ rotate: 90, mirror: true }, 'pin 8')).toEqual({ axis: 'h', value: 3.75 });
  });

  test('ピンの出る辺が、マップと図で同じ', () => {
    for (const [, turn] of TURNS) {
      const sides = new Map(pinPlaces(kicadChipOf('U1', 'Timer/NE555P')!, turn).map(({ anchor, side }) => [anchor, side]));
      for (const { anchor, pin } of kicadUnitOf('U1', 'Timer/NE555P', turn)!.pins) {
        expect(sides.get(anchor)).toBe(({ 0: 'left', 90: 'bottom', 180: 'right', 270: 'top' } as Record<number, string>)[pin.angle]);
      }
    }
  });

  test('結ぶ端が、向きのぶん回った所に来る', () => {
    const part = (turn: Turn): MultiTerminalPart => ({ kind: 'multi-terminal', id: 'U1', type: 'kicad', at: { row: 0, col: 0 }, value: 'Timer/NE555P', orientation: null, turn, line: 1 }) as MultiTerminalPart;
    const [plain, turned] = [NO_TURN, { rotate: 90, mirror: false } as const].map((turn) => kicadPinPoint(part(turn), 'pin 7', 2)!);

    expect(turned!.x).toBeCloseTo(plain!.y);
    expect(turned!.y).toBeCloseTo(-plain!.x);
  });

  test('抵抗を寝かせて、まっすぐつなげる', () => {
    const result = compileCircuit(circuit('parts:', '  R1: kicad 4,3 r90 Device/R', 'wires:', '  - R1.1 -- 6,3', '  - R1.2 -- 2,3'));

    expect(messages(result.errors)).toEqual([]);
    expect(messages(result.notices).filter((message) => message.includes('斜め'))).toEqual([]);
  });

  test('回した記号の字は、横か下から上へ読む向きだけ', () => {
    for (const [words] of TURNS) {
      const svg = compileCircuit(circuit('parts:', `  U1: kicad 5,5 ${words} Analog_ADC/MCP3008`)).svg ?? '';
      const angles = new Set([...svg.matchAll(/<text[^>]*rotate\((-?[\d.]+)/g)].map(([, angle]) => angle));
      expect([...angles].filter((angle) => angle !== '270'), words).toEqual([]);
      expect(svg).toContain('>MUX<');
    }
  });

  test('縦に並んだオペアンプの符号は立てたまま (− が縦棒に見えない)', () => {
    const svg = compileCircuit(circuit('parts:', '  U1A: kicad 5,5 r90 Amplifier_Operational/LM358')).svg ?? '';

    expect(svg).toMatch(/<text[^>]*>−</);
    expect(svg).not.toMatch(/<text[^>]*rotate\([^>]*>[+−]</);
  });

  test('エディターで回すと向きの語を書く', () => {
    const turned = turnPart(circuit('parts:', '  U1: kicad 5,4 Timer/NE555P'), 'U1', 1);

    expect(turned).toMatchObject({ ok: true, value: { edits: [{ line: 2, column: 15, length: 0, text: ' r90' }] } });
  });

  test.each(bundledKicadRefs())('内蔵の %s は、どの向きでも描けて字が重ならない', (ref) => {
    const count = kicadUnitOf('U1A', ref)?.symbol.units ?? 0;
    for (let unit = 0; unit < count; unit += 1) {
      const id = `U1${String.fromCharCode(65 + unit)}`;
      for (const [words] of TURNS.slice(1)) {
        const result = compileCircuit(circuit('parts:', `  ${id}: kicad 5,5 ${words} ${ref}`));
        expect(messages(result.errors), `${ref} ${id} ${words}`).toEqual([]);
        expect(overlaps(result.svg ?? ''), `${ref} ${id} ${words} の字の重なり`).toEqual([]);
      }
    }
  });
});
