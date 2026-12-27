import { kicadNameParts, kicadPlainName } from 'fence-kit';
import type { KicadGraphic } from 'fence-kit';
import { KICAD, kicadStepOf, kicadUnitOf } from '../kicadPart.ts';
import type { KicadPlacedPin, KicadUnit } from '../kicadPart.ts';
import { kicadValueType } from '../kicadValue.ts';
import { toPoint } from '../model/address.ts';
import { NOTE_INK } from '../notes.ts';
import { escapeHtml } from '../render/html.ts';
import { labelText, valueText } from '../tex/figureText.ts';
import { unitOf as unitOfValue } from '../tex/partText.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Box, Canvas, CaptionRole } from './canvas.ts';
import type { CaptionShift } from './captionMove.ts';
import { clearShift } from './clearShift.ts';
import { TEXT_SIZES } from './layout.ts';
import { CAP_HEIGHT, INNER_SEP, PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { isReshaped, putNode, putReshaped } from './place.ts';

/**
 * KiCad の記号を描く (52 の docs/197 の段 A3)。
 *
 * **形 (座標) は KiCad のまま、線の太さ・色・字は自前。** KiCad の升目 (2.54 mm) を番地の刻みの
 * 1/4 (既定の間隔なら 0.5 cm) に合わせるので、ピンは 0.25 刻みの番地に乗る。塗り (KiCad の黄色) は塗らない。
 */

export const isKicadType = (type: string): boolean => type === KICAD;

const MM_PER_GRID = 2.54;
/** KiCad の既定の字の高さ (mm)。これを図の字の大きさ (`script`) の上限に合わせる。 */
const KICAD_TEXT = 1.27;
/** これより太い線 (mm) は、太い線として描く (コンデンサの極板)。 */
const THICK = 0.4;
const CHAR = 0.6;
/** 縦のピンでも寝かせない名前 (オペアンプの入力の符号)。寝かせると `−` が縦棒に見える。 */
const UPRIGHT = /^[+−]$/;
/** 胴の縁からピンの名前までの最小の間 (pt)。オペアンプは 0.127 mm しか空けず、三角の斜めの辺に字が触れる。 */
const MIN_INSET = 2.5;
/** 字を積むときの行の間隔 (字の大きさに対して)。KiCad の値に近い。 */
const LINE_PITCH = 1.6;
/** 名札の添字 (`U1` の `1`) が基線より下がる量 (字の大きさに対して)。 */
const SUBSCRIPT_DROP = 0.25;
/** 縦のピンの線の左に立つ番号のぶん (pt)。 */
const NUMBER_ROOM = TEXT_SIZES.tiny + 1;

type Placer = (x: number, y: number) => Vec;

function placerOf(part: MultiTerminalPart, pitch: number): { readonly place: Placer; readonly scale: number } {
  const at = toPoint(part.at, pitch);
  const scale = (kicadStepOf(pitch) / MM_PER_GRID) * PT_PER_CM;
  return { place: (x, y) => ({ x: at.x * PT_PER_CM + x * scale, y: at.y * PT_PER_CM + y * scale }), scale };
}

const unitOf = (part: MultiTerminalPart): KicadUnit | null => kicadUnitOf(part.id, part.value, part.turn);

export const isDrawableKicad = (part: MultiTerminalPart): boolean => unitOf(part) !== null;

/** ピンを指す線の端 (図の座標、pt)。 */
export function kicadPinPoint(part: MultiTerminalPart, anchor: string, pitch: number): Vec | null {
  const placed = unitOf(part)?.pins.find((one) => one.anchor === anchor);
  return placed === undefined ? null : placerOf(part, pitch).place(placed.pin.x, placed.pin.y);
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);
const svg = ({ x, y }: Vec): string => `${num(x)} ${num(-y)}`;
const pair = ({ x, y }: Vec): readonly [number, number] => [x, y];

/** 3 点を通る円弧を SVG のパスに (座標は SVG の向き)。一直線なら線。 */
export function arcPath(start: Vec, mid: Vec, end: Vec): string {
  const [ax, ay, bx, by, cx, cy] = [start.x, -start.y, mid.x, -mid.y, end.x, -end.y];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return `M${svg(start)}L${svg(end)}`;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const radius = Math.hypot(ax - ux, ay - uy);
  const clockwise = (bx - ax) * (cy - by) - (by - ay) * (cx - bx) > 0;
  const angle = (x: number, y: number): number => Math.atan2(y - uy, x - ux);
  const swept = (((angle(cx, cy) - angle(ax, ay)) * (clockwise ? 1 : -1)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return `M${svg(start)}A${num(radius)} ${num(radius)} 0 ${swept > Math.PI ? 1 : 0} ${clockwise ? 1 : 0} ${svg(end)}`;
}

/** 記号の中の字。改行のある字 (AD574A の縦に積んだ字) は行ごとに置き、行は字の向きで見て下へ進む。 */
function drawText(canvas: Canvas, graphic: KicadGraphic & { readonly kind: 'text' }, place: Placer, scale: number): void {
  const at = place(graphic.at[0], graphic.at[1]);
  const size = Math.min(TEXT_SIZES.script, graphic.size * scale);
  const cap = CAP_HEIGHT * size;
  const lines = graphic.text.split('\n');
  const pitch = LINE_PITCH * size;
  const above = graphic.valign === 'top' ? 0 : graphic.valign === 'bottom' ? (lines.length - 1) * pitch : ((lines.length - 1) * pitch) / 2;
  const look = { size, color: NOTE_INK, align: graphic.align };
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    const length = [...kicadPlainName(line)].length * size * CHAR;
    // 合わせる点から、字の始まりと基線までの距離 (字の向きで見て)。
    const start = graphic.align === 'left' ? 0 : graphic.align === 'right' ? -length : -length / 2;
    const base = (graphic.valign === 'bottom' ? 0 : graphic.valign === 'top' ? cap : cap / 2) - above + index * pitch;
    if (graphic.angle % 180 === 0) {
      canvas.text(kicadMarkup(line), at.x, at.y - base, look);
      canvas.hold({ left: at.x + start, right: at.x + start + length, bottom: at.y - base, top: at.y - base + cap });
    } else {
      // 縦の字は、KiCad と同じく下から上へ読む。
      canvas.text(kicadMarkup(line), at.x + base, at.y, { ...look, rotate: 270 });
      canvas.hold({ left: at.x + base - cap, right: at.x + base, bottom: at.y + start, top: at.y + start + length });
    }
  });
}

function drawGraphic(canvas: Canvas, graphic: KicadGraphic, place: Placer, scale: number, wire: number): void {
  if (graphic.kind === 'text') {
    drawText(canvas, graphic, place, scale);
    return;
  }
  // 幅が負の線は「縁を描かない」印。地の色だけの図形 (ゲートの胴の下塗り) は、線画では何も残らない。
  const hasEdge = graphic.width >= 0;
  if (!hasEdge && graphic.fill !== 'outline') return;
  const width = !hasEdge ? 0 : graphic.width > THICK ? wire * 2 : wire;
  const fill = graphic.fill === 'outline' ? 'ink' : 'none';
  if (graphic.kind === 'circle') {
    const centre = place(graphic.centre[0], graphic.centre[1]);
    // 半径がほとんど無い円は、線の太さで点を打つ KiCad の書き方 (配線の黒丸)。線を細くする図でも、点の大きさは KiCad のまま。
    if (graphic.radius < graphic.width / 2) {
      canvas.circle(centre.x, centre.y, (graphic.width / 2) * scale, { fill: 'ink', stroke: 0 });
      return;
    }
    canvas.circle(centre.x, centre.y, graphic.radius * scale, { fill, stroke: width });
    return;
  }
  const look = { width, fill, join: 'round', cap: 'round', ...(graphic.dashed === true ? { dash: true } : {}) } as const;
  if (graphic.kind === 'rectangle') {
    const [[x0, y0], [x1, y1]] = [graphic.from, graphic.to];
    const corners = [place(x0, y0), place(x1, y0), place(x1, y1), place(x0, y1)];
    canvas.shape(`M${corners.map(svg).join('L')}Z`, look, corners.map(pair));
    return;
  }
  if (graphic.kind === 'arc') {
    const [start, mid, end] = [graphic.start, graphic.mid, graphic.end].map(([x, y]) => place(x, y)) as [Vec, Vec, Vec];
    canvas.shape(arcPath(start, mid, end), look, [start, mid, end].map(pair));
    return;
  }
  const points = graphic.points.map(([x, y]) => place(x, y));
  if (points.length < 2) return;
  const d = graphic.kind === 'bezier' && points.length === 4
    ? `M${svg(points[0] as Vec)}C${points.slice(1).map(svg).join(' ')}`
    : `M${points.map(svg).join('L')}`;
  canvas.shape(d, look, points.map(pair));
}

/** ピンの名前の中身 (SVG)。カードの名前は素の字、KiCad の名前は上線と添字を組む。 */
const nameMarkup = (placed: KicadPlacedPin): string => (placed.fromCard ? escapeHtml(placed.label) : kicadMarkup(placed.label));

/** KiCad の字の飾り (`~{RST}` の上線、`I_{DAC}` の添字) を組む。 */
function kicadMarkup(written: string): string {
  return kicadNameParts(written).map((part) => {
    const text = escapeHtml(part.text);
    const shifted = part.shift === null ? text : `<tspan baseline-shift="${part.shift}" font-size="70%">${text}</tspan>`;
    return part.over ? `<tspan text-decoration="overline">${shifted}</tspan>` : shifted;
  }).join('');
}

/** 胴の側にクロックの三角を持つピンの形。 */
const CLOCKS: ReadonlySet<string> = new Set(['clock', 'inverted_clock', 'clock_low']);
/** ピンの形の飾りの大きさ (mm)。反転の丸の半径、三角の幅の半分。 */
const DECORATION = 0.635;
/** どこにも結ばないピンの `×` の、真ん中から端まで (mm)。 */
const NO_CONNECT = 0.381;

/**
 * IEEE の記号のピンの飾り: 負論理の入力・出力の旗と、論理でないピンの `×`。
 * 旗は、横のピンでは上、縦のピンでは左に立つ (KiCad と同じ。回しても向きは変わらない)。
 */
function flagLines(shape: string, body: Vec, [dx, dy]: readonly [number, number], size: number): readonly (readonly (readonly [number, number])[])[] {
  const out = [body.x - dx * 2 * size, body.y - dy * 2 * size] as const;
  const up = dx === 0 ? [-2 * size, 0] as const : [0, 2 * size] as const;
  if (shape === 'input_low' || shape === 'clock_low') return [[out, [out[0] + up[0], out[1] + up[1]], pair(body)]];
  if (shape === 'output_low') return [[[body.x + up[0], body.y + up[1]], out]];
  if (shape === 'non_logic') return [1, -1].map((turn) => [[body.x - size, body.y - turn * size], [body.x + size, body.y + turn * size]] as const);
  return [];
}

/** ピン 1 本。`number` は刷る番号 (同じ場所に重ねたピンは `2,3` とまとめて 1 度だけ刷る)。 */
function drawPin(canvas: Canvas, unit: KicadUnit, placed: KicadPlacedPin, number: string, place: Placer, scale: number, wire: number): void {
  const { pin } = placed;
  const [dx, dy] = [Math.round(Math.cos((pin.angle * Math.PI) / 180)), Math.round(Math.sin((pin.angle * Math.PI) / 180))];
  const tip = place(pin.x, pin.y);
  const body = place(pin.x + dx * pin.length, pin.y + dy * pin.length);
  const inverted = pin.shape === 'inverted' || pin.shape === 'inverted_clock';
  const bubble = inverted ? 0.635 * scale : 0;
  canvas.line([pair(tip), [body.x - dx * bubble * 2, body.y - dy * bubble * 2]], wire);
  if (inverted) canvas.circle(body.x - dx * bubble, body.y - dy * bubble, bubble, { fill: 'none', stroke: wire });
  if (CLOCKS.has(pin.shape)) {
    const [half, depth] = [DECORATION * scale, 2 * DECORATION * scale];
    canvas.line([[body.x - dy * half, body.y + dx * half], [body.x + dx * depth, body.y + dy * depth], [body.x + dy * half, body.y - dx * half]], wire);
  }

  if (pin.electrical === 'no_connect') {
    // どこにも結ばないピンの端の `×` (KiCad と同じ)。
    const arm = NO_CONNECT * scale;
    for (const turn of [1, -1]) canvas.line([[tip.x - arm, tip.y - turn * arm], [tip.x + arm, tip.y + turn * arm]], wire);
  }
  for (const line of flagLines(pin.shape, body, [dx, dy], DECORATION * scale)) canvas.line(line, wire);

  const horizontal = dx !== 0;
  const middle = { x: (tip.x + body.x) / 2, y: (tip.y + body.y) / 2 };
  const nameSize = Math.min(TEXT_SIZES.script, KICAD_TEXT * scale);
  const numberSize = Math.min(TEXT_SIZES.tiny, KICAD_TEXT * scale * 0.72);
  const plain = placed.fromCard ? placed.label : kicadPlainName(placed.label);
  const length = [...plain].length * nameSize * CHAR;
  const gap = wire / 2 + 1;

  if (unit.symbol.showPinNames && plain !== '') {
    // クロックの三角のぶん、名前を内へ寄せる。
    const clocked = CLOCKS.has(pin.shape) ? 2 * DECORATION * scale : 0;
    const inset = unit.symbol.pinNameOffset === 0 ? 0 : Math.max(MIN_INSET, unit.symbol.pinNameOffset * scale) + clocked;
    if (inset === 0) {
      // 縁からの距離が 0 の記号は、名前を線の上に置く (KiCad の決め)。
      canvas.text(nameMarkup(placed), middle.x, middle.y + gap, {
        size: nameSize, color: NOTE_INK, align: 'center', ...(horizontal ? {} : { rotate: 270, about: middle }),
      });
      const cap = CAP_HEIGHT * nameSize;
      canvas.hold(horizontal
        ? { left: middle.x - length / 2, right: middle.x + length / 2, bottom: middle.y + gap, top: middle.y + gap + cap }
        : { left: middle.x - gap - cap, right: middle.x - gap, bottom: middle.y - length / 2, top: middle.y + length / 2 });
    } else if (horizontal) {
      const x = body.x + dx * inset;
      canvas.text(nameMarkup(placed), x, body.y - (CAP_HEIGHT * nameSize) / 2, { size: nameSize, color: NOTE_INK, align: dx > 0 ? 'left' : 'right' });
      canvas.hold({ left: Math.min(x, x + dx * length), right: Math.max(x, x + dx * length), bottom: body.y - nameSize / 2, top: body.y + nameSize / 2 });
    } else if (UPRIGHT.test(plain)) {
      const half = (CAP_HEIGHT * nameSize) / 2;
      const y = body.y + dy * (inset + half);
      canvas.text(nameMarkup(placed), body.x, y - half, { size: nameSize, color: NOTE_INK, align: 'center' });
      canvas.hold({ left: body.x - length / 2, right: body.x + length / 2, bottom: y - half, top: y + half });
    } else {
      const y = body.y + dy * inset;
      canvas.text(nameMarkup(placed), body.x, y, { size: nameSize, color: NOTE_INK, align: dy > 0 ? 'left' : 'right', rotate: 270, centred: true });
      canvas.hold({ left: body.x - nameSize / 2, right: body.x + nameSize / 2, bottom: Math.min(y, y + dy * length), top: Math.max(y, y + dy * length) });
    }
  }
  if (unit.symbol.showPinNumbers) {
    const below = unit.symbol.showPinNames && plain !== '' && unit.symbol.pinNameOffset === 0;
    const half = ([...number].length * numberSize * CHAR) / 2;
    // 線より長い番号 (束ねた `[1,15,38-39]`) は、胴の縁で止めて外へ伸ばす。真ん中に置くと、胴の中の名前に掛かる。
    const isLong = !below && half * 2 > pin.length * scale;
    const centre = isLong ? { x: body.x - dx * half, y: body.y - dy * half } : middle;
    if (horizontal) {
      const baseline = below ? middle.y - gap - CAP_HEIGHT * numberSize : middle.y + gap;
      canvas.text(escapeHtml(number), centre.x, baseline, { size: numberSize, color: NOTE_INK, align: 'center' });
      canvas.hold({ left: centre.x - half, right: centre.x + half, bottom: baseline, top: baseline + numberSize });
    } else {
      const x = below ? middle.x + gap + CAP_HEIGHT * numberSize : middle.x - gap;
      canvas.text(escapeHtml(number), x, centre.y, { size: numberSize, color: NOTE_INK, align: 'center', rotate: 270 });
      canvas.hold({ left: x - numberSize, right: x, bottom: centre.y - half, top: centre.y + half });
    }
  }
}

/** 胴の外枠 (図形と、ピンの胴の側の端)。名札と型番を角に置くために使う。 */
function bodyBox(unit: KicadUnit, place: Placer): { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number } {
  const points: Vec[] = [];
  for (const graphic of unit.graphics) {
    if (graphic.kind === 'rectangle') points.push(place(graphic.from[0], graphic.from[1]), place(graphic.to[0], graphic.to[1]));
    else if (graphic.kind === 'circle') {
      points.push(place(graphic.centre[0] - graphic.radius, graphic.centre[1] - graphic.radius), place(graphic.centre[0] + graphic.radius, graphic.centre[1] + graphic.radius));
    } else if (graphic.kind === 'arc') points.push(...[graphic.start, graphic.mid, graphic.end].map(([x, y]) => place(x, y)));
    else if (graphic.kind !== 'text') points.push(...graphic.points.map(([x, y]) => place(x, y)));
  }
  for (const { pin } of unit.pins) {
    const [dx, dy] = [Math.round(Math.cos((pin.angle * Math.PI) / 180)), Math.round(Math.sin((pin.angle * Math.PI) / 180))];
    points.push(place(pin.x + dx * pin.length, pin.y + dy * pin.length));
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  // 引数に広げない (点の多い絵で引数の数の上限を越える)。
  const [least, most] = [(values: readonly number[]) => values.reduce((a, b) => Math.min(a, b), Infinity), (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity)];
  return { left: least(xs), right: most(xs), bottom: least(ys), top: most(ys) };
}

/** 見えているピンと、刷る番号。**同じ場所に同じ名前で重ねたピン**は 1 本にし、番号を並べる (そのまま刷ると字が重なる)。 */
function shownPins(unit: KicadUnit): readonly { readonly placed: KicadPlacedPin; readonly number: string }[] {
  const stacks = new Map<string, readonly KicadPlacedPin[]>();
  for (const placed of unit.pins.filter(({ pin }) => !pin.hidden)) {
    const key = JSON.stringify([placed.pin.x, placed.pin.y, placed.pin.angle, placed.label]);
    stacks.set(key, [...(stacks.get(key) ?? []), placed]);
  }
  return [...stacks.values()].flatMap((stack) => {
    const [placed] = stack;
    return placed === undefined ? [] : [{ placed, number: [...new Set(stack.map(({ pin }) => pin.number))].join(',') }];
  });
}

/** ピンの線の箱 (太さは見ない)。名札が線に掛からないように使う。 */
const pinLine = ({ pin }: KicadPlacedPin, place: Placer): Box => {
  const [dx, dy] = [Math.round(Math.cos((pin.angle * Math.PI) / 180)), Math.round(Math.sin((pin.angle * Math.PI) / 180))];
  const [tip, body] = [place(pin.x, pin.y), place(pin.x + dx * pin.length, pin.y + dy * pin.length)];
  return { left: Math.min(tip.x, body.x), right: Math.max(tip.x, body.x), bottom: Math.min(tip.y, body.y), top: Math.max(tip.y, body.y) };
};

/** 名札と値の逃がし先を決めるための、胴の箱。KiCad の記号でなければ null。 */
export function kicadBody(part: MultiTerminalPart, pitch: number): Box | null {
  const unit = part.type === KICAD ? unitOf(part) : null;
  return unit === null ? null : bodyBox(unit, placerOf(part, pitch).place);
}

/** `moves` は、ほかの物に掛かった名札と値をずらす量 (captionMove.ts)。 */
export function drawKicad(canvas: Canvas, part: MultiTerminalPart, pitch: number, wire: number, moves: CaptionShift = {}): void {
  const unit = unitOf(part);
  if (unit === null) return;
  const { place, scale } = placerOf(part, pitch);
  // 字の箱を控える (`hold` を呼ぶのは字だけ。線と図形は canvas が自分で数える)。
  const taken: Box[] = [];
  const noted: Canvas = { ...canvas, hold: (box) => { taken.push(box); canvas.hold(box); } };
  for (const graphic of unit.graphics) drawGraphic(noted, graphic, place, scale, wire);
  for (const { placed, number } of shownPins(unit)) {
    drawPin(noted, unit, placed, number, place, scale, wire);
    taken.push(pinLine(placed, place));
  }

  // 名札は胴の左上の角の上、記号の名前は左下の角の下。その辺のピンに掛かるなら、角から左へ逃がす。
  const box = bodyBox(unit, place);
  const pinXs = (side: number): number[] => unit.pins.filter(({ pin }) => !pin.hidden && pin.angle === side).map(({ pin }) => place(pin.x, pin.y).x);
  // それでも字か線に掛かるなら、空く所まで左か外側 (上の名札は上、下の型番は下) へ、近いほうにずらす。
  const put = (text: ReturnType<typeof labelText>, written: string, size: number, y: number, vertical: 'south' | 'north', blocked: readonly number[], role: CaptionRole): void => {
    const reach = text.em * size + 8;
    // 縦のピンの番号は線の左に立つので、線の位置だけでなく番号の幅も空ける。角に立つピン (電源だけのユニット) の右は空いている。
    const clash = blocked.some((x) => x > box.left + 2 && x - NUMBER_ROOM < box.left + reach);
    const width = Math.max(text.em, [...written].length * CHAR) * size;
    const [middle, near] = [box.left + (clash ? -1 : 1) * ((text.em * size) / 2 + INNER_SEP + wire / 2), INNER_SEP + wire / 2];
    const height = CAP_HEIGHT * size;
    const own: Box = { left: middle - width / 2, right: middle + width / 2, bottom: vertical === 'south' ? y + near - SUBSCRIPT_DROP * size : y - near - height, top: vertical === 'south' ? y + near + height : y - near };
    const clear = clearShift(own, taken, vertical === 'south' ? 1 : -1);
    const more = moves[role] ?? { x: 0, y: 0 };
    if (isReshaped(more)) {
      const baseline = vertical === 'south' ? y + near : y - near - height;
      putReshaped(canvas, text, { x: middle + clear.x, y: baseline + clear.y }, more, size, role);
      return;
    }
    putNode(canvas, text, size, { x: box.left, y }, `${vertical} ${clash ? 'east' : 'west'}`, wire, { x: clear.x + more.x, y: clear.y + more.y }, undefined, role);
  };
  put(labelText(part.id, part.id), part.id, TEXT_SIZES.normal, box.top, 'south', pinXs(270), 'name');
  // 値があれば値だけを刷る。汎用の記号 (`Device/R`) の名前は型番ではないので刷らない。
  const [library, name = unit.ref] = unit.ref.split('/');
  if (part.kicadValue !== undefined) {
    const look = unitOfValue(kicadValueType(part) ?? '', part.kicadValue);
    const text = valueText(part.kicadValue, look.tex, look.scaled);
    put(text, text.text, TEXT_SIZES.script, box.bottom, 'north', pinXs(90), 'value');
  } else if (library !== 'Device') put(valueText(name, null, null), name, TEXT_SIZES.script, box.bottom, 'north', pinXs(90), 'value');
}
