import { NOTE_INK } from '../notes.ts';
import type { Turn } from '../parts.ts';
import type { FigureText } from '../tex/figureText.ts';
import type { Canvas } from './canvas.ts';
import { CAP_HEIGHT, DEG, INNER_SEP } from './metrics.ts';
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
 * 箱は字の幅と `X` の高さに、余白 (3.333 pt) を足した物。外側の余白は線の太さの半分。
 */
export function putNode(canvas: Canvas, text: FigureText, size: number, point: Vec, anchor: string, wire: number, shift: Vec = { x: 0, y: 0 }): void {
  const halfWidth = (text.em * size) / 2 + INNER_SEP;
  const halfHeight = (CAP_HEIGHT * size) / 2 + INNER_SEP;
  const outer = wire / 2;
  const dx = anchor.includes('east') ? -(halfWidth + outer) : anchor.includes('west') ? halfWidth + outer : 0;
  const dy = anchor.includes('north') ? -(halfHeight + outer) : anchor.includes('south') ? halfHeight + outer : 0;
  const middle = { x: point.x + dx + shift.x, y: point.y + dy + shift.y };
  canvas.text(text.markup, middle.x, middle.y - (CAP_HEIGHT * size) / 2, { size, color: NOTE_INK, align: 'center' });
  canvas.hold({ left: middle.x - halfWidth, right: middle.x + halfWidth, bottom: middle.y - halfHeight, top: middle.y + halfHeight });
}
