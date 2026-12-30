import { element, num, plainLayer } from 'fence-kit';
import type { Lang, LayerMark } from 'fence-kit';
import { createLayout } from '../model/layout.ts';
import { renderBoard } from './board.ts';
import { renderParts } from './parts.ts';
import { renderSlots } from './slots.ts';
import { renderJoints } from './joints.ts';
import { textLabels } from './textLabels.ts';
import { renderTitle } from './title.ts';
import { renderWires, wireObstacle } from './wires.ts';
import { crossingPoints } from './crossings.ts';
import type { Layout } from '../model/layout.ts';
import type { Address, Board, PlacedPart, RoutedWire } from '../types.ts';
import type { ResolvedLabels, Theme } from './theme.ts';

/**
 * 半田面 (裏返した基板)。**表の図の下に、もう 1 枚**置く。
 *
 * ユニバーサル基板は配線を裏で半田付けするので、手を動かすときに見るのは
 * こちら側になる。表の図を裏から見るには左右が入れ替わるが、**頭の中で
 * 裏返すのは間違えやすい** — 1 番ピンの側を取り違えると、直すのに全部剥がす
 * ことになる。だから図のほうを裏返して出す。
 *
 * 描くのは**基板・穴・縁の銅箔・配線・部品**だけ。部品は基板の向こう側にあって実際には
 * 見えないが、**どのランドがどの部品のピンか**が分からないと半田付けできない
 * ので、透かした形で置く。基板の外の機器と注釈は表の図の話なので持ち込まない。
 *
 * **字は裏返さない。** 図ごと鏡にすると番地も題も読めなくなる。
 * 入れ替わるのは穴の並び (列) だけ (`createLayout` の `mirror`)。
 */

/**
 * 基板の向こう側にある部品の濃さ。**手前の配線と半田点を邪魔しない**まで薄くし、
 * それでもどのランドがどの部品のピンかは読める濃さに置く。
 */
const GHOST = 0.35;

/** 見出し (日本語)。表の図と取り違えると、部品の左右が入れ替わったまま組むことになる。言語ごとの綴りは `textLabels`。 */
export const BACK_CAPTION = '半田面 (裏返した基板)';

/**
 * 半田面の基板を置くための寸法。表と同じ形なので、大きさも同じ。
 * **基板の上下へ張り出す部品のぶんも表と同じだけ空ける** — 裏返すのは左右だけなので、
 * 上の縁から出たコネクタは裏でも上の縁から出る。
 */
export const backSideLayout = (
  board: Board,
  labels: ResolvedLabels,
  overhang: { readonly above: number; readonly below: number } = { above: 0, below: 0 },
): Layout =>
  createLayout(board, {
    mirror: true,
    title: true,
    labelRight: labels.sides.includes('right'),
    labelBottom: labels.sides.includes('bottom'),
    deviceAbove: overhang.above,
    deviceBelow: overhang.below,
  });

export function renderBackSide(
  board: Board,
  layout: Layout,
  content: {
    readonly wires: readonly RoutedWire[];
    readonly parts: readonly PlacedPart[];
    readonly soldered: readonly Address[];
  },
  theme: Theme,
  labels: ResolvedLabels,
  top: number,
  lang: Lang = 'ja',
  mark: LayerMark = plainLayer,
): string {
  // **重ね順は手前から、半田点 → 配線 → 部品。** 半田面で手を動かすときに見るのは
  // 半田付けする穴と、そこを渡るジャンパで、部品は基板の向こう側にある。
  // 部品は薄く敷いて「どのランドがどの部品のピンか」だけを伝える。
  const body = renderTitle(textLabels(lang).backCaption, layout, theme)
    + mark('board', renderBoard(board, layout, theme, labels)
    // 縁の銅箔は基板そのものの持ち物なので、**裏返しても同じ場所にある**。
    + renderSlots(board, layout, theme))
    + mark('part', element('g', { opacity: GHOST }, renderParts(content.parts, layout, theme, false, [], content.wires.map((wire) => wireObstacle(layout.point(wire.from), layout.point(wire.to))), undefined, lang)))
    // 跨ぎは**この面の座標で数え直す** — 基板を裏返すと列の並びが逆になるので、
    // 表と同じ番号のままでは弧が別の場所に出る。
    + mark('wire', renderWires(content.wires, layout, theme, crossingPoints(content.wires.map((wire) => ({
      from: layout.point(wire.from), to: layout.point(wire.to),
    })))))
    // **半田付けするのはこちらの面**。表と同じ穴が埋まり、いちばん手前に来る。
    + mark('joint', renderJoints(content.soldered, layout, theme));

  return element('g', { transform: `translate(0 ${num(top)})` }, body);
}
