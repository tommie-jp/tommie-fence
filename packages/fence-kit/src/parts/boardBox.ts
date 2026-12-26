import type { BoardPart } from './boards.ts';
import { chipAlongX } from './chips.ts';
import type { ChipBox, ChipPoint } from './chips.ts';

/*
 * マイコンボードの外形 (当たり判定と描画で同じ形)。縁の出が両端で違うボード (Tang Nano 9K) のために
 * `chips.ts` から割った。
 */

/** 基板の縁がピン列の外へ出る量 (ピッチに対する比)。Pico は 21mm 幅 / ピン間隔 0.7 インチ。 */
const EDGE_ALONG = 0.55;
const EDGE_ACROSS = 0.63;

/**
 * 1 番ピン (`first`) が並びの始め (x か y の小さい側) の端にあるか。**ピンの並びの真ん中**と比べる —
 * 外形の真ん中は、縁の出が両端で違うボード (`reachFar`) では端の側へずれる。
 */
export function pinOneNearStart(points: readonly ChipPoint[], first: ChipPoint, alongX: boolean): boolean {
  const values = points.map((point) => (alongX ? point.x : point.y));
  return (alongX ? first.x : first.y) < (Math.min(...values) + Math.max(...values)) / 2;
}

/**
 * USB の口のある端が、並びの始めの側か。ふつうは 1 番ピンの側で、`usbFar` のボード (Arduino Nano など) は反対の端。
 * **HDMI とアンテナは USB と反対の端**なので、これから決める。縁の出 (`boardBox`) は 1 番ピンから決め、これには依らない。
 */
export function usbNearStart(points: readonly ChipPoint[], first: ChipPoint, alongX: boolean, definition: BoardPart | null): boolean {
  return pinOneNearStart(points, first, alongX) !== (definition?.usbFar === true);
}

/**
 * マイコンボードの外形。**当たり判定と描画で同じ形を使う**ので、外にも出す。
 * 縁の出は `reach` (1 番ピンの側) と `reachFar` (反対の端。無ければ `reach`)。両端で違うので、
 * **1 番ピンの点 (`pinOne`) がどちらの端か**で張り出しを振り分ける。
 */
export function boardBox(points: readonly ChipPoint[], pitch: number, definition: BoardPart | null = null, pinOne = 0): ChipBox {
  const alongX = chipAlongX(points);
  const near = definition?.reach ?? EDGE_ALONG;
  const far = definition?.reachFar ?? near;
  const first = points[pinOne] ?? points[0];
  const nearStart = first === undefined || pinOneNearStart(points, first, alongX);
  const before = (nearStart ? near : far) * pitch;
  const after = (nearStart ? far : near) * pitch;
  const across = EDGE_ACROSS * pitch;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return alongX
    ? { x: x0 - before, y: y0 - across, width: x1 - x0 + before + after, height: y1 - y0 + across * 2 }
    : { x: x0 - across, y: y0 - before, width: x1 - x0 + across * 2, height: y1 - y0 + before + after };
}
