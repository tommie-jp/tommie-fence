import { slotEdges } from './board.ts';
import type { Address, Board, Point, Rect } from '../types.ts';

/** 穴の間隔。2.54 mm を 20 px として描く (breadboard と同じ。並べたとき縮尺が揃う)。 */
export const PITCH = 20;

/** 画布の縁から基板まで。行と列の名前がここに入る。 */
const OUTER_MARGIN = 14;
/** 行と列の名前の帯。**基板の上には必ず空けてある** (基板の外の注釈が使える余白)。 */
export const LABEL_GUTTER = 16;
/** 基板の縁から一番外の穴まで。実物にも縁の余白がある。 */
const BOARD_PAD = 12;
/** 題を置く帯の高さ。題が無ければ空けない。 */
const TITLE_BAND = 26;
/** 基板の外の機器を置く帯の高さと、基板との間。機器が無ければ空けない。 */
const DEVICE_BAND = 56;
const DEVICE_GAP = 26;
/** 書き出し (`- source`) の帯と、その上にあるものとの間。書かれていなければ空けない。 */
const SOURCE_GAP = 16;
/** 半田面の基板と、表の図との間。出さなければ空けない。 */
const BACK_GAP = 8;

export type LayoutOptions = {
  readonly title?: boolean;
  /** 基板の上に機器を置く帯を空けるか。 */
  readonly deviceTop?: boolean;
  readonly deviceBottom?: boolean;
  /**
   * 書き出し (`- source`) の帯の大きさ。**測るのは描画側**で、ここは置く場所を
   * 決めるだけ (字の大きさを知っているのはテーマなので、寸法は渡してもらう)。
   */
  readonly source?: { readonly width: number; readonly height: number } | null;
  /**
   * 基板を裏返して置くか (半田面)。**列だけが左右に入れ替わる** — 基板を縦軸で
   * ひっくり返すので、行はそのまま。図の形は表と同じなので、寸法は動かない。
   */
  readonly mirror?: boolean;
  /**
   * 半田面の基板を置くぶんの高さ。**基板の下、書き出しの上**に空ける
   * (2 枚の基板を並べてから、写しを最後に置く)。高さを測るのは呼ぶ側 —
   * 半田面は自分の `Layout` を持つので、その `height` をそのまま渡す。
   */
  readonly back?: { readonly height: number } | null;
  /**
   * 部品表 (`- parts`) が要る大きさ。書き出しと同じく基板の下に自分の帯を持つ。
   * 基板より広くなることがあるので、幅も見て画布を広げる。
   */
  readonly list?: { readonly width: number; readonly height: number } | null;
  /** 色の凡例が要る大きさ (白黒の図だけ)。基板のすぐ下に置く。 */
  readonly legend?: { readonly width: number; readonly height: number } | null;
  /** LED の状態の凡例が要る大きさ (`led=` か `blink=` を書いた図だけ)。色の凡例の下、部品表の上に置く。 */
  readonly ledLegend?: { readonly width: number; readonly height: number } | null;
  /**
   * 穴の名前を右と下にも出すか。**出す辺には余白が要る** — 基板の寸法だけで
   * 画布を決めると、右と下の名前が画布の外へ出て黙って切れる。
   */
  readonly labelRight?: boolean;
  readonly labelBottom?: boolean;
  /**
   * 番地で置いた機器と USB コネクタが、基板の上と下へはみ出す高さ。**帯とは別に空ける** —
   * 空けないと、上は題に、下は書き出しや半田面に重なる。
   * 基板からの距離は番地で決まっていて、基板がどこに来ても変わらないので、
   * 一度測った値をそのまま渡してよい。
   */
  readonly deviceAbove?: number;
  readonly deviceBelow?: number;
  /**
   * そのうち USB コネクタが**基板のすぐ外**に要る高さ。機器の帯はこの外側へ置く —
   * 帯は基板のすぐ上 (下) に置くので、そのままだと張り出したコネクタと重なる。
   * 空ける量そのものは `deviceAbove` / `deviceBelow` に含めて渡す (大きいほう)。
   */
  readonly partsAbove?: number;
  readonly partsBelow?: number;
  /**
   * 部品が基板の**左右の縁**から張り出す幅 (1 列のヘッダに載ったモジュールの胴)。
   * 左は基板をそのぶん右へずらし、右は画布をそのぶん広げる (上下の `partsAbove` と同じ考え)。
   */
  readonly partsLeft?: number;
  readonly partsRight?: number;
  /** 上の帯の上と下の帯の下に足す余白 (機器の口から帯の外へ出る USB ケーブルのぶん。52 の docs/157)。 */
  readonly marginTop?: number;
  readonly marginBottom?: number;
  /** 機器の帯の高さ (実寸で描く姿のある機器のため。52 の docs/157)。既定の高さより低くはしない。 */
  readonly deviceTopHeight?: number;
  readonly deviceBottomHeight?: number;
};

/** 基板の外の機器を並べる帯。 */
export type Band = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type Layout = {
  readonly pitch: number;
  readonly width: number;
  readonly height: number;
  /** 基板そのものの矩形。穴はこの内側に並ぶ。 */
  readonly board: Rect;
  /** 題のベースライン。題が無ければ基板の上端と同じで、誰も使わない。 */
  readonly titleBaseline: number;
  /** 基板の外の機器を置く帯。空けていなければ null。 */
  readonly deviceBands: { readonly top: Band | null; readonly bottom: Band | null };
  /** 色の凡例を出す帯。凡例が無ければ null。 */
  readonly legendBand: Band | null;
  /** LED の状態の凡例を出す帯。無ければ null。 */
  readonly ledLegendBand: Band | null;
  /** 部品表を出す帯。部品表が無ければ null。 */
  readonly listBand: Band | null;
  /** フェンスの中身を書き出す帯。書き出しが無ければ null。 */
  readonly sourceBand: Band | null;
  /** 半田面の基板を置く上端 (この分だけ下へずらして描く)。出さなければ null。 */
  readonly backTop: number | null;
  colX(col: number): number;
  rowY(row: number): number;
  point(address: Address): Point;
};

/**
 * 番地を画布の座標に落とす。**格子は一様**で、ブレッドボードの `ravineY`
 * (溝) や `lanes` (配線レーン) にあたるものは無い。
 * ユニバーサル基板には溝も電源レールも無く、穴はどこも同じ間隔で並ぶ。
 *
 * **描くのは部品面の 1 枚だけ。** 実物には半田面もあるが、想定している
 * 使い方 (自分で決めた配置で組み、その図を手順書にする) で見るのは部品面。
 * 半田面を足すなら x を反転した写像で足せるので、ここの形は変わらない。
 */
export function createLayout(board: Board, options: LayoutOptions = {}): Layout {
  const titleBand = options.title === true ? TITLE_BAND : 0;
  const topHeight = Math.max(DEVICE_BAND, options.deviceTopHeight ?? 0);
  const bottomHeight = Math.max(DEVICE_BAND, options.deviceBottomHeight ?? 0);
  const topBand = options.deviceTop === true ? topHeight + DEVICE_GAP : 0;
  const bottomBand = options.deviceBottom === true ? bottomHeight + DEVICE_GAP : 0;
  const source = options.source ?? null;
  const list = options.list ?? null;
  const legend = options.legend ?? null;
  const ledLegend = options.ledLegend ?? null;
  const back = options.back ?? null;
  const deviceAbove = Math.max(0, options.deviceAbove ?? 0);
  const deviceBelow = Math.max(0, options.deviceBelow ?? 0);
  const partsAbove = Math.min(deviceAbove, Math.max(0, options.partsAbove ?? 0));
  const partsBelow = Math.min(deviceBelow, Math.max(0, options.partsBelow ?? 0));
  const partsLeft = Math.max(0, options.partsLeft ?? 0);
  const partsRight = Math.max(0, options.partsRight ?? 0);
  const boardX = OUTER_MARGIN + LABEL_GUTTER + partsLeft;
  const marginTop = Math.max(0, options.marginTop ?? 0);
  const marginBottom = Math.max(0, options.marginBottom ?? 0);
  const boardY = OUTER_MARGIN + LABEL_GUTTER + titleBand + marginTop + topBand + deviceAbove;

  // **銅箔を並べる辺は、縁を 1 ピッチぶん広げる。** 銅箔は穴ではないので、
  // 穴と同じ間隔だけ離して置く — 詰めると穴の列の続きに見えて、挿せると読める。
  const edges = slotEdges(board);
  const slotX = edges === 'sides' ? PITCH : 0;
  const slotY = edges === 'ends' ? PITCH : 0;
  const boardWidth = (BOARD_PAD + slotX) * 2 + (board.cols - 1) * PITCH;
  const boardHeight = (BOARD_PAD + slotY) * 2 + (board.rows - 1) * PITCH;

  // 裏返すと 1 列目が右端に来る。**穴の並びだけを写す**ので、字は裏返さない
  // (鏡文字は読めない。実物の裏面もシルクは無いか、読めるように刷ってある)。
  const mirror = options.mirror === true;
  const colX = (col: number): number =>
    boardX + BOARD_PAD + slotX + (mirror ? board.cols - col : col - 1) * PITCH;
  const rowY = (row: number): number => boardY + BOARD_PAD + slotY + (row - 1) * PITCH;

  // **書き出しは基板より広くなることがある。** 基板が細いフェンス (`4x30` など) で
  // 基板幅に切ると書き出しが `…` だらけになり、写して動かすという値打ちが消える。
  // 切るのではなく画布のほうを広げる。
  const labelRight = options.labelRight === true ? LABEL_GUTTER : 0;
  const labelBottom = options.labelBottom === true ? LABEL_GUTTER : 0;
  const bandWidth = Math.max(
    boardWidth + Math.max(labelRight, partsRight), source?.width ?? 0, list?.width ?? 0, legend?.width ?? 0, ledLegend?.width ?? 0,
  );
  // 縦の積み方: 題 → 上の機器 → 基板 → 下の機器 → 半田面 → 色の凡例 → LED の凡例 → 部品表 → 書き出し。
  // **凡例は図のすぐ下。** 線の型を引き当てるための表なので、図から目を離す
  // 距離が短いほどよい (部品表と書き出しは図を見終わってから読むもの)。
  // **基板 2 枚を続けて置く** — 間に写しが挟まると、表と裏が別の図に見える。
  // **部品表は書き出しより上**。写しは「同じ図をもう一度出す」ためのもので
  // 図そのものの続きではないので、いちばん下に置く。
  const backTop = boardY + boardHeight + labelBottom + bottomBand + deviceBelow + marginBottom + BACK_GAP;
  const backBand = back === null ? 0 : BACK_GAP + back.height;
  const belowBoard = boardY + boardHeight + labelBottom + bottomBand + deviceBelow + marginBottom + backBand;
  const legendTop = belowBoard + SOURCE_GAP;
  const legendBand = legend === null ? 0 : SOURCE_GAP + legend.height;
  const ledLegendTop = belowBoard + legendBand + SOURCE_GAP;
  const ledLegendBand = ledLegend === null ? 0 : SOURCE_GAP + ledLegend.height;
  const listTop = belowBoard + legendBand + ledLegendBand + SOURCE_GAP;
  const listBand = list === null ? 0 : SOURCE_GAP + list.height;
  const sourceTop = belowBoard + legendBand + ledLegendBand + listBand + SOURCE_GAP;

  return {
    pitch: PITCH,
    width: boardX + bandWidth + OUTER_MARGIN,
    height: belowBoard + legendBand + ledLegendBand + listBand
      + (source === null ? 0 : SOURCE_GAP + source.height) + OUTER_MARGIN,
    board: { x: boardX, y: boardY, width: boardWidth, height: boardHeight },
    titleBaseline: OUTER_MARGIN + titleBand - 6,
    deviceBands: {
      top: options.deviceTop === true
        ? { x: boardX, y: boardY - partsAbove - topBand, width: boardWidth, height: topHeight }
        : null,
      bottom: options.deviceBottom === true
        ? { x: boardX, y: boardY + boardHeight + partsBelow + DEVICE_GAP, width: boardWidth, height: bottomHeight }
        : null,
    },
    legendBand: legend === null
      ? null
      : { x: boardX, y: legendTop, width: bandWidth, height: legend.height },
    ledLegendBand: ledLegend === null
      ? null
      : { x: boardX, y: ledLegendTop, width: bandWidth, height: ledLegend.height },
    listBand: list === null
      ? null
      : { x: boardX, y: listTop, width: bandWidth, height: list.height },
    sourceBand: source === null
      ? null
      : { x: boardX, y: sourceTop, width: bandWidth, height: source.height },
    backTop: back === null ? null : backTop,
    colX,
    rowY,
    // **交点の間も指せる** (`rows` / `cols` は 1 升に対する端数)。格子は一様なので
    // ピッチを掛けるだけ。書けるのは注釈だけで、ピンは交点そのものを指す。
    point: (address) => ({
      x: colX(address.col) + (address.cols ?? 0) * PITCH,
      y: rowY(address.row) + (address.rows ?? 0) * PITCH,
    }),
  };
}
