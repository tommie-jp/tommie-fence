import type { Vector } from '../types.ts';
import type { Response } from './ac.ts';
import { dipOf, summaryOf } from './ac.ts';

/**
 * 周波数の刻みが粗いと、細い山は点の間に落ちる (455 kHz の同調回路を 1 桁 20 点で回すと、山が 6 dB 低く出る)。
 * 数を読む所 — 山・−3 dB・谷 — のまわりだけを、細かく回し直す範囲を決める。
 */
export type Span = { readonly from: number; readonly to: number };

/** 回し直す 1 回の点の数。 */
export const FINE_POINTS = 21;
/** 山は隣の点と、−3 dB は両隣の点どうしで、これより離れていれば粗い (dB)。 */
const PEAK_STEP = 0.05;
const EDGE_STEP = 0.3;
const DIP_STEP = 0.5;
const DEEP = 80;

export function coarseSpans(response: Response): readonly Span[] {
  const { hertz, decibels } = response;
  const { low, high, peakIndex } = summaryOf(response);
  const spans: Span[] = [];
  const around = (at: number, step: number): void => {
    const [before, here, after] = [decibels[at - 1], decibels[at], decibels[at + 1]];
    if (before === undefined || here === undefined || after === undefined) return;
    if (Math.max(Math.abs(here - before), Math.abs(here - after)) > step) spans.push({ from: hertz[at - 1] as number, to: hertz[at + 1] as number });
  };
  around(peakIndex, PEAK_STEP);
  for (const edge of [low, high]) {
    if (edge === null) continue;
    const at = hertz.findIndex((value) => value >= edge);
    if (at > 0 && Math.abs((decibels[at] as number) - (decibels[at - 1] as number)) > EDGE_STEP) spans.push({ from: hertz[at - 1] as number, to: hertz[at] as number });
  }
  const dip = dipOf(response);
  // 損失の無い谷はどこまでも深くなるので、底が十分に深ければそこまでにする。
  if (dip !== null && (decibels[dip] as number) > (decibels[peakIndex] as number) - DEEP) around(dip, DIP_STEP);
  // 数として見分けられないほど狭い範囲は、もう回さない。
  return spans.filter(({ from, to }) => to - from > from * 1e-9);
}

/** 同じ回路の 2 回分の結果を、横軸の順に 1 つにする。 */
export function mergeVectors(first: readonly Vector[], second: readonly Vector[]): readonly Vector[] {
  const [a, b] = [first[0]?.real ?? new Float64Array(), second[0]?.real ?? new Float64Array()];
  const axis = [...a, ...b];
  const order = axis.map((_, index) => index).sort((x, y) => (axis[x] as number) - (axis[y] as number))
    .filter((at, index, all) => index === 0 || axis[at] !== axis[all[index - 1] as number]);
  const pick = (one: Float64Array, two: Float64Array): Float64Array => Float64Array.from(order, (at) => (at < one.length ? one[at] : two[at - one.length]) as number);
  return first.flatMap((vector) => {
    const other = second.find(({ name }) => name === vector.name);
    if (other === undefined) return [];
    return [{ name: vector.name, real: pick(vector.real, other.real), imag: vector.imag === null || other.imag === null ? null : pick(vector.imag, other.imag) }];
  });
}
