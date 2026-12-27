import { element, escapeMarkup, kicadPlainName, num, svgText, textWidth } from 'fence-kit';
import type { KicadGraphic } from 'fence-kit';
import { arcPath } from '../draw/kicad.ts';
import type { Vec } from '../draw/metrics.ts';
import { KICAD, kicadSideOf, kicadUnitOf } from '../kicadPart.ts';
import type { KicadPlacedPin, KicadUnit } from '../kicadPart.ts';
import type { PinSide, Turn } from '../parts.ts';

/**
 * マップに描く KiCad の記号。**箱にせず、図 (`draw/kicad.ts`) と同じ形・同じピンの位置で描く。**
 *
 * KiCad の升目 (2.54 mm) は番地の 1/4 なので、マップの升の大きさだけで寸法が決まる。
 * 部品の中心 (書かれた番地) を原点に、y は SVG の向き (下が正) で返す。
 */

const MM_PER_CELL = 2.54 * 4;
/** 胴の縁からピンの名前まで (px)。 */
const NAME_INSIDE = 3;
/** 名前の字の大きさ (px)。ピンの間隔 (8.5) に収まる (`cf-pin-small`)。 */
const SMALL_FONT = 5.5;
/** 大文字と数字の高さの半分。縦の真ん中を合わせる。 */
const HALF_CAP = SMALL_FONT * 0.36;
/** 接続点の丸と、その当たり判定。**隣のピンの丸に届かない**大きさ。 */
const DOT = 2.2;
const HIT = 4.2;
/** 外に書く名前と名札を、丸と胴から離す量。 */
const CLEAR = 3;
const TITLE_CLEAR = 6;
/** 名札 (`.cf-name`) の字の大きさ。 */
const TITLE_FONT = 10;
/** 反転の丸の半径 (mm)。 */
const BUBBLE = 0.635;

export type Box = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
export type MapPin = { readonly name: string; readonly x: number; readonly y: number };

type Placed = { readonly pin: KicadPlacedPin; readonly tip: Vec; readonly body: Vec; readonly side: PinSide };

export type MapKicad = {
  readonly unit: KicadUnit;
  readonly scale: number;
  readonly pins: readonly Placed[];
  /** 胴 (ピンの線を除いた記号) の四隅。 */
  readonly body: Box;
};

const boxOf = (points: readonly Vec[]): Box => ({
  left: Math.min(...points.map((one) => one.x)), right: Math.max(...points.map((one) => one.x)),
  top: Math.min(...points.map((one) => one.y)), bottom: Math.max(...points.map((one) => one.y)),
});

/** 図形の届く点 (mm、y は上向き)。 */
function pointsOf(graphic: KicadGraphic): readonly (readonly [number, number])[] {
  switch (graphic.kind) {
    case 'text': return [graphic.at];
    case 'rectangle': return [graphic.from, graphic.to];
    case 'arc': return [graphic.start, graphic.mid, graphic.end];
    case 'circle': {
      const [[x, y], r] = [graphic.centre, graphic.radius];
      return [[x - r, y - r], [x + r, y + r]];
    }
    default: return graphic.points;
  }
}

/** 部品の KiCad の記号。KiCad の記号でないか、読めない参照なら null。`cell` は升 1 つの大きさ (px)。 */
export function mapKicadOf(chip: { readonly id: string; readonly type: string; readonly value: string | null; readonly turn: Turn }, cell: number): MapKicad | null {
  const unit = chip.type === KICAD ? kicadUnitOf(chip.id, chip.value, chip.turn) : null;
  if (unit === null) return null;
  const scale = cell / MM_PER_CELL;
  const at = (x: number, y: number): Vec => ({ x: x * scale, y: 0 - y * scale });
  const pins = unit.pins.map((pin): Placed => {
    const [{ x, y, angle, length }, turned] = [pin.pin, (pin.pin.angle * Math.PI) / 180];
    return {
      pin, tip: at(x, y), side: kicadSideOf(angle),
      body: at(x + Math.round(Math.cos(turned)) * length, y + Math.round(Math.sin(turned)) * length),
    };
  });
  const shapes = unit.graphics.flatMap(pointsOf).map(([x, y]) => at(x, y));
  const reach = [...shapes, ...pins.map((one) => one.body)];
  return { unit, scale, pins, body: boxOf(reach.length === 0 ? [{ x: 0, y: 0 }] : reach) };
}

/** 配線の端が届く所。見せないピンも持つ (同じ場所のピンに重なっている)。 */
export const kicadMapPins = ({ pins }: MapKicad): readonly MapPin[] =>
  pins.map(({ pin, tip }) => ({ name: pin.id, x: tip.x, y: tip.y }));

const shown = ({ pins }: MapKicad): readonly Placed[] => pins.filter(({ pin }) => !pin.pin.hidden);

/** 名前を胴の中に書くか。記号が名前を見せないピン (トランジスタ・オペアンプの出力) は、丸の外に小さく書く。 */
const isInside = ({ unit }: MapKicad, { pin }: Placed): boolean =>
  unit.symbol.showPinNames && unit.symbol.pinNameOffset > 0 && pin.label !== '';

const labelOf = (kicad: MapKicad, one: Placed): string => {
  if (!isInside(kicad, one)) return one.pin.id;
  return one.pin.fromCard ? one.pin.label : kicadPlainName(one.pin.label);
};

/** 名札の置き場。ピンの無い辺の外、4 辺ともふさがっていれば左上の角。 */
function titleAt(kicad: MapKicad): { readonly x: number; readonly y: number; readonly anchor: 'start' | 'middle' | 'end' } {
  const { left, right, top, bottom } = kicad.body;
  const taken = new Set(shown(kicad).map(({ side }) => side));
  if (!taken.has('top')) return { x: (left + right) / 2, y: top - TITLE_CLEAR, anchor: 'middle' };
  if (!taken.has('bottom')) return { x: (left + right) / 2, y: bottom + TITLE_CLEAR + TITLE_FONT, anchor: 'middle' };
  if (!taken.has('left')) return { x: left - TITLE_CLEAR, y: 4, anchor: 'end' };
  if (!taken.has('right')) return { x: right + TITLE_CLEAR, y: 4, anchor: 'start' };
  return { x: left, y: top - TITLE_CLEAR, anchor: 'start' };
}

/** 名札と、外に書いた名前まで含めた四隅。画布の広さを決めるのに要る。 */
export function kicadMapRoom(kicad: MapKicad, id: string): Box {
  const title = titleAt(kicad);
  const width = textWidth(id) * TITLE_FONT;
  const start = title.anchor === 'start' ? title.x : title.anchor === 'end' ? title.x - width : title.x - width / 2;
  const outside = shown(kicad).flatMap((one): readonly Vec[] => {
    const reach = DOT + CLEAR + (isInside(kicad, one) ? 0 : textWidth(labelOf(kicad, one)) * SMALL_FONT);
    return [{ x: one.tip.x - reach, y: one.tip.y - reach }, { x: one.tip.x + reach, y: one.tip.y + reach }];
  });
  const { left, right, top, bottom } = kicad.body;
  return boxOf([
    { x: left, y: top }, { x: right, y: bottom }, ...outside,
    { x: start, y: title.y - TITLE_FONT }, { x: start + width, y: title.y },
  ]);
}

function drawText(graphic: Extract<KicadGraphic, { kind: 'text' }>, scale: number): string {
  const [x, y] = [graphic.at[0] * scale, 0 - graphic.at[1] * scale];
  const lines = graphic.text.split('\n');
  const anchor = graphic.align === 'left' ? 'start' : graphic.align === 'right' ? 'end' : 'middle';
  return lines.map((line, index) => svgText(x, y + HALF_CAP + (index - (lines.length - 1) / 2) * SMALL_FONT * 1.2, kicadPlainName(line), {
    class: 'cf-pin-name cf-pin-small', anchor,
    // 縦の字は、KiCad と同じく下から上へ読む。
    ...(graphic.angle % 180 === 0 ? {} : { transform: `rotate(-90,${num(x)},${num(y)})` }),
  })).join('');
}

function drawGraphic(graphic: KicadGraphic, scale: number): string {
  if (graphic.kind === 'text') return drawText(graphic, scale);
  // 縁の無い図形は、塗りつぶしだけを描く (図と同じ)。
  if (graphic.width < 0 && graphic.fill !== 'outline') return '';
  const look = graphic.fill === 'outline' ? 'cf-glyph-core' : graphic.fill === 'background' ? 'cf-glyph' : 'cf-glyph-line';
  const up = ([x, y]: readonly [number, number]): Vec => ({ x: x * scale, y: y * scale });
  const at = (point: readonly [number, number]): string => `${num(point[0] * scale)},${num(0 - point[1] * scale)}`;
  if (graphic.kind === 'circle') {
    return element('circle', { class: look, cx: num(graphic.centre[0] * scale), cy: num(0 - graphic.centre[1] * scale), r: num(graphic.radius * scale) });
  }
  if (graphic.kind === 'rectangle') {
    const [[x0, y0], [x1, y1]] = [graphic.from, graphic.to];
    // 胴の矩形は地の色で塗る。下を通る升目の点と線を隠す。
    return element('path', { class: look === 'cf-glyph-line' ? 'cf-glyph' : look, d: `M${[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((one) => at(one as [number, number])).join(' L')} Z` });
  }
  if (graphic.kind === 'arc') return element('path', { class: look, d: arcPath(up(graphic.start), up(graphic.mid), up(graphic.end)) });
  const [first, ...rest] = graphic.points.map(at);
  if (first === undefined || rest.length === 0) return '';
  const isCurve = graphic.kind === 'bezier' && rest.length === 3;
  return element('path', { class: look, d: `M${first} ${isCurve ? 'C' : 'L'}${rest.join(isCurve ? ' ' : ' L')}` });
}

/** 名前の置き場と向き。 */
function nameAt(one: Placed, inside: boolean): { readonly x: number; readonly y: number; readonly anchor: 'start' | 'middle' | 'end'; readonly rotate?: number } {
  const { tip, body, side } = one;
  if (inside) {
    if (side === 'left') return { x: body.x + NAME_INSIDE, y: body.y + HALF_CAP, anchor: 'start' };
    if (side === 'right') return { x: body.x - NAME_INSIDE, y: body.y + HALF_CAP, anchor: 'end' };
    // 縦のピンの名前は、下から上へ読む向きに立てる。
    return side === 'top'
      ? { x: body.x + HALF_CAP, y: body.y + NAME_INSIDE, anchor: 'end', rotate: -90 }
      : { x: body.x + HALF_CAP, y: body.y - NAME_INSIDE, anchor: 'start', rotate: -90 };
  }
  const away = DOT + CLEAR;
  if (side === 'left') return { x: tip.x, y: tip.y + away + HALF_CAP * 2, anchor: 'middle' };
  if (side === 'right') return { x: tip.x, y: tip.y + away + HALF_CAP * 2, anchor: 'middle' };
  return { x: tip.x + away, y: tip.y + HALF_CAP, anchor: 'start' };
}

function drawPin(kicad: MapKicad, one: Placed, id: string): string {
  const { pin, tip, body } = one;
  const length = Math.hypot(body.x - tip.x, body.y - tip.y) || 1;
  const r = pin.pin.shape === 'inverted' || pin.pin.shape === 'inverted_clock' ? BUBBLE * kicad.scale : 0;
  const back = (reach: number): Vec => ({ x: body.x + ((tip.x - body.x) / length) * reach, y: body.y + ((tip.y - body.y) / length) * reach });
  const [end, middle] = [back(2 * r), back(r)];
  const stub = element('line', { class: 'cf-pin', x1: num(end.x), y1: num(end.y), x2: num(tip.x), y2: num(tip.y) })
    + (r === 0 ? '' : element('circle', { class: 'cf-glyph', cx: num(middle.x), cy: num(middle.y), r: num(r) }));
  const spot = { cx: num(tip.x), cy: num(tip.y) };
  const inside = isInside(kicad, one);
  const name = nameAt(one, inside);
  return stub
    + element('circle', { class: 'cf-pin-dot', ...spot, r: num(DOT) })
    + element('circle', { class: 'cf-pin-hit', 'data-pin': escapeMarkup(`${id}.${pin.id}`), ...spot, r: num(HIT) })
    + svgText(name.x, name.y, labelOf(kicad, one), {
      class: 'cf-pin-name cf-pin-small', anchor: name.anchor,
      ...(inside ? {} : { halo: 'var(--cf-paper)' }),
      ...(name.rotate === undefined ? {} : { transform: `rotate(${num(name.rotate)},${num(name.x)},${num(name.y)})` }),
    });
}

/** 記号・ピン・名札。`nudge` は同じ升に重なった部品をずらす量。 */
export function drawMapKicad(kicad: MapKicad, id: string, nudge: number): string {
  // 地の色で塗る胴を先に。後だと、先に描いた線を隠す。
  const isBody = (graphic: KicadGraphic): boolean => graphic.kind === 'rectangle' || (graphic.kind !== 'text' && graphic.fill === 'background');
  const { graphics } = kicad.unit;
  const shapes = [...graphics.filter(isBody), ...graphics.filter((one) => !isBody(one))].map((one) => drawGraphic(one, kicad.scale)).join('');
  const title = titleAt(kicad);
  return element('g', { transform: `translate(0,${num(nudge)})` },
    shapes
      + element('g', { class: 'cf-pins' }, shown(kicad).map((one) => drawPin(kicad, one, id)).join(''))
      + svgText(title.x, title.y, id, { class: 'cf-name', halo: 'var(--cf-paper)', anchor: title.anchor }));
}
