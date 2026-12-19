import { toPoint } from '../model/address.ts';
import { NOTE_INK } from '../notes.ts';
import { DEVICE, isMapForm, isTurned, partTypeOf, pinLabelText } from '../parts.ts';
import type { PartType } from '../parts.ts';
import { headerStepOf } from '../pinGrid.ts';
import { escapeHtml } from '../render/html.ts';
import { labelText, valueText } from '../tex/figureText.ts';
import { TEXT_PT as TEX_TEXT_PT } from '../tex/marks.ts';
import { namePlace, pinNamePlace } from '../tex/multiPlace.ts';
import { NO_UNIT } from '../tex/partText.ts';
import { deviceBox, headerGeometry } from '../tex/shapes.ts';
import type { HeaderGeometry } from '../tex/shapes.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { Canvas } from './canvas.ts';
import { CAP_HEIGHT, CAP_WIDTH, PT_PER_CM } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { placeOf, putNode } from './place.ts';

/**
 * 片側にピンが並ぶ箱の部品 (機器 `device`) を描く (52 の docs/185 の区切り 2d)。
 *
 * 箱は自前で宣言した形なので、TeX の図から取り出さずに、TeX の道と同じ寸法の関数 (`tex/shapes.ts` の
 * `headerGeometry`) から組む。字は 3 つ: 箱の中の機器の名前・箱の外の名札・ピンの名前。
 */

/** ピンの名前の字の大きさ (pt)。種類の `pinFont` (TeX の字の大きさの名前) から。 */
const FONT_PT: Readonly<Record<string, number>> = { '\\tiny': TEX_TEXT_PT.tiny, '\\scriptsize': TEX_TEXT_PT.script };
/**
 * 目印の `X` の幅 (pt)。**字の大きさに比例しない** — TeX は小さい字ほど字形を太く広く作る (5 pt の字は 5 pt 用の字形)。
 * TeX に余白 0 のノードで `X` を描かせて測った。右の列のピンの名前は、この幅の左端から左へ伸びる。
 */
const MARK_WIDTH: Readonly<Record<number, number>> = { [TEX_TEXT_PT.tiny]: 4.903, [TEX_TEXT_PT.script]: 5.903 };

type Header = { readonly type: PartType; readonly shape: HeaderGeometry };

/** 自前で描ける箱の部品なら、その型と寸法 (cm)。 */
function headerOf(part: MultiTerminalPart, pitch: number): Header | null {
  if (part.type !== DEVICE || !isMapForm(part)) return null;
  const type = partTypeOf(part);
  if (type === null) return null;
  const box = deviceBox(part.pinNames, part.value);
  return { type, shape: headerGeometry(box.pins, box.halfWidth, box.nameArea, headerStepOf(pitch)) };
}

export const isDrawableHeader = (part: MultiTerminalPart, pitch: number): boolean => {
  const header = headerOf(part, pitch);
  return header !== null && Object.hasOwn(FONT_PT, header.type.pinFont ?? '\\tiny');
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

  // 機器の名前。立った箱は箱の中の字、回した・反転した箱は別のノード。どちらも `value` のアンカーの真ん中に置く。
  if (part.value !== null) {
    const text = valueText(part.value, NO_UNIT.tex, null);
    const at = anchorPoint(type.turnedValueAnchor ?? 'value');
    if (isTurned(part.turn)) {
      putNode(canvas, text, TEX_TEXT_PT.script, at, 'center', wire);
    } else {
      canvas.text(text.markup, at.x, at.y - (CAP_HEIGHT * TEX_TEXT_PT.script) / 2, { size: TEX_TEXT_PT.script, color: NOTE_INK, align: 'center' });
    }
  }

  // 名札。箱の中の名前は外を塞がない (値の側は無い)。
  const name = namePlace(type, part.turn, null);
  putNode(canvas, labelText(part.id, part.id), TEX_TEXT_PT.normal, anchorPoint(name.at), name.anchor, wire);

  // ピンの名前。目印は余白 0 のノードの `X` で、差し込む字は `X` の左端から (右の列は左へ) 伸びる。
  const size = FONT_PT[type.pinFont ?? '\\tiny'] ?? TEX_TEXT_PT.tiny;
  const markWidth = MARK_WIDTH[size] ?? CAP_WIDTH * size;
  const markHeight = CAP_HEIGHT * size;
  (type.pinLabels ?? []).forEach((_label, index) => {
    const placed = pinNamePlace(type, part.turn, index);
    const pin = anchorPoint(`bpin ${index + 1}`);
    const at = { x: pin.x + placed.shift.x, y: pin.y + placed.shift.y };
    const outer = wire / 2;
    const left = placed.anchor === 'east' ? at.x - outer - markWidth : at.x + outer;
    const baseline = at.y - markHeight / 2;
    canvas.text(escapeHtml(pinLabelText(type, index, placed.side)), left, baseline, {
      size, color: NOTE_INK, align: placed.side === 'right' ? 'right' : 'left',
      rotate: placed.side === 'top' ? 90 : placed.side === 'bottom' ? 270 : 0,
      centred: placed.side === 'top' || placed.side === 'bottom',
    });
    canvas.hold({ left, right: left + markWidth, bottom: baseline, top: baseline + markHeight });
  });
}
