import { element, lookupBoardPart, num, onboardBounds, placeOnboard } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { parseAddress } from '../model/address.ts';
import { isOnBoard } from '../model/board.ts';
import type { Band, Layout } from '../model/layout.ts';
import { bodyRect } from '../placement/geometry.ts';
import type { Board, FenceError, PlacedPart, Rect, ViewSpec } from '../types.ts';
import type { PlacedDevice } from './devices.ts';
import type { Theme } from './theme.ts';

/*
 * 図の一部だけを描く `view:` (52 の docs/191。breadboard と同じ決め)。**書くのは囲みたい物の名前で、矩形の座標ではない**。
 * 並べた物を全部囲む矩形に余白を足し、その範囲だけを大きくして描く。切るのは絵だけで、ネットリストと検査は図の全体に掛ける。
 */

/** 囲んだ物の外に空ける余白と、穴 1 つが占める大きさ (ピッチ)。 */
const MARGIN = 1;
const HOLE = 1;
/** ボードに載った部品の名前の字の大きさの比 (`render/parts.ts` の `CHIP_SCALE` と同じ)。 */
const CHIP_SCALE = 1;

export type ViewContext = {
  readonly parts: readonly PlacedPart[];
  readonly devices: readonly PlacedDevice[];
  readonly board: Board;
  readonly layout: Layout;
  /** 描いた名札の帯 (部品の名前 → 帯)。部品を囲むとき、名札まで入れる。 */
  readonly captions: readonly { readonly owner: string; readonly box: Rect }[];
};

type Found = { readonly ok: true; readonly rect: Rect } | { readonly ok: false; readonly message: string };
const found = (rect: Rect): Found => ({ ok: true, rect });
const refuse = (message: string): Found => ({ ok: false, message });

const around = (point: { readonly x: number; readonly y: number }, pitch: number): Rect =>
  ({ x: point.x - (HOLE * pitch) / 2, y: point.y - (HOLE * pitch) / 2, width: HOLE * pitch, height: HOLE * pitch });

function union(rects: readonly Rect[]): Rect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  return {
    x: left, y: top,
    width: Math.max(...rects.map((rect) => rect.x + rect.width)) - left,
    height: Math.max(...rects.map((rect) => rect.y + rect.height)) - top,
  };
}

/** 回した胴を囲む、軸に沿った矩形。 */
function bodyBox(part: PlacedPart, layout: Layout): Rect | null {
  const body = bodyRect(part, layout);
  if (body === null) return null;
  const [cos, sin] = [Math.abs(Math.cos(body.angle)), Math.abs(Math.sin(body.angle))];
  const width = body.width * cos + body.height * sin;
  const height = body.width * sin + body.height * cos;
  return { x: body.cx - width / 2, y: body.cy - height / 2, width, height };
}

const idsOf = (context: ViewContext): string =>
  [...context.parts.map((one) => one.id), ...context.devices.map((one) => one.device.id)].join(' ');

/** `U1.LED` `U1.IO15` `U1.3` — 部品に載った物かピン。 */
function findInPart(id: string, name: string, context: ViewContext): Found {
  const { parts, layout } = context;
  const part = parts.find((one) => one.id === id);
  if (part === undefined) return refuse(`${safeToken(id)} という部品はありません (書ける部品は ${idsOf(context)})`);
  const definition = lookupBoardPart(part.type);
  const onboard = (definition?.onboard ?? []).map((one) => one.name);
  const known = onboard.find((one) => one.toUpperCase() === name.toUpperCase());
  const points = part.pins.map((pin) => layout.point(pin.address));
  if (known !== undefined) {
    const placed = placeOnboard(points, 0, definition, layout.pitch, part.onboard ?? null, part.leds ?? null)
      .find((one) => one.name === known);
    return placed === undefined
      ? refuse(`${safeToken(id)}.${known} は図に描いていません (部品の行の onboard= に ${known} を足します)`)
      : found(onboardBounds(placed, layout.pitch, CHIP_SCALE));
  }
  // ピンは、ボードならピンの名前 (`IO15`)、どの部品でも番号 (`3` = 3 本め)。
  const byName = (definition?.pins ?? []).indexOf(name);
  const index = byName >= 0 ? byName : /^[1-9]\d*$/.test(name) ? Number(name) - 1 : -1;
  const point = points[index];
  if (point !== undefined) return found(around(point, layout.pitch));
  const choices = onboard.length === 0 ? '' : `ボードに載った部品は ${onboard.join(' ')}。`;
  return refuse(`${safeToken(id)} に ${safeToken(name)} という物はありません。${choices}ピンは番号で書きます (例: ${id}.1)`);
}

/** 囲みたい物 1 つを探す。部品・機器・ボードに載った部品・ピン・穴の順に見る。 */
function findTarget(target: string, context: ViewContext): Found {
  const { parts, devices, board, layout, captions } = context;
  const dot = target.indexOf('.');
  if (dot > 0) return findInPart(target.slice(0, dot), target.slice(dot + 1), context);
  const part = parts.find((one) => one.id === target);
  if (part !== undefined) {
    const body = bodyBox(part, layout);
    const rects = [...(body === null ? [] : [body]), ...captions.filter((one) => one.owner === part.id).map((one) => one.box)];
    return rects.length === 0 ? refuse(`${safeToken(target)} は図に描いていません`) : found(union(rects));
  }
  const device = devices.find((one) => one.device.id === target);
  if (device !== undefined) return found(device.box);
  const address = parseAddress(target, board);
  if (address !== null && isOnBoard(board, address)) return found(around(layout.point(address), layout.pitch));
  if (address !== null) return refuse(`${safeToken(target)} という部品も、この基板の穴もありません (書ける部品は ${idsOf(context)})`);
  return refuse(`${safeToken(target)} は部品でも穴でもありません (書けるのは、部品 ${idsOf(context)}、ボードに載った部品 U1.LED、ピン U1.IO15、穴 c12)`);
}

/** `view:` に並べた物を囲む矩形 (図の座標)。1 つでも見つからなければ null で、全体を描く。 */
export function resolveView(spec: ViewSpec, context: ViewContext): { readonly rect: Rect | null; readonly errors: readonly FenceError[] } {
  const results = spec.targets.map((target) => ({ target, result: findTarget(target, context) }));
  const errors = results.flatMap(({ target, result }) => (result.ok ? [] : [fenceError(`view: ${result.message}`, spec.line, target)]));
  const rects = results.flatMap(({ result }) => (result.ok ? [result.rect] : []));
  if (errors.length > 0 || rects.length === 0) return { rect: null, errors };
  const box = union(rects);
  const margin = MARGIN * context.layout.pitch;
  return { rect: { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin }, errors: [] };
}

/** 切り抜いた図の倍率・切り口の破線・縁の余白・絵と帯の間・図の幅の下限 (題と凡例が切れない幅)。 */
const VIEW = { zoom: 2, dash: '6 4', pad: 14, gap: 12, minWidth: 420 } as const;

export type ViewParts = {
  /** 図の座標のままの絵 (基板・部品・配線・注釈)。 */
  readonly figure: string;
  /** 図の下の帯 (凡例・部品表・書き出し) の絵と、その置き場。 */
  readonly bands: string;
  readonly bandRects: readonly Band[];
  /** 題を、切り抜いた図の幅の物差しで描く。 */
  readonly title: (layout: Layout) => string;
  readonly hasTitle: boolean;
};

/**
 * 切り抜いた図を組む。絵は**入れ子の svg** に入れ、その `viewBox` で範囲と倍率を決める (外にはみ出した物は描かれない。
 * `clipPath` と違って id が要らない)。帯は元の置き場から絵のすぐ下へずらす。縁は破線 — 図が全体ではないことを示す。
 */
export function composeView(view: Rect, layout: Layout, theme: Theme, parts: ViewParts): { readonly body: string; readonly width: number; readonly height: number } {
  const crop = { width: view.width * VIEW.zoom, height: view.height * VIEW.zoom };
  const bandsLeft = Math.min(...parts.bandRects.map((band) => band.x));
  const bandsTop = Math.min(...parts.bandRects.map((band) => band.y));
  const bandsRight = Math.max(...parts.bandRects.map((band) => band.x + band.width));
  const bandsBottom = Math.max(...parts.bandRects.map((band) => band.y + band.height));
  const hasBands = parts.bandRects.length > 0;
  const inner = Math.max(crop.width, VIEW.minWidth, hasBands ? bandsRight - bandsLeft : 0);
  const width = inner + 2 * VIEW.pad;
  const top = parts.hasTitle ? layout.titleBaseline + VIEW.gap : VIEW.pad;
  const x = VIEW.pad + (inner - crop.width) / 2;
  const picture = `<svg x="${num(x)}" y="${num(top)}" width="${num(crop.width)}" height="${num(crop.height)}"`
    + ` viewBox="${num(view.x)} ${num(view.y)} ${num(view.width)} ${num(view.height)}">${parts.figure}</svg>`;
  const frame = { x: num(x), y: num(top), width: num(crop.width), height: num(crop.height), fill: 'none' };
  // 明るい線を下に敷く。暗い基板の上では破線の切れ目が明るく、明るい地の上では破線そのものが見える。
  const under = element('rect', { ...frame, stroke: theme.palette.canvas ?? '#ffffff', 'stroke-width': 2 });
  const edge = element('rect', { ...frame, class: 'view-edge', stroke: theme.palette.caption, 'stroke-width': 2, 'stroke-dasharray': VIEW.dash });
  const below = top + crop.height + VIEW.gap;
  const bands = hasBands
    ? element('g', { transform: `translate(${num(VIEW.pad - bandsLeft)} ${num(below - bandsTop)})` }, parts.bands)
    : '';
  const title = parts.title({ ...layout, width, board: { ...layout.board, x: VIEW.pad } });
  return { body: title + picture + under + edge + bands, width, height: below + (hasBands ? bandsBottom - bandsTop + VIEW.pad : 0) };
}
