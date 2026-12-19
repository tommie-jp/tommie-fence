import { isFullWidth } from '../notes.ts';
import type { PartType, Turn } from '../parts.ts';
import type { MultiTerminalPart } from '../types.ts';

/**
 * 回った先で**下に来るアンカー**。型番はここに `anchor=north` で掛ける。
 *
 * 字そのものは別ノードなので立ったままだが、掛け先のアンカーは記号と一緒に
 * 回る (実機で確認。`.south` のままだと `r90` で型番が左へ回った)。
 */
const UNDER: Readonly<Record<number, string>> = {
  0: 'south', 90: 'east', 180: 'north', 270: 'west',
};

/** 左右反転は東と西を入れ替える (南北はそのまま)。 */
const FLIPPED: Readonly<Record<string, string>> = { east: 'west', west: 'east' };

export function underAnchor(turn: Turn): string {
  const anchor = UNDER[turn.rotate] ?? 'south';
  return turn.mirror ? (FLIPPED[anchor] ?? anchor) : anchor;
}

/** 型番がこれより長い (字) と、記号の下の真ん中に置いた字が、下へ出る線に掛かる。 */
const STEM_CLEAR_CHARS = 4;

/** 半角を 1、全角 (日本語) を 2 と数えた字の長さ。 */
const columnsOf = (text: string): number =>
  [...text].reduce((sum, char) => sum + (isFullWidth(char) ? 2 : 1), 0);

/**
 * トランジスタ・FET の型番を、**下へ出る線の手前で止める**置き場。
 *
 * 上下のピン (コレクタとエミッタ) は記号の縁の同じ縦線の上にある。型番を記号の下の
 * 真ん中に置くと、`2SC1815` ほどの長さで字の端が下の線に掛かって読めなくなる。
 * 線の x に字の端をそろえ、ベースの側へ伸ばす (ベースの線は記号の真ん中の高さで、下は空いている)。
 * 横に倒した部品は下にピンが無いか、あってもベースなので、今までどおり真ん中に置く。
 */
export function besideStem(
  part: MultiTerminalPart, type: PartType | null, name: string,
): { readonly anchor: string; readonly at: string } | null {
  const place = besideStemPlace(part, type);
  return place === null ? null : { anchor: place.anchor, at: `${name}.${place.under} -| ${name}.${place.stem}` };
}

/**
 * `besideStem` の置き場を、アンカーの名前で返す。点は「`under` の高さで、`stem` の横の位置」
 * (TikZ の `-|`)。自前で描く道 (draw/) が同じ所に字を置くのに使う。
 */
export function besideStemPlace(
  part: MultiTerminalPart, type: PartType | null,
): { readonly anchor: string; readonly under: string; readonly stem: string } | null {
  if (type?.pinSide === undefined || part.value === null || columnsOf(part.value) <= STEM_CLEAR_CHARS) return null;
  if (part.turn.rotate !== 0 && part.turn.rotate !== 180) return null;
  const sides = Object.entries(type.pinSide);
  const stem = sides.find(([, side]) => side === (part.turn.rotate === 0 ? 'bottom' : 'top'))?.[0];
  const isTransistor = sides.length === 3 && stem !== undefined
    && (['left', 'top', 'bottom'] as const).every((side) => sides.some(([, at]) => at === side));
  if (!isTransistor) return null;
  // 記号の右にある縦線は、反転か半回転で左へ、両方で右へ戻る。
  const stemOnRight = part.turn.mirror === (part.turn.rotate === 180);
  return { anchor: stemOnRight ? 'north east' : 'north west', under: underAnchor(part.turn), stem };
}
