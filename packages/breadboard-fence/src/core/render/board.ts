import type { Layout } from '../model/layout.ts';
import { HOLE_ROWS } from '../types.ts';
import type { Board, HoleRow, Point, RailRow, Rect } from '../types.ts';
import type { Palette, RenderTheme } from './theme.ts';
import { BOARD_HALO_OPACITY, BOARD_INK_OPACITY, TEXT_HALO_WIDTH, element, num, svgText } from './svg.ts';

const STRIPE_GAP = 10;
const LABEL_INSET = 11;

// ボードの印字。穴の粒と紛れないよう、実物のシルク印刷より大きく太くする。
const RAIL_FONT = 17;
const ROW_FONT = 13;
const COLUMN_FONT = 11.5;
const LABEL_WEIGHT = 700;

const railColor = (rail: RailRow, palette: Palette): string =>
  rail.startsWith('+') ? palette.positive : palette.negative;

/** ブレッドボード本体 (基板・溝・電源レール・全部の穴・行番号) を描く。 */
export function renderBoard(
  board: Board,
  layout: Layout,
  theme: RenderTheme,
  // **名札が乗る所には印字しない** (`captions.ts` が数えた帯)。基板の印字は
  // 縁取りで消しきれず、字の隙間から欠けた数字が覗いて汚れて見える
  // (実機で `TH1 10k` の間に `5` の欠片が出ていた)。番号は 5 列おきに
  // 何度も出るので、1 つ伏せても数えられなくならない。
  covered: readonly Rect[] = [],
  // **名札の字の下には穴を描かない。** 字の縁取りは字の形にしか穴を消せないので、
  // 字の隙間と基準線の下から穴の欠片が覗き、ピンの目盛りのような印が字に付く
  // (実機で `R1 1k` の下に `ˌ ˌ` が出ていた)。穴を丸ごと描かなければ欠片は出ない。
  // 配線は穴の後に描くので、名札の下を通る線は隠れない。
  lettered: readonly Rect[] = [],
): string {
  // **継いだ基板 (`board: stack:`) は枚ごとに 1 枚ずつ描く** — 縁を接して並ぶので、
  // 枚の外形の縁がそのまま継ぎ目になる (52 の docs/159)。
  return layout.tiers
    .map((rect, index) => renderTier(board, layout, theme, rect, index + 1, covered, lettered))
    .join('\n');
}

/** 基板 1 枚 (枚の外形・溝・レール・穴・印字)。 */
function renderTier(
  board: Board,
  layout: Layout,
  theme: RenderTheme,
  rect: Rect,
  tier: number,
  covered: readonly Rect[],
  lettered: readonly Rect[],
): string {
  const { palette, metrics } = theme;
  const { x, y, width, height } = rect;
  const left = layout.colX(1);
  const right = layout.colX(board.columns);
  const font = (size: number): string => num(size * metrics.boardTextScale);
  const rowY = (row: HoleRow | RailRow): number => layout.rowY(row, tier);
  const ravineY = layout.ravines[tier - 1] ?? layout.ravineY;

  const parts: string[] = [
    element('rect', { x: num(x), y: num(y), width: num(width), height: num(height), rx: 7, fill: palette.plate, stroke: palette.plateEdge }),
    element('rect', { x: num(x), y: num(ravineY - 6), width: num(width), height: 12, fill: palette.ravine }),
  ];

  // レールを外した基板では縞も ± の印字もレールの穴も無い。
  const rails = board.rails ?? [];

  rails.forEach((rail, index) => {
    const color = railColor(rail, palette);
    // 色の線は上下のペアを挟むように、ペアの 1 本目の上・2 本目の下に引く。
    const stripeY = rowY(rail) + (index % 2 === 0 ? -STRIPE_GAP : STRIPE_GAP);
    parts.push(
      element('line', {
        x1: num(left - 10), y1: num(stripeY), x2: num(right + 10), y2: num(stripeY),
        stroke: color, 'stroke-width': 1.6,
      }),
    );
    for (const labelX of [x + LABEL_INSET, x + width - LABEL_INSET]) {
      parts.push(
        svgText(labelX, rowY(rail) + 6, rail.startsWith('+') ? '+' : '−', {
          'font-size': font(RAIL_FONT),
          'font-weight': LABEL_WEIGHT,
          fill: color,
        }),
      );
    }
  });

  for (const row of [...rails, ...HOLE_ROWS]) {
    for (let col = 1; col <= board.columns; col += 1) {
      const square = {
        x: layout.colX(col) - metrics.holeSize / 2,
        y: rowY(row) - metrics.holeSize / 2,
        width: metrics.holeSize,
        height: metrics.holeSize,
      };
      if (lettered.some((band) => hides(band, square))) continue;
      parts.push(
        element('rect', {
          x: num(layout.colX(col) - metrics.holeSize / 2),
          y: num(rowY(row) - metrics.holeSize / 2),
          width: num(metrics.holeSize), height: num(metrics.holeSize), rx: 1, fill: palette.hole,
          // 暗い基板では塗りだけでは穴が読めないので、明るい縁で立たせる。
          stroke: palette.holeEdge ?? undefined,
        }),
      );
    }
  }

  const letter = (row: HoleRow): string => (board.letters === 'upper' ? row.toUpperCase() : row);
  for (const row of HOLE_ROWS) {
    for (const labelX of [x + LABEL_INSET, x + width - LABEL_INSET]) {
      parts.push(
        svgText(labelX, rowY(row) + 4.5, letter(row), {
          'font-size': font(ROW_FONT),
          'font-weight': LABEL_WEIGHT,
          fill: palette.label,
        }),
      );
    }
  }

  parts.push(...columnNumbers(board, layout, theme, tier).filter(({ spot }) => !covered.some((band) => hides(band, spot))).map(({ svg }) => svg));

  return parts.join('\n');
}

/** 列番号 1 つ。`spot` は字の占める所。 */
type ColumnNumber = { readonly spot: Rect; readonly svg: string };

/** 基板 1 枚の列番号 (a 行の上と j 行の下)。 */
function columnNumbers(board: Board, layout: Layout, theme: RenderTheme, tier: number, veiled = false): ColumnNumber[] {
  const { palette, metrics } = theme;
  const numbers: ColumnNumber[] = [];
  for (let col = 1; col <= board.columns; col += 1) {
    if (board.numbers === 'every-5' && col !== 1 && col % 5 !== 0) continue;
    const options = {
      'font-size': num(COLUMN_FONT * metrics.boardTextScale),
      'font-weight': LABEL_WEIGHT,
      fill: palette.label,
      // 配線がレーンを通るので、番号が読めるように地の色で縁取る。
      halo: palette.plate,
      haloWidth: TEXT_HALO_WIDTH * metrics.boardTextScale,
      // 幕の上では縁取らない (縁取りが透けた線を消す)。字は濃く刷る。
      haloOpacity: veiled ? 0 : BOARD_HALO_OPACITY, inkOpacity: veiled ? 1 : BOARD_INK_OPACITY,
    };
    const width = String(col).length * COLUMN_FONT * metrics.boardTextScale * 0.6;
    for (const y of [layout.rowY('a', tier) - 12, layout.rowY('j', tier) + 17]) {
      const spot = { x: layout.colX(col) - width / 2, y: y - COLUMN_FONT * metrics.boardTextScale, width, height: COLUMN_FONT * metrics.boardTextScale * 1.2 };
      numbers.push({ spot, svg: svgText(layout.colX(col), y, String(col), options) });
    }
  }
  return numbers;
}

/**
 * 線の下に隠れた列番号を、**線の上に刷り直す**。レールから a 行へ下ろす線は列番号の帯を
 * 縦に横切るので、5 の倍数の列に挿すと番号が線の下に消えて、列を数えられなくなっていた。
 * 基板の色の幕を敷いてから刷る。**幕は少し透かす** — 塗りつぶすと、線がそこで切れて見えて
 * つながりを読み違える。透けた線が番号の後ろを通っているのが見えればよい。
 * 線が番号の端に触れるだけなら触らない (読めるうえ、刷り直すと線のほうが欠ける)。
 */
export function renderHiddenColumnNumbers(
  board: Board, layout: Layout, theme: RenderTheme, covered: readonly Rect[], wires: readonly (readonly Point[])[],
): string {
  const half = theme.metrics.wireWidth / 2;
  const bands = wires.flatMap((points) => points.slice(1).flatMap((to, index) => {
    const from = points[index];
    return from === undefined ? [] : [{
      x: Math.min(from.x, to.x) - half, y: Math.min(from.y, to.y) - half,
      width: Math.abs(from.x - to.x) + 2 * half, height: Math.abs(from.y - to.y) + 2 * half,
    }];
  }));
  return layout.tiers
    .flatMap((_, index) => columnNumbers(board, layout, theme, index + 1, true))
    .filter(({ spot }) => !covered.some((band) => hides(band, spot)) && bands.some((band) => hides(band, middleOf(spot))))
    .map(({ spot, svg }) => element('rect', {
      x: num(spot.x - 1), y: num(spot.y), width: num(spot.width + 2), height: num(spot.height), rx: 2, fill: theme.palette.plate, 'fill-opacity': VEIL_OPACITY,
    }) + svg)
    .join('\n');
}

/** 線の上に刷り直す番号の下に敷く幕の濃さ。 */
const VEIL_OPACITY = 0.72;

/** 番号の中ほど (左右の 3 割ずつを除いた所)。ここを線が通ると番号が読めない。 */
const middleOf = (spot: Rect): Rect => ({ ...spot, x: spot.x + spot.width * 0.3, width: spot.width * 0.4 });

/** 2 つの矩形が重なっているか (基板の印字を伏せるかどうかの判定)。 */
const hides = (a: Rect, b: Rect): boolean =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0
  && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;
