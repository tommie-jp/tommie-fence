import { NOTE_INK } from '../notes.ts';
import { plainText, supplyText } from '../tex/figureText.ts';
import type { OneTerminalPart } from '../types.ts';
import type { Box, Canvas } from './canvas.ts';
import { BIPOLE_LENGTH } from './layout.ts';
import { CAP_HEIGHT, INNER_SEP, PT_PER_CM, TEXT_PT } from './metrics.ts';
import type { Vec } from './metrics.ts';
import type { CaptionMove } from './captionMove.ts';
import { isReshaped, putReshaped } from './place.ts';

const UNIT = BIPOLE_LENGTH * PT_PER_CM;

/**
 * 電源レールの印。`vcc` は上向きの矢とその上の字 (書いた電圧か ID)、`vee` はそれを上下に返した形 (circuitikz の形がそうなっている)。
 * 横に倒したとき (`r90` `r270`) も**字は倒さず**、矢の先に置く。
 */
export function drawRail(canvas: Canvas, part: OneTerminalPart, { x, y }: Vec, wire: number, move: CaptionMove = { x: 0, y: 0 }): void {
  const up = part.type === 'vee' ? -1 : 1;
  const stem = 0.3 * UNIT;
  const text = part.supply === undefined ? plainText(part.id) : supplyText(part.supply);
  const cap = CAP_HEIGHT * TEXT_PT;
  // 字の箱は字の幅だけ (余白なし)。外の縁は字の高さの 1.5 倍まで (実測)。
  const width = text.em * TEXT_PT;
  const half = width / 2;
  const look = { size: TEXT_PT, color: NOTE_INK, tag: { role: 'name', width } } as const;

  if (part.turn.rotate !== 0) {
    // 時計回りに 90 度回した上向きの矢は右を向く。
    const side = (part.turn.rotate === 90 ? 1 : -1) * up;
    const tip = x + side * stem;
    canvas.line([[x + side * 0.16 * UNIT, y - 0.1 * UNIT], [tip, y], [x + side * 0.16 * UNIT, y + 0.1 * UNIT]], 2 * wire);
    canvas.line([[x, y], [tip, y]], wire);
    const near = tip + side * INNER_SEP;
    if (isReshaped(move)) { putReshaped(canvas, text, { x: near + side * half, y: y - cap / 2 }, move, TEXT_PT, 'name'); return; }
    canvas.text(text.markup, near + move.x, y - cap / 2 + move.y, { ...look, align: side === 1 ? 'left' : 'right' });
    canvas.hold({ left: Math.min(x, near + side * width) + move.x, right: Math.max(x, near + side * width) + move.x, bottom: y - cap + move.y, top: y + cap + move.y });
    return;
  }

  canvas.line([[x - 0.1 * UNIT, y + up * 0.16 * UNIT], [x, y + up * stem], [x + 0.1 * UNIT, y + up * 0.16 * UNIT]], 2 * wire);
  canvas.line([[x, y], [x, y + up * stem]], wire);
  const baseline = up === 1 ? y + stem + cap : y - stem - 2 * cap;
  if (isReshaped(move)) { putReshaped(canvas, text, { x, y: baseline }, move, TEXT_PT, 'name'); return; }
  canvas.text(text.markup, x + move.x, baseline + move.y, { ...look, align: 'center' });
  // 記号と名前で 1 つの箱 (実測)。名前を動かしたら、箱ごとずらす (記号の外枠は、線が数える)。
  const [low, high] = up === 1 ? [y, baseline + 1.5 * cap] : [baseline - 0.5 * cap, y];
  canvas.hold({ left: x - half + move.x, right: x + half + move.x, bottom: low + move.y, top: high + move.y });
}

/** 印の矢と縦線の箱。名前の逃がし先は、このまわりから選ぶ。 */
export function railBody(part: OneTerminalPart, { x, y }: Vec): Box {
  const [long, wide] = [0.3 * UNIT, 0.1 * UNIT];
  const way = part.type === 'vee' ? -1 : 1;
  if (part.turn.rotate === 0) return { left: x - wide, right: x + wide, bottom: Math.min(y, y + way * long), top: Math.max(y, y + way * long) };
  const tip = x + (part.turn.rotate === 90 ? 1 : -1) * way * long;
  return { left: Math.min(x, tip), right: Math.max(x, tip), bottom: y - wide, top: y + wide };
}
