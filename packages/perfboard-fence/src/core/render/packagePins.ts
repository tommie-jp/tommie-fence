import { element, num, packageExtent, packageHalfWidth } from 'fence-kit';
import type { BodyPart } from 'fence-kit';
import type { Layout } from '../model/layout.ts';
import type { PlacedPart, Point } from '../types.ts';
import { WHITE_OUTLINE } from './finish.ts';
import type { Theme } from './theme.ts';
import { OUTLINE_MARGIN, WIRE_WIDTH } from './wires.ts';

/** ピンの穴に打つ点の半径。 */
const PIN_DOT_RADIUS = 2;

/** これより遠いピンは胴の下に隠れないので、線で胴へつなぐ (穴の間隔の倍数)。 */
const FAR_PIN_PITCHES = 1.5;

/** ピンの行から胴の中まで上げる量 (穴の間隔の倍数)。 */
const ROOT_LIFT_PITCHES = 0.5;

/** 箱で描く部品のピンの点。胴の上に描く。 */
export function packagePinDots(part: PlacedPart, layout: Layout, theme: Theme): string {
  return part.pins
    .map((pin) => {
      const point = layout.point(pin.address);
      return element('circle', { cx: num(point.x), cy: num(point.y), r: num(PIN_DOT_RADIUS), fill: theme.palette.lead });
    })
    .join('');
}

/**
 * 胴から離れたピンと胴をつなぐ線 (`b1 b5 b9` のように広げて挿したとき)。胴の下に描く。
 * 点だけでは外のピンが宙に浮き、どの穴が胴のピンか読めなかった (breadboard と同じ直し)。
 * 太さと白い縁は 2 ピンの部品の線と同じ。隣の穴のピンは胴に隠れるので引かない。
 *
 * **TO-220 は胴がピンの行より上にある**ので、線は胴の下端のピンの付け根 (中央から 1 穴) から
 * 斜めに出す。行に沿って引くと、どこにもつながらない線になる。`angle` は胴を回した角度 (度)。
 */
export function packageLeads(
  part: PlacedPart, body: BodyPart, center: Point, angle: number, layout: Layout, theme: Theme,
): string {
  const { up, down } = packageExtent(body, layout.pitch);
  const lift = up === down ? 0 : layout.pitch * ROOT_LIFT_PITCHES;
  const rootReach = up === down ? packageHalfWidth(body, layout.pitch) : layout.pitch;
  const turn = (angle * Math.PI) / 180;
  return part.pins
    .map((pin) => {
      const point = layout.point(pin.address);
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const length = Math.hypot(dx, dy);
      if (length <= layout.pitch * FAR_PIN_PITCHES) return '';
      const line = (stroke: string, width: number): string => element('line', {
        x1: num(center.x + (dx / length) * rootReach + Math.sin(turn) * lift),
        y1: num(center.y + (dy / length) * rootReach - Math.cos(turn) * lift),
        x2: num(point.x), y2: num(point.y),
        stroke, 'stroke-width': width, 'stroke-linecap': 'round',
      });
      const outline = theme.hatch === true ? '' : line(WHITE_OUTLINE, WIRE_WIDTH + OUTLINE_MARGIN);
      return outline + line(theme.palette.lead, WIRE_WIDTH);
    })
    .join('');
}
