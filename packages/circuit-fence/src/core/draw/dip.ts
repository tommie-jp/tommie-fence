import { headerStepOf, evenShiftOf } from '../pinGrid.ts';
import { turnSide } from '../parts.ts';
import type { PartType, PinSide, Turn } from '../parts.ts';
import { BIPOLE_LENGTH, DEFAULT_WIRE_WIDTH } from './layout.ts';
import { INK } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import { PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import type { CapturedMultipole } from './multipoles.generated.ts';
import type { PathCommand, SymbolPath } from './symbols.generated.ts';

/**
 * DIP の IC (`dip8` など。circuitikz の `dipchip`) の形を、circuitikz の式から組む (52 の docs/185)。
 *
 * ボード (`pico2`) と違い、DIP は型番の名前の長さで箱の幅が 0.1 刻みに変わる (parts.ts の `dipWidth`)。
 * 幅ごとに TeX の図を控えると表が太るので、形 (長方形・上の半円・外へ出るピン) を式で組む。
 * 式は circuitikz 1.0 の `pgfcircmultipoles.tex` の `dipchip` と同じ:
 *
 * - 箱の半幅は `0.5 × width × 1.2 cm`、半分の高さは `ピンの数 × 刻み / 4`。箱の線は図の線の 2 倍
 * - 上の印は半幅の 0.2 倍を半径にした、箱の上の縁から下へふくらむ半円
 * - ピンは縁から `0.2 × 1.2 cm` だけ外へ。1 本めは左の列の上、番号は左の列を下へ、右の列を上へ
 *
 * 座標は置いた番地を原点にした pt で **y は下向き** (取り出した表と同じ)。回していない形。
 */

/** circuitikz の既定の箱の幅 (`multipoles/dipchip/width`)。 */
const DEFAULT_DIP_WIDTH = 1.2;
/** ピンが縁から出る長さ (`multipoles/external pins width`)。 */
const EXTERNAL_PIN = 0.2;
/** 箱の線の太さ (`multipoles/thickness`。図の線との比)。 */
const BOX_THICKNESS = 2;
/** 上の印の半円の半径 (半幅との比)。 */
const TOP_MARK = 0.2;
/** 種類の名前から DIP のピンの数。 */
const DIP_TYPE = /^dip(\d+)$/;
const WIDTH_OPTION = /^\/tikz\/circuitikz\/multipoles\/dipchip\/width=([\d.]+)$/;

/** 式で組む DIP か。 */
export const isDip = (type: string): boolean => DIP_TYPE.test(type);

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** DIP の形とアンカーと外枠。 */
export function dipShape(type: PartType, partType: string, pitch: number): CapturedMultipole | null {
  const count = Number(DIP_TYPE.exec(partType)?.[1] ?? 0);
  return count === 0 ? null : dipchipShape(type, count, pitch);
}

/**
 * ピンの数から組む `dipchip` の形。取り出した表に無いボード (`arduino-nano` など) もこれで描く —
 * 表の `pico` や `tang-nano-9k` と同じ形になる (dip.test.ts が突き合わせる)。
 */
export function dipchipShape(type: PartType, count: number, pitch: number): CapturedMultipole {
  const rlen = BIPOLE_LENGTH * PT_PER_CM;
  const width = Number((type.options ?? []).map((option) => WIDTH_OPTION.exec(option)?.[1]).find((found) => found !== undefined) ?? DEFAULT_DIP_WIDTH);
  const step = headerStepOf(pitch) * PT_PER_CM;
  const half = (width * rlen) / 2;
  const up = (count * step) / 4;
  // 片側の本数が偶数なら、箱を半刻み下へずらす。
  const cy = -evenShiftOf(count / 2) * step;
  const other = EXTERNAL_PIN * rlen;
  const top = cy - up;
  const pinY = (row: number): number => top + (row - 0.5) * step;

  const anchors: Record<string, readonly [number, number]> = {
    center: [0, round(cy)], north: [0, round(top)], south: [0, round(cy + up)],
    east: [round(half), round(cy)], west: [round(-half), round(cy)],
  };
  const pins: PathCommand[] = [];
  // circuitikz と同じ順 (下の段から上へ、左の列・右の列)。
  for (let row = count / 2; row >= 1; row -= 1) {
    const y = round(pinY(row));
    const right = count + 1 - row;
    pins.push(['M', round(-half), y], ['L', round(-half - other), y], ['M', round(half), y], ['L', round(half + other), y]);
    anchors[`pin ${row}`] = [round(-half - other), y];
    anchors[`bpin ${row}`] = [round(-half), y];
    anchors[`pin ${right}`] = [round(half + other), y];
    anchors[`bpin ${right}`] = [round(half), y];
  }
  const mark = TOP_MARK * half;
  const paths: SymbolPath[] = [
    { width: BOX_THICKNESS, fill: 'none', d: [['M', round(-half), round(cy + up)], ['L', round(half), round(cy + up)], ['L', round(half), round(top)], ['L', round(-half), round(top)], ['Z']] },
    { width: BOX_THICKNESS, fill: 'none', d: [['M', round(-mark), round(top)], ['A', round(mark), round(mark), 0, 1, 0, round(mark), round(top)]] },
    { width: 1, fill: 'none', d: pins },
  ];
  // 外枠はピンの先と箱の線の太さの半分まで (取り出した形と同じ数え方)。図の線は既定の太さでしか自前で描かない。
  const wire = DEFAULT_WIRE_WIDTH;
  return {
    paths,
    anchors,
    box: {
      left: round(-half - other - wire / 2), right: round(half + other + wire / 2),
      top: round(top - wire), bottom: round(cy + up + wire),
    },
  };
}

/**
 * circuitikz が刷るピンの番号 (型番の分からない DIP。名前を刷る DIP は `hide numbers` で消してある)。
 * 字は `\tiny` (cmr5) で、前後に空白を 1 つずつ置いた箱 (高さ 1 em・深さ 0.4 em の支柱) を縁の内側に寄せる。
 * 番号は回した図でも立てて読む (`straight numbers`)。箱が縁のどちら側かで寄せ方が変わる。
 */
const NUMBER_PT = 5;
/** cmr5 の 1 em (quad)・語間の空白・数字 1 字の幅 (pt)。 */
const QUAD = 6.80556;
const SPACE = 2.36111;
const DIGIT = 3.40278;

export const showsDipNumbers = (type: PartType): boolean => !(type.options ?? []).includes('hide numbers');

export function putDipNumbers(canvas: Canvas, count: number, turn: Turn, anchorPoint: (name: string) => Vec): void {
  const put = (pin: number, column: PinSide): void => {
    const edge = anchorPoint(`bpin ${pin}`);
    const text = String(pin);
    const width = text.length * DIGIT;
    // 縁の向き (図の上で)。回す前の列を、部品の向きのぶん回す。y は上向き。
    const side = turnSide(column, turn);
    const [x, baseline] = side === 'left' || side === 'right'
      ? [side === 'left' ? edge.x + SPACE : edge.x - SPACE - width, edge.y - 0.3 * QUAD]
      : [edge.x - width / 2, side === 'top' ? edge.y - QUAD : edge.y + 0.4 * QUAD];
    canvas.text(text, x, baseline, { size: NUMBER_PT, color: INK });
  };
  for (let row = count / 2; row >= 1; row -= 1) {
    put(row, 'left');
    put(count + 1 - row, 'right');
  }
}
