import { describe, expect, test } from 'vitest';
import { renderBreadboard } from '../index.ts';
import { createBoard } from '../model/board.ts';
import { createLayout } from '../model/layout.ts';
import { DEFAULT_THEME } from './theme.ts';
import { DEFAULT_WIRE_COLOR, WIRE_COLORS } from './palette.ts';
import { WIRE_OUTLINE, renderWire, straightenEnds } from './wires.ts';

/**
 * 実体配線図の読みやすさ。教科書の図を 1 枚ずつ見て分けた症状を、
 * **色と座標で**見張る (見た目の好みではなく、読み違えの原因になったもの)。
 */
const fence = (...lines: string[]) => renderBreadboard(lines.join('\n'));

describe('wires stand out from the board and from the leads', () => {
  test('every wire gets the same outline, as on the perfboard', () => {
    // 沈む色だけ縁取ると太さが 2 通りに見え、交差した 2 本の境目も見えなかった。
    expect(DEFAULT_WIRE_COLOR).not.toBe(DEFAULT_THEME.palette.lead);
    for (const name of ['white', 'red', 'black', 'blue', 'green', 'yellow', 'orange']) {
      const paint = renderWire([{ x: 0, y: 0 }, { x: 100, y: 0 }], WIRE_COLORS[name]!, DEFAULT_THEME);
      expect(paint.halo, name).toContain(`stroke="${WIRE_OUTLINE}"`);
    }
  });

  test('the outline is laid under the line and is wider than it', () => {
    const paint = renderWire([{ x: 0, y: 0 }, { x: 100, y: 0 }], WIRE_COLORS.white!, DEFAULT_THEME);
    const width = (svg: string) => Number(/stroke-width="([\d.]+)"/.exec(svg)?.[1]);

    expect(paint.halo).toContain(`stroke="${WIRE_OUTLINE}"`);
    expect(width(paint.halo)).toBeGreaterThan(width(paint.line));
  });

  test('a theme that already rims every wire keeps its own rim', () => {
    const { svg } = fence('style: dark', 'wires:', '  - a5 -- a12 white');
    expect(svg).not.toContain(`stroke="${WIRE_OUTLINE}"`);
  });
});

describe('part captions sit on a clean patch of board', () => {
  const layout = createLayout(createBoard('half'));
  const holeSize = DEFAULT_THEME.metrics.holeSize;

  /** 描かれた穴 (四角) の中心。 */
  const holes = (svg: string) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="\3" rx="1"/g)]
    .filter((match) => Number(match[3]) === holeSize)
    .map((match) => ({ x: Number(match[1]) + holeSize / 2, y: Number(match[2]) + holeSize / 2 }));

  test('no hole peeks out under the caption of a resistor', () => {
    // 「R1 1k」の下に c 行の穴の欠片が `ˌ ˌ` と覗き、ピンの目盛りのように見えていた。
    const { svg } = fence('parts:', '  R1: resistor b5 b10 1k');
    const label = /<text x="([\d.]+)" y="([\d.]+)"[^>]*class="bf-caption"[^>]*>R1 1k</.exec(svg)!;
    const [x, y] = [Number(label[1]), Number(label[2])];

    const drawn = holes(svg);
    // 名札の真下にあった c 行の穴 (6〜9 列) は描かれない。
    for (const col of [7, 8]) {
      expect(drawn).not.toContainEqual({ x: layout.colX(col), y: layout.rowY('c') });
    }
    // 名札から離れた穴は今までどおり描く。
    expect(drawn).toContainEqual({ x: layout.colX(20), y: layout.rowY('c') });
    // 名札の字の範囲に掛かる穴は 1 つも無い。
    const halfWidth = 'R1 1k'.length * 7 / 2;
    const touching = drawn.filter((hole) =>
      Math.abs(hole.x - x) < halfWidth && hole.y + holeSize / 2 > y - 10 && hole.y - holeSize / 2 < y + 3);
    expect(touching).toEqual([]);
  });

  test('a caption is drawn above every part body, even ones written later', () => {
    // 水晶発振の図で `Rd 330` が後に書いた水晶の缶の下に消えていた。
    // 基板の上の図を見る。部品表の絵 (`<g transform=…>`) を数えないよう、表を出さない。
    const { svg } = fence(
      'parts-list: none',
      'parts:',
      '  Rd: resistor h6 h15 330',
      '  X1: crystal/hc49 i5 i15',
    );
    const caption = svg.indexOf('>Rd 330<');
    const lastBody = svg.lastIndexOf('<g transform=');

    expect(caption).toBeGreaterThan(lastBody);
  });
});

describe('the board printing stays out from under an upright part', () => {
  test('a column number is not printed under the body of a part standing across it', () => {
    // レールから c 行へ立てた抵抗の胴は、列番号の印字の上を通る。名札で伏せていた
    // ころは名札の帯が番号も覆っていたが、名札を胴の下端の下へ出すと、胴の下から
    // 番号の欠片 (`10`) が覗いた (教科書のマイクのスペクトルの図の R2)。
    const { svg } = fence('parts:', '  R2: resistor -t10 c10 100k');
    const printed = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"(?![^>]*aria-hidden)[^>]*>10<\/text>/g)]
      .map((match) => Number(match[2]));

    // 下の番号 (j 行の下) だけが残り、上の番号は伏せる。
    expect(printed).toHaveLength(1);
  });

  test('a horizontal part leaves the column numbers alone', () => {
    const { svg } = fence('parts:', '  R1: resistor a8 a12 1k');
    expect([...svg.matchAll(/<text(?![^>]*aria-hidden)[^>]*>10<\/text>/g)]).toHaveLength(2);
  });
});

describe('a column number survives the wire that crosses it', () => {
  /** 番号 `15` を刷った所の、SVG の中の位置。 */
  const printedAt = (svg: string): number[] =>
    [...svg.matchAll(/<text(?![^>]*aria-hidden)[^>]*>15<\/text>/g)].map((match) => match.index);

  test('reprints the number over a wire that runs through the middle of it', () => {
    const { svg } = fence('wires:', '  - +t15 -- a15 red');
    // 上の番号だけ、線より後ろにもう 1 度刷る (下の番号には線が無い)。
    expect(printedAt(svg)).toHaveLength(3);
    expect(printedAt(svg)[2]).toBeGreaterThan(svg.lastIndexOf('<path'));
  });

  test('leaves the number alone when the wire is in another column', () => {
    const { svg } = fence('wires:', '  - +t16 -- a16 red');
    expect(printedAt(svg)).toHaveLength(2);
  });

  test('hides the number that a three-lead body would cut in half', () => {
    const { svg } = fence('parts:', '  Q1: transistor j14(B) j15(C) j16(E) 2SC1815');
    expect(printedAt(svg)).toHaveLength(1);
  });
});

describe('a device name fits in its box', () => {
  /** 箱の幅と、名前の字の大きさ。 */
  const boxOf = (svg: string, label: string): { width: number; font: number } => {
    const at = svg.indexOf(`>${label}</text>`);
    const width = [...svg.slice(0, at).matchAll(/<rect[^>]* width="([\d.]+)"[^>]*rx="6"/g)].at(-1)?.[1];
    const font = [...svg.slice(0, at).matchAll(/font-size="([\d.]+)"/g)].at(-1)?.[1];
    return { width: Number(width), font: Number(font) };
  };

  test('widens the box for a full-width name', () => {
    const { svg } = fence('parts:', '  EAR:', '    type: device', '    at: bottom', '    label: クリスタルイヤホン', '    pins: [A, B]');
    const { width, font } = boxOf(svg, 'クリスタルイヤホン');
    expect(9 * font).toBeLessThan(width);
  });

  test('shrinks the name when the boxes are squeezed into the band', () => {
    const name = '長い名前の計器を何台も並べたときの箱';
    const { svg } = fence('parts:', ...[1, 2, 3, 4].flatMap((n) => [`  D${n}:`, '    type: device', '    at: top', `    label: ${name}${n}`, '    pins: [A]']));
    const { width, font } = boxOf(svg, `${name}1`);
    expect([...name].length * font).toBeLessThan(width);
  });
});

describe('parts are drawn where they were written unless they cannot be', () => {
  test('a part slid off a wire end stays silent (the documented way of writing)', () => {
    const { notices } = fence('parts:', '  R1: resistor c3 c8 470', 'wires:', '  - c8 -- c12 orange');
    expect(notices).toEqual([]);
  });

  test('reports where a slid part was written and where it is drawn', () => {
    const { relocated } = fence('parts:', '  R1: resistor c3 c8 470', '  R2: resistor c12 c16 470', 'wires:', '  - c8 -- d20 orange');
    expect(relocated.map(({ id, from }) => ({ id, from }))).toEqual([{ id: 'R1', from: ['c3', 'c8'] }]);
    expect(relocated[0]?.to).not.toEqual(['c3', 'c8']);
  });

  test('a long wire to a rail no longer pushes parts out of the rows it used to cover', () => {
    // 電圧フォロワの図の形: `+t8 -- i8` が 8 列の上を縦に走っていたころは、
    // g8 に書いた R1 が通り道を避けて i 行まで寄っていた。
    const { svg } = fence('parts:', '  R1: resistor g8 g12 100k', 'wires:', '  - +t8 -- i8 red');
    const layout = createLayout(createBoard('half'));
    expect(svg).toContain(`x1="${layout.colX(8)}" y1="${layout.rowY('g')}" x2="${layout.colX(12)}"`);
  });

  test('two resistors written over each other on one row are pulled apart', () => {
    // 電圧フォロワの図の形: `R1 g8 g12` と `RL g10 g6` の胴が g 行で重なる。
    const { svg, notices } = fence(
      'parts:',
      '  R1: resistor g8 g12 100k',
      '  RL: resistor g10 g6 1k',
    );
    const layout = createLayout(createBoard('half'));

    // 先に書いた R1 は書いたまま、RL が寄る。
    expect(svg).toContain(`x1="${layout.colX(8)}" y1="${layout.rowY('g')}" x2="${layout.colX(12)}"`);
    expect(svg).not.toContain(`x1="${layout.colX(10)}" y1="${layout.rowY('g')}"`);
    expect(notices.map((notice) => notice.message)).toEqual([expect.stringContaining('部品 R1 の胴と重なるので')]);
  });

  test('a part written where it can be built is not moved and not reported', () => {
    const { notices } = fence('parts:', '  R1: resistor c3 c8 470', 'wires:', '  - b8 -- b12 orange');
    expect(notices).toEqual([]);
  });
});

describe('the ends of a part lead show where it goes into the hole', () => {
  test('a two-lead part puts the same metal dot as a wire end on both hole centres', () => {
    const { svg } = fence('parts:', '  R1: resistor a5 a10 22k');
    const { lead, chipPin } = DEFAULT_THEME.palette;
    const line = new RegExp(`<line x1="([\\d.]+)" y1="([\\d.]+)" x2="([\\d.]+)" y2="([\\d.]+)" stroke="${lead}"`).exec(svg);
    expect(line).not.toBeNull();
    const [, x1, y1, x2, y2] = line!;

    expect(svg).toContain(`<circle cx="${x1}" cy="${y1}"`);
    expect(svg).toContain(`<circle cx="${x2}" cy="${y2}"`);
    expect(svg).toMatch(new RegExp(`<circle cx="${x1}" cy="${y1}" r="[\\d.]+" fill="${chipPin}"`));
  });
});

describe('the legs of a three-lead part end in the same metal dot', () => {
  test('each leg hole gets the dot instead of a square', () => {
    const { svg } = fence('parts-list: none', 'parts:', '  Q1: transistor e10(B) e12(C) e14(E) 2SC1815');
    const { chipPin, lead } = DEFAULT_THEME.palette;
    const dots = [...svg.matchAll(new RegExp(`<circle cx="[\\d.]+" cy="[\\d.]+" r="[\\d.]+" fill="${chipPin}"`, 'g'))];

    expect(dots).toHaveLength(3);
    expect(svg).not.toContain(`width="6" height="6" fill="${lead}"`);
  });
});

describe('機器のピンと穴のごく小さい食い違い', () => {
  const jog = [{ x: 42.11, y: 84 }, { x: 42.11, y: 103 }, { x: 42, y: 103 }, { x: 42, y: 146 }];

  test('1 px に満たない折れは 1 本の直線にする (折れ目が白い欠けに見えた)', () => {
    expect(straightenEnds(jog)).toEqual([{ x: 42, y: 84 }, { x: 42, y: 146 }]);
    expect(straightenEnds([...jog].reverse())).toEqual([{ x: 42.11, y: 146 }, { x: 42.11, y: 84 }]);
  });

  test('見て分かる折れは変えない', () => {
    const bend = [{ x: 98, y: 84 }, { x: 98, y: 95 }, { x: 72, y: 95 }, { x: 72, y: 146 }];
    expect(straightenEnds(bend)).toEqual(bend);
  });
});
