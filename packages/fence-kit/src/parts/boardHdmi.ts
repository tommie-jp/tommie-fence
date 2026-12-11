import { element } from '../markup.ts';
import { num } from '../svg.ts';
import type { ChipBox, ChipPoint } from './chips.ts';
import type { UsbPort } from './deviceLooks.ts';

/** HDMI の幅 (ピッチ数) と、基板の端から外へ出る量 (px)。USB と反対の端に付く。 */
const HDMI_WIDTH = 6;
const HDMI_LENGTH = 24;
const HDMI_OVERHANG = 4;

/** コネクタの矩形の、並びの向きの始まり (`from` は基板の縁、`size` は基板の長さ)。 */
const startOf = (from: number, size: number, nearStart: boolean): number =>
  (nearStart ? from + size - HDMI_LENGTH + HDMI_OVERHANG : from - HDMI_OVERHANG);

/**
 * HDMI つきの版 (Tang Nano 9K・20K) は、USB と反対の端にコネクタが出ている。基板より先に描いて縁を隠す。
 * `nearStart` は USB (1 番ピン) が並びの始まりの側にあるか。
 */
export function drawBoardHdmi(box: ChipBox, centre: ChipPoint, alongX: boolean, nearStart: boolean, pitch: number): string {
  const thick = HDMI_WIDTH * pitch;
  return element('rect', {
    x: num(alongX ? startOf(box.x, box.width, nearStart) : centre.x - thick / 2),
    y: num(alongX ? centre.y - thick / 2 : startOf(box.y, box.height, nearStart)),
    width: num(alongX ? HDMI_LENGTH : thick),
    height: num(alongX ? thick : HDMI_LENGTH), rx: 2.5,
    fill: '#d9dde3', stroke: '#8a929c',
  });
}

/** HDMI の口 (コネクタの外の縁の真ん中と、ケーブルが出ていく向き)。`drawBoardHdmi` と同じ決め方。 */
export function boardHdmiMouth(box: ChipBox, centre: ChipPoint, alongX: boolean, nearStart: boolean): UsbPort {
  if (alongX) {
    return nearStart
      ? { x: box.x + box.width + HDMI_OVERHANG, y: centre.y, dir: 'right', kind: 'hdmi' }
      : { x: box.x - HDMI_OVERHANG, y: centre.y, dir: 'left', kind: 'hdmi' };
  }
  return nearStart
    ? { x: centre.x, y: box.y + box.height + HDMI_OVERHANG, dir: 'down', kind: 'hdmi' }
    : { x: centre.x, y: box.y - HDMI_OVERHANG, dir: 'up', kind: 'hdmi' };
}
