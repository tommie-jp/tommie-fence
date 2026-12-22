import { lookupBoardPart } from 'fence-kit';
import { fenceError, notice, safeToken } from '../errors.ts';
import { parseAddress } from '../model/address.ts';
import { isOnBoard } from '../model/board.ts';
import type { Layout } from '../model/layout.ts';
import type { Board, FenceDocument, FenceError, PartsListMode, PlacedPart, Rect, ViewSpec } from '../types.ts';
import { boardPadPoints, onboardRectOf } from './boardPart.ts';
import type { DevicePlacement } from './devices.ts';
import { partObstacles } from './parts.ts';
import { bodyOf } from './scene.ts';
import type { RenderTheme } from './theme.ts';

/*
 * 図の一部だけを描く `view:` (52 の docs/191)。**書くのは囲みたい物の名前で、矩形の座標ではない** — 座標は図を見ないと
 * 決められないが、部品や穴の名前なら本文から書ける。並べた物を全部囲む矩形に、余白を足して返す。
 * 切るのは絵だけで、ネットリストと検査は図の全体に掛ける。
 */

/** 囲んだ物の外に空ける余白 (ピッチ)。 */
const MARGIN = 1;
/** 穴 1 つが占める大きさ (ピッチ)。 */
const HOLE = 1;

export type ViewContext = {
  readonly parts: readonly PlacedPart[];
  readonly devices: ReadonlyMap<string, DevicePlacement>;
  readonly board: Board;
  readonly layout: Layout;
  readonly theme: RenderTheme;
  readonly drops: ReadonlyMap<string, number>;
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

/** `U1.LED` `U1.IO15` — 部品に載った物かピン。 */
function findInPart(id: string, name: string, context: ViewContext): Found {
  const { parts, layout, theme } = context;
  const part = parts.find((one) => one.id === id);
  if (part === undefined) return refuse(`${safeToken(id)} という部品はありません (書ける部品は ${parts.map((one) => one.id).join(' ')})`);
  const onboard = (lookupBoardPart(part.type)?.onboard ?? []).map((one) => one.name);
  const known = onboard.find((one) => one.toUpperCase() === name.toUpperCase());
  if (known !== undefined) {
    const rect = onboardRectOf(part, layout, theme, known);
    return rect === null
      ? refuse(`${safeToken(id)}.${known} は図に描いていません (部品の行の onboard= に ${known} を足します)`)
      : found(rect);
  }
  const pin = part.pins.find((one) => one.name === name || one.number === name);
  if (pin?.address) return found(around(layout.point(pin.address), layout.pitch));
  // 穴に挿さらないパッド (Tang Nano 20K の SPEAKER_P、Pico の SWD)。
  const pad = part.kind === 'board' ? boardPadPoints(part, layout).get(name) : undefined;
  if (pad !== undefined) return found(around(pad, layout.pitch));
  const choices = onboard.length === 0 ? '' : `ボードに載った部品は ${onboard.join(' ')}。`;
  return refuse(`${safeToken(id)} に ${safeToken(name)} という物はありません。${choices}ピンは名前で書きます (例: ${id}.${part.pins[0]?.name ?? '1'})`);
}

/** 囲みたい物 1 つを探す。部品・ボードに載った部品・ピン・穴の順に見る。 */
function findTarget(target: string, context: ViewContext): Found {
  const { parts, devices, board, layout, theme, drops } = context;
  const dot = target.indexOf('.');
  if (dot > 0) return findInPart(target.slice(0, dot), target.slice(dot + 1), context);
  const part = parts.find((one) => one.id === target);
  if (part !== undefined) {
    const device = devices.get(part.id);
    // 配線よけの形 (名札の帯まで) と胴の外枠の両方を囲む。片方だけだと、丸い胴 (スピーカーなど) の上が切れる。
    const body = bodyOf(part, layout);
    const rects = device === undefined ? [...partObstacles(part, layout, theme, drops), ...(body === null ? [] : [{ x: body.cx - body.width / 2, y: body.cy - body.height / 2, width: body.width, height: body.height }])] : [device.rect];
    return rects.length === 0 ? refuse(`${safeToken(target)} は図に描いていません`) : found(union(rects));
  }
  const address = parseAddress(target);
  if (address !== null && isOnBoard(board, address)) return found(around(layout.point(address), layout.pitch));
  if (address !== null) return refuse(`${safeToken(target)} という部品も、この基板の穴もありません (書ける部品は ${parts.map((one) => one.id).join(' ')})`);
  return refuse(
    `${safeToken(target)} は部品でも穴でもありません (書けるのは、部品 ${parts.map((one) => one.id).join(' ')}、ボードに載った部品 U1.LED、ピン U1.IO15、穴 c12)`,
  );
}

/** `view:` に並べた物を囲む矩形 (図の座標)。1 つでも見つからなければ null で、全体を描く。 */
export function resolveView(spec: ViewSpec, context: ViewContext): { readonly rect: Rect | null; readonly errors: readonly FenceError[] } {
  const results = spec.targets.map((target) => ({ target, result: findTarget(target, context) }));
  const errors = results.flatMap(({ target, result }) => (result.ok ? [] : [fenceError(`view: ${result.message}`, spec.line, target)]));
  const rects = results.flatMap(({ result }) => (result.ok ? [result.rect] : []));
  if (errors.length > 0 || rects.length === 0) return { rect: null, errors };
  const { layout } = context;
  const box = union(rects);
  const margin = MARGIN * layout.pitch;
  const left = Math.max(0, box.x - margin);
  const top = Math.max(0, box.y - margin);
  return {
    rect: {
      x: left, y: top,
      width: Math.min(layout.width, box.x + box.width + margin) - left,
      height: Math.min(layout.height, box.y + box.height + margin) - top,
    },
    errors: [],
  };
}

/**
 * 図の描き方を `view:` から決める。`sheets:` の図では断り、掴むための図 (`edit`) は全体を描く。
 * 切り抜いた図は、`parts-list:` を書いていなければ部品リストを出さない。切り抜いたことはお知らせで言う。
 */
export function planView(
  doc: Pick<FenceDocument, 'view' | 'partsList' | 'partsListWritten'>,
  mode: { readonly sheets: boolean; readonly edit: boolean },
  context: ViewContext,
): { readonly rect: Rect | null; readonly partsList: PartsListMode; readonly errors: readonly FenceError[] } {
  const spec = doc.view ?? null;
  const whole = { rect: null, partsList: doc.partsList };
  if (spec === null || mode.edit) return { ...whole, errors: [] };
  if (mode.sheets) return { ...whole, errors: [fenceError('view: は sheets: の図には書けません (切り抜く枚を別のフェンスに分けます)', spec.line)] };
  const { rect, errors } = resolveView(spec, context);
  if (rect === null) return { ...whole, errors };
  return {
    rect,
    partsList: doc.partsListWritten === true ? doc.partsList : 'none',
    errors: [notice('view: に書いた範囲だけを描いています (ネットリストと検査は図の全体に掛けます)', spec.line)],
  };
}
