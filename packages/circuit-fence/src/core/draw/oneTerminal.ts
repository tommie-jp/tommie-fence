import { NOTE_INK } from '../notes.ts';
import { plainText } from '../tex/figureText.ts';
import type { FigureText } from '../tex/figureText.ts';
import type { OneTerminalPart } from '../types.ts';
import { CAPTION_HEIGHT, CAPTION_RISE } from './canvas.ts';
import type { Box, Canvas } from './canvas.ts';
import { SMALL } from './captionMove.ts';
import type { CaptionMove } from './captionMove.ts';
import { BIPOLE_LENGTH, groundScale } from './layout.ts';
import { CAP_HEIGHT, DEG, INNER_SEP, PT_PER_CM, TEXT_PT } from './metrics.ts';
import type { Vec } from './metrics.ts';
import { drawRail } from './rail.ts';

const UNIT = BIPOLE_LENGTH * PT_PER_CM;
/** 節点 (`circ`) と端子 (`ocirc`) の丸の半径。 */
export const NODE_RADIUS = 0.04 * UNIT;

/**
 * アンテナ (circuitikz の `antenna`。TeX の図で測った)。縦の線の上に、太さ 2 倍の逆三角。
 * 線は点から太さの半分だけ左に寄る (形が `4 刻み − 線の太さの半分` から描き始める)。
 */
const ANTENNA_HEIGHT = 51.215;
const ANTENNA_HALF = 8.536;
const ANTENNA_DROP = 17.072;

function drawAntenna(canvas: Canvas, x: number, y: number, wire: number): void {
  const stem = x - wire / 2;
  const top = y + ANTENNA_HEIGHT;
  canvas.line([[stem, y], [stem, top]], wire);
  canvas.line([[stem, top], [stem + ANTENNA_HALF, top], [stem, top - ANTENNA_DROP], [stem - ANTENNA_HALF, top], [stem, top]], 2 * wire);
}

/** 真ん中寄せで置く名前を、`move` だけずらして (縦に回すときは字の真ん中を軸に) 描く。`at` は動かす前の、字の真ん中の x と基線の y。 */
function putMoved(canvas: Canvas, text: FigureText, at: Vec, { x: dx, y: dy, isUpright, isSmall }: CaptionMove): void {
  const scale = isSmall === true ? SMALL : 1;
  const size = TEXT_PT * scale;
  // 小さくした字も、真ん中が同じ所に来る高さに置く。
  const [x, y] = [at.x + dx, at.y + dy + CAPTION_RISE * (TEXT_PT - size)];
  const look = { size, color: NOTE_INK, align: 'center', tag: { role: 'name', width: text.em * size } } as const;
  if (isUpright !== true) { canvas.text(text.markup, x, y, look); return; }
  const about = { x, y: y + CAPTION_RISE * size };
  canvas.text(text.markup, x, y, { ...look, rotate: 270, about });
  const [halfWidth, halfHeight] = [(CAPTION_HEIGHT * size) / 2, (text.em * size) / 2];
  canvas.hold({ left: about.x - halfWidth, right: about.x + halfWidth, bottom: about.y - halfHeight, top: about.y + halfHeight });
}

/** 1 端子の部品 (端子・アンテナ・グラウンド・電源の印) を描く。`move` は、ほかの物に掛かった端子と電源の印の名前をずらす量。 */
export function drawOneTerminal(canvas: Canvas, part: OneTerminalPart, { x, y }: Vec, wire: number, move: CaptionMove = { x: 0, y: 0 }): void {
  if (part.type === 'port' || part.type === 'antenna') {
    // 白丸 (アンテナは線と逆三角) と、左上に添える名前 (`above left`)。
    if (part.type === 'port') canvas.circle(x, y, NODE_RADIUS, { fill: 'paper', stroke: wire, reach: NODE_RADIUS + wire / 2 });
    else drawAntenna(canvas, x, y, wire);
    const text = plainText(part.id);
    const width = text.em * TEXT_PT;
    const gap = wire / 2 + INNER_SEP;
    putMoved(canvas, text, { x: x - gap - width / 2, y: y + gap }, move);
    if (move.isUpright !== true) canvas.hold({
      left: x - wire / 2 - 2 * INNER_SEP - width + move.x, right: x - wire / 2 + move.x,
      bottom: y + wire / 2 + move.y, top: y + wire / 2 + 2 * INNER_SEP + CAP_HEIGHT * TEXT_PT + move.y,
    });
    return;
  }

  if (part.type === 'ground') {
    // 縦の線と、だんだん短くなる 3 本の横棒。線が太いと棒がくっつくので、記号ごと広げる (groundScale)。
    // 回した記号は、端子の点を軸に時計回りに回す (反転は左右を入れ替える)。
    const scale = groundScale(wire);
    const stem = 0.3 * UNIT * scale;
    const turn = -part.turn.rotate * DEG;
    const flip = part.turn.mirror ? -1 : 1;
    const put = (dx: number, dy: number): readonly [number, number] =>
      [x + flip * dx * Math.cos(turn) - dy * Math.sin(turn), y + flip * dx * Math.sin(turn) + dy * Math.cos(turn)];
    canvas.line([put(0, 0), put(0, -stem)], wire);
    [0.15, 0.1, 0.0625].forEach((half, index) => {
      const barY = -stem - index * 0.05 * UNIT * scale;
      canvas.line([put(-half * UNIT * scale, barY), put(half * UNIT * scale, barY)], 2 * wire);
    });
    // 記号の箱は、棒の外側に線の太さぶん (上は半分) 広い (実測)。
    const reach = 0.15 * UNIT * scale + wire;
    for (const [dx, dy] of [[-reach, wire / 2], [reach, wire / 2], [-reach, -stem - 0.1 * UNIT * scale - wire], [reach, -stem - 0.1 * UNIT * scale - wire]] as const) {
      const [px, py] = put(dx, dy);
      canvas.hold({ left: px, right: px, bottom: py, top: py });
    }
    return;
  }

  drawRail(canvas, part, { x, y }, wire, move);
}

/** 端子の白丸の箱。 */
export function portBody({ x, y }: Vec): Box {
  return { left: x - NODE_RADIUS, right: x + NODE_RADIUS, bottom: y - NODE_RADIUS, top: y + NODE_RADIUS };
}
