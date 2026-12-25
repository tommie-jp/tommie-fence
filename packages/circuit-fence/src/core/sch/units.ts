import type { KicadGraphic } from 'fence-kit';
import { turnPoint } from '../kicadTurn.ts';
import type { Turn } from '../parts.ts';
import type { Mm } from './sheet.ts';

/** KiCad の図面とフェンスの、長さと向きの対応 (52 の docs/215)。 */

/** 番地 1 つの長さ (mm)。KiCad の標準の刻み 1.27 mm が 0.25 番地になる。 */
const CELL_MM = 5.08;
/** その番地の長さで、KiCad の 1.27 mm の字がフェンスの字の大きさとつり合う番地の間隔 (`style: pitch`)。 */
const PITCH = 0.79;

export type Grid = { readonly cellMm: number; readonly pitch: number };

/** 図面の広がり (mm) に合う番地の刻み。端まで番地が足りない図面は、絵の大きさを変えずに 1 マスを 2 倍・4 倍にする。 */
export function gridOf(widest: number, cells: number): Grid {
  const scale = [1, 2].find((one) => widest / (CELL_MM * one) <= cells) ?? 4;
  return { cellMm: CELL_MM * scale, pitch: PITCH * scale };
}

type Mirror = 'x' | 'y' | null;
export type KicadTurn = { readonly angle: 0 | 90 | 180 | 270; readonly mirror: Mirror };

const ANGLES = [0, 90, 180, 270] as const;
const TURNS: readonly Turn[] = ANGLES.flatMap((rotate) => [false, true].map((mirror) => ({ rotate, mirror })));
const KICAD_TURNS: readonly KicadTurn[] = [null, 'x', 'y'].flatMap((mirror) => ANGLES.map((angle) => ({ angle, mirror: mirror as Mirror })));

/** 直角でない角度は、いちばん近い直角に寄せる (KiCad の記号は直角にしか回らない)。 */
const rightAngle = (angle: number): 0 | 90 | 180 | 270 => ANGLES[((Math.round(angle / 90) % 4) + 4) % 4] ?? 0;

/** 記号の中の点 (y は上向き) が、図面で記号の置き場からどれだけ離れるか (y は下向き)。 */
export function sheetOffset([x, y]: Mm, angle: number, mirror: Mirror): Mm {
  const turned: Mm = { 0: [x, y] as const, 90: [0 - y, x] as const, 180: [0 - x, 0 - y] as const, 270: [y, 0 - x] as const }[rightAngle(angle)];
  const [a, b] = mirror === 'x' ? [turned[0], 0 - turned[1]] : mirror === 'y' ? [0 - turned[0], turned[1]] : turned;
  return [a, 0 - b];
}

/** 2 つの向きが同じ置き方か。直角にしか回らないので、軸の 2 点が合えば全部合う。 */
const isSame = (turn: Turn, { angle, mirror }: KicadTurn): boolean => ([[1, 0], [0, 1]] as const).every((point) => {
  const [a, b] = turnPoint(point, turn);
  const [c, d] = sheetOffset(point, angle, mirror);
  return a === c && 0 - b === d;
});

/** KiCad の向き → フェンスの向き。8 通りのどれかに必ず当たる。 */
export function turnOf(angle: number, mirror: Mirror): Turn {
  const written = { angle: rightAngle(angle), mirror };
  const found = TURNS.find((turn) => isSame(turn, written));
  if (found === undefined) throw new Error(`KiCad の向き ${angle} ${mirror} に当たる向きがありません`);
  return found;
}

/** フェンスの向き → KiCad の向き。反転の無い書き方を先に選ぶ。 */
export function kicadTurnOf(turn: Turn): KicadTurn {
  const found = KICAD_TURNS.find((written) => isSame(turn, written));
  if (found === undefined) throw new Error(`向き ${turn.rotate} に当たる KiCad の向きがありません`);
  return found;
}

/** 部品の行に書く向きの語 (`r90 mirror`)。回していなければ空。 */
export const turnWords = ({ rotate, mirror }: Turn): string => [rotate === 0 ? '' : `r${rotate}`, mirror ? 'mirror' : ''].filter(Boolean).join(' ');

/** 記号の絵を囲む点 (記号の中の座標)。字は数えない。 */
export function graphicSpots(graphic: KicadGraphic): readonly Mm[] {
  switch (graphic.kind) {
    case 'text': return [];
    case 'circle': return [[graphic.centre[0] - graphic.radius, graphic.centre[1] - graphic.radius], [graphic.centre[0] + graphic.radius, graphic.centre[1] + graphic.radius]];
    case 'rectangle': return [graphic.from, graphic.to];
    case 'arc': return [graphic.start, graphic.mid, graphic.end];
    default: return graphic.points;
  }
}
