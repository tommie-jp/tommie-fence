import { lookupNamedChip, pinoutModels } from 'fence-kit';
import { notice, safeToken } from '../errors.ts';
import { isWideDip } from '../parts/wide.ts';
import type { FenceError, PartSpec, PlacedPart } from '../types.ts';

/** 2 列の IC (`dipN`) のピンの名前。型番の表と `pins:` のどちらから来ても、ここを通す。 */

/**
 * DIP の型番。1 行の形では穴の後ろの字 (`U1: dip8 e5 NE555`) がラベルに入るので、
 * 値が無ければそちらを見る。`l=` で差し替えた字は図のラベルであって型番ではない。
 */
export const modelOf = (spec: PartSpec): string | null => spec.value ?? (spec.labelTagged ? null : spec.label);

/**
 * `pins:` に書いた名前の断り。**数字だけの名前は、そのピン自身の番号だけ** — 別のピンの番号を
 * 名前にすると、`U1.2` がどちらのピンか決まらない。
 */
export function writtenPinsProblem(names: readonly string[], pinCount: number): string | null {
  if (names.length !== pinCount) return `pins は ${pinCount} 本ぶんの名前を書きます (今は ${names.length} 本)`;
  const wrong = names.findIndex((name, index) => /^\d+$/.test(name) && name !== String(index + 1));
  return wrong < 0 ? null : `ピン ${wrong + 1} に、別のピンの番号 ${safeToken(names[wrong] ?? '')} は付けられません`;
}

/**
 * 番号 (`'2'`) のピンを表の名前で呼ぶ。**2 本以上に刷られた名前** (TL071 の `NC`) は
 * どのピンか決まらないので番号のまま (回路図と同じ)。
 */
export function printedName(names: readonly string[], number: string): string {
  const name = names[Number(number) - 1] ?? number;
  return names.filter((other) => other === name).length === 1 ? name : number;
}

/**
 * 型番がピンの名前の表に無い DIP のお知らせ (52 の docs/95 の決め 3。回路図と同じ文面)。
 * **エラーにはしない** — 表に無い IC も番号で描ければ試せる。型番を書かない DIP と
 * 変換基板 (`dip8/sop`) は言わない。
 */
export function unnamedDipNotice(spec: PartSpec, part: PlacedPart): FenceError[] {
  const model = modelOf(spec);
  if (part.kind !== 'dip' || !(spec.variant === null || isWideDip(spec.variant)) || model === null || lookupNamedChip(spec.type, null) !== null) return [];
  if (part.pins.some((pin) => pin.number !== undefined)) return [];
  const known = pinoutModels(part.pins.length);
  const listed = known.length === 0
    ? `${spec.type} の型番は表にありません`
    : `${spec.type} で表にあるのは ${known.join(' / ')}`;
  return [notice(
    `${safeToken(spec.id)} の型番 ${safeToken(model)} のピンの名前は表に無いので、番号で描きました (${listed})`,
    spec.line,
  )];
}
