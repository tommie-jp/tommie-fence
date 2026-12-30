import { boxPinoutOf } from '../icLayouts.ts';
import { toPoint } from '../model/address.ts';
import { NOTE_INK } from '../notes.ts';
import { DEVICE, IC, SEG7_TYPES, isNamedHeader, isTurned, partTypeOf, seg7DeviceBox } from '../parts.ts';
import type { PartType } from '../parts.ts';
import { headerStepOf } from '../pinGrid.ts';
import { labelText, valueText } from '../tex/figureText.ts';
import { TEXT_SIZES as TEX_TEXT_PT } from './layout.ts';
import { namePlace } from '../tex/multiPlace.ts';
import { NO_UNIT } from '../tex/partText.ts';
import { icBox, icGeometry, icStepOf } from '../tex/icShape.ts';
import type { IcGeometry } from '../tex/icShape.ts';
import { deviceBox, headerGeometry, sipBox } from '../tex/shapes.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Canvas } from './canvas.ts';
import { CAP_HEIGHT, PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { hasPinFont, placeOf, putNode, putPinNames } from './place.ts';

/**
 * 自前で宣言した箱の部品を描く (52 の docs/185 の区切り 2d): 片側にピンが並ぶ機器 (`device`) と、
 * 4 辺にピンを働きで並べた IC (`ic`)。
 *
 * 箱は自前で宣言した形なので、TeX の図から取り出さずに、TeX の道と同じ寸法の関数 (`tex/shapes.ts` の
 * `headerGeometry`・`tex/icShape.ts` の `icGeometry`) から組む。字は 3 つ: 箱の中の名前 (機器の名前・型番)・
 * 箱の外の名札・ピンの名前。
 */

type Header = { readonly type: PartType; readonly shape: IcGeometry };

/** 自前で描ける箱の部品なら、その型と寸法 (cm)。 */
function headerOf(part: MultiTerminalPart, pitch: number): Header | null {
  const type = partTypeOf(part);
  if (type === null) return null;
  if (part.type === IC) {
    const pinout = boxPinoutOf(part.type, part.value);
    return pinout === null ? null : { type, shape: icGeometry(icBox(pinout, icStepOf(pitch))) };
  }
  // 7 セグは機器と同じ箱 (幅は刷る型番から)。
  if (SEG7_TYPES.includes(part.type)) {
    const box = seg7DeviceBox(part.type, part.value);
    return { type, shape: headerGeometry(box.pins, box.halfWidth, box.nameArea, headerStepOf(pitch)) };
  }
  if (!isNamedHeader(part)) return null;
  const box = (part.type === DEVICE ? deviceBox : sipBox)(part.pinNames, part.value);
  return { type, shape: headerGeometry(box.pins, box.halfWidth, box.nameArea, headerStepOf(pitch)) };
}

/** 自前で宣言した箱の部品か (機器・名前を付けた `sipN`・働きで並べた IC・7 セグ)。 */
export const isHeaderPart = (part: MultiTerminalPart): boolean =>
  part.type === DEVICE || part.type === IC || SEG7_TYPES.includes(part.type) || isNamedHeader(part);

export const isDrawableHeader = (part: MultiTerminalPart, pitch: number): boolean => {
  const header = headerOf(part, pitch);
  return header !== null && hasPinFont(header.type);
};

/** 箱の中の座標 (cm、y は上向き) を、図の座標 (pt、y は上向き) へ。 */
function placerOf(part: MultiTerminalPart, pitch: number): (point: readonly [number, number]) => Vec {
  const at = toPoint(part.at, pitch);
  const place = placeOf({ x: at.x * PT_PER_CM, y: at.y * PT_PER_CM }, part.turn);
  // placeOf は y が下向きの座標を受ける。
  return ([x, y]) => place(x * PT_PER_CM, -y * PT_PER_CM);
}

export function headerPinPoint(part: MultiTerminalPart, anchor: string, pitch: number): Vec | null {
  const header = headerOf(part, pitch);
  const at = header?.shape.anchors[anchor];
  return at === undefined ? null : placerOf(part, pitch)(at);
}

const num = (value: number): string => String(Math.round(value * 1000) / 1000);

export function drawHeader(canvas: Canvas, part: MultiTerminalPart, pitch: number, wire: number): void {
  const header = headerOf(part, pitch);
  if (header === null) return;
  const { type, shape } = header;
  const place = placerOf(part, pitch);
  const anchorPoint = (name: string): Vec => place(shape.anchors[name] ?? [0, 0]);

  // 箱とピンの線は 1 本のパス (TeX の背景のパスと同じ)。
  const [[x0, y0], [x1, y1]] = shape.corners;
  const corners = [place([x0, y0]), place([x1, y0]), place([x1, y1]), place([x0, y1])];
  const ends = shape.leads.flatMap(([from, to]) => [place(from), place(to)]);
  const svgPoint = ({ x, y }: Vec): string => `${num(x)} ${num(-y)}`;
  const d = `M${corners.map(svgPoint).join('L')}Z`
    + shape.leads.map((_lead, index) => `M${svgPoint(ends[2 * index] as Vec)}L${svgPoint(ends[2 * index + 1] as Vec)}`).join('');
  canvas.shape(d, { width: wire, fill: 'none' }, [...corners, ...ends].map(({ x, y }) => [x, y] as const));

  // 機器の名前・IC の型番。立った箱は箱の中の字、回した・反転した箱は別のノード。どちらも中の字の
  // アンカー (機器は `value`、IC は箱の真ん中) の真ん中に置く。
  if (part.value !== null) {
    const text = valueText(part.value, NO_UNIT.tex, null);
    const at = anchorPoint(type.turnedValueAnchor ?? (shape.anchors.value === undefined ? 'center' : 'value'));
    if (isTurned(part.turn)) {
      putNode(canvas, text, TEX_TEXT_PT.script, at, 'center', wire);
    } else {
      canvas.text(text.markup, at.x, at.y - (CAP_HEIGHT * TEX_TEXT_PT.script) / 2, { size: TEX_TEXT_PT.script, color: NOTE_INK, align: 'center' });
    }
  }

  // 名札。箱の中の名前は外を塞がない (値の側は無い)。IC は箱の左上の角の上。
  const name = namePlace(type, part.turn, null);
  putNode(canvas, labelText(part.id, part.id), TEX_TEXT_PT.normal, anchorPoint(name.at), name.anchor, wire, undefined, undefined, 'name');

  putPinNames(canvas, type, part.turn, anchorPoint, wire);
}
