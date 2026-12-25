import { NOTE_INK } from '../notes.ts';
import { gateNumbersOf } from '../gateNumbers.ts';
import { pinLabelText, pinPlaces } from '../parts.ts';
import type { PartType, Turn } from '../parts.ts';
import { escapeHtml } from '../render/html.ts';
import { TEXT_SIZES as TEX_TEXT_PT } from './layout.ts';
import { gateNumberPlace, pinNamePlace } from '../tex/multiPlace.ts';
import type { MultiTerminalPart } from '../types.ts';
import type { FigureText } from '../tex/figureText.ts';
import { CAPTION_HEIGHT, CAPTION_RISE } from './canvas.ts';
import type { Canvas, CaptionRole } from './canvas.ts';
import type { CaptionMove } from './captionMove.ts';
import { CAP_HEIGHT, CAP_WIDTH, DEG, INNER_SEP, TEXT_PT } from './metrics.ts';
import type { Vec } from './metrics.ts';

/** 多端子の部品 (multipole.ts) と箱の部品 (header.ts) が使う、置き方の道具。 */

/** 記号の中の座標 (pt、y は下向き) を、図の座標 (pt、y は上向き) へ。順は「反転してから回す」(時計回り)。 */
export type Place = (x: number, y: number) => Vec;

export function placeOf(at: Vec, turn: Turn): Place {
  const flip = turn.mirror ? -1 : 1;
  const cos = Math.cos(turn.rotate * DEG);
  const sin = Math.sin(turn.rotate * DEG);
  return (x, y) => {
    const [mx, my] = [flip * x, -y];
    return { x: at.x + mx * cos + my * sin, y: at.y - mx * sin + my * cos };
  };
}

/**
 * TikZ のノードとして字を置く。`point` にノードの `anchor` (8 方位か真ん中) を掛け、`shift` だけずらす。
 * 箱は字の幅と `X` の高さに、余白 (`innerSep`。既定は TikZ の 3.333 pt) を足した物。外側の余白は線の太さの半分。
 * `role` を渡すと、部品の名札か値として帯を控える (canvas.ts の `captions`)。
 */
export function putNode(
  canvas: Canvas, text: FigureText, size: number, point: Vec, anchor: string, wire: number,
  shift: Vec = { x: 0, y: 0 }, innerSep: number = INNER_SEP, role?: CaptionRole,
): void {
  const halfWidth = (text.em * size) / 2 + innerSep;
  const halfHeight = (CAP_HEIGHT * size) / 2 + innerSep;
  const outer = wire / 2;
  const dx = anchor.includes('east') ? -(halfWidth + outer) : anchor.includes('west') ? halfWidth + outer : 0;
  const dy = anchor.includes('north') ? -(halfHeight + outer) : anchor.includes('south') ? halfHeight + outer : 0;
  const middle = { x: point.x + dx + shift.x, y: point.y + dy + shift.y };
  canvas.text(text.markup, middle.x, middle.y - (CAP_HEIGHT * size) / 2, {
    size, color: NOTE_INK, align: 'center', ...(role === undefined ? {} : { tag: { role, width: text.em * size } }),
  });
  canvas.hold({ left: middle.x - halfWidth, right: middle.x + halfWidth, bottom: middle.y - halfHeight, top: middle.y + halfHeight });
}

/** ピンの名前の字の大きさ (pt)。種類の `pinFont` (TeX の字の大きさの名前) から。 */
const FONT_PT: Readonly<Record<string, number>> = { '\\tiny': TEX_TEXT_PT.tiny, '\\scriptsize': TEX_TEXT_PT.script };
/**
 * 目印の `X` の幅 (pt)。**字の大きさに比例しない** — TeX は小さい字ほど字形を太く広く作る (5 pt の字は 5 pt 用の字形)。
 * TeX に余白 0 のノードで `X` を描かせて測った。右の列のピンの名前は、この幅の左端から左へ伸びる。
 */
const MARK_WIDTH: Readonly<Record<number, number>> = { [TEX_TEXT_PT.tiny]: 4.903, [TEX_TEXT_PT.script]: 5.903 };
/** 同じく `X` の高さ (pt)。 */
const MARK_HEIGHT: Readonly<Record<number, number>> = { [TEX_TEXT_PT.tiny]: 3.399, [TEX_TEXT_PT.script]: 4.783 };

/** その種類のピンの名前の字の大きさを知っているか。 */
export const hasPinFont = (type: PartType): boolean => Object.hasOwn(FONT_PT, type.pinFont ?? '\\tiny');

/**
 * ピンの名前。目印は余白 0 のノードの `X` で、
 * 差し込む字は `X` の左端から (右の列は左へ) 伸びる。上下の辺の名前は目印の点を軸に回す。
 */
export function putPinNames(canvas: Canvas, type: PartType, turn: Turn, anchorPoint: (name: string) => Vec, wire: number): void {
  const size = FONT_PT[type.pinFont ?? '\\tiny'] ?? TEX_TEXT_PT.tiny;
  const markWidth = MARK_WIDTH[size] ?? CAP_WIDTH * size;
  const markHeight = MARK_HEIGHT[size] ?? CAP_HEIGHT * size;
  (type.pinLabels ?? []).forEach((_label, index) => {
    const placed = pinNamePlace(type, turn, index);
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

/**
 * ゲートのピンの番号。目印は余白 0 のノードの `X` (`\\scriptsize`) で、
 * 左のピンの番号は `X` の左端で終わり、ほかは左端から右へ伸びる。
 */
export function putGateNumbers(
  canvas: Canvas, part: MultiTerminalPart, type: PartType, anchorPoint: (name: string) => Vec, wire: number,
): void {
  const size = TEX_TEXT_PT.script;
  const markWidth = MARK_WIDTH[size] ?? CAP_WIDTH * size;
  const markHeight = MARK_HEIGHT[size] ?? CAP_HEIGHT * size;
  const places = pinPlaces(type, part.turn);
  for (const { anchor, text } of gateNumbersOf(part).numbers) {
    const side = places.find((place) => place.anchor === anchor)?.side;
    if (side === undefined) continue;
    const put = gateNumberPlace(side);
    const pin = anchorPoint(anchor);
    const outer = wire / 2;
    const left = pin.x + put.shift.x + outer;
    // `south west` は箱の左下 (外側の余白の内)、`west` は箱の左の辺の真ん中。
    const baseline = put.anchor === 'south west' ? pin.y + put.shift.y + outer : pin.y + put.shift.y - markHeight / 2;
    canvas.text(escapeHtml(text), left, baseline, { size, color: NOTE_INK, align: side === 'left' ? 'right' : 'left' });
    canvas.hold({ left, right: left + markWidth, bottom: baseline, top: baseline + markHeight });
  }
}

/** 縦に回すか、小さくする動かし方か。 */
export const isReshaped = (move: CaptionMove): boolean => move.isUpright === true || move.scale !== undefined;

/** 真ん中寄せで置く名前を、`move` だけずらして (縦に回すときは字の真ん中を軸に) 描く。`at` は動かす前の、字の真ん中の x と基線の y、`full` はそのときの大きさ。横書きの箱は、呼ぶ側が控える。 */
export function putMoved(canvas: Canvas, text: FigureText, at: Vec, { x: dx, y: dy, isUpright, scale = 1 }: CaptionMove, full: number = TEXT_PT, role: CaptionRole = 'name'): void {
  const size = full * scale;
  // 小さくした字も、真ん中が同じ所に来る高さに置く。
  const [x, y] = [at.x + dx, at.y + dy + CAPTION_RISE * (full - size)];
  const look = { size, color: NOTE_INK, align: 'center', tag: { role, width: text.em * size } } as const;
  if (isUpright !== true) { canvas.text(text.markup, x, y, look); return; }
  const about = { x, y: y + CAPTION_RISE * size };
  canvas.text(text.markup, x, y, { ...look, rotate: 270, about });
  const [halfWidth, halfHeight] = [(CAPTION_HEIGHT * size) / 2, (text.em * size) / 2];
  canvas.hold({ left: about.x - halfWidth, right: about.x + halfWidth, bottom: about.y - halfHeight, top: about.y + halfHeight });
}

/** 縦に回すか小さくする名札と値を描き、字の箱を控える。`at` と `full` は `putMoved` と同じ。 */
export function putReshaped(canvas: Canvas, text: FigureText, at: Vec, move: CaptionMove, full: number, role: CaptionRole): void {
  putMoved(canvas, text, at, move, full, role);
  if (move.isUpright === true) return;
  const size = full * (move.scale ?? 1);
  const middle = { x: at.x + move.x, y: at.y + move.y + CAPTION_RISE * full };
  const [halfWidth, halfHeight] = [(text.em * size) / 2, (CAPTION_HEIGHT * size) / 2];
  canvas.hold({ left: middle.x - halfWidth, right: middle.x + halfWidth, bottom: middle.y - halfHeight, top: middle.y + halfHeight });
}
