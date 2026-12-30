import { lookupDiscrete, lookupPinout, pinoutModels } from 'fence-kit';
import { notice, safeToken } from '../errors.ts';
import type { FenceError, PlacedPart } from '../types.ts';
import { footprintOf } from './footprint.ts';

/**
 * DIP のピンの名前 (52 の docs/95)。**型番が fence-kit のピンの名前の表にあれば**、
 * ネットリストは印字の名前で呼び、胴には番号と名前を刷る (回路図・ブレッドボードと同じ表)。
 * 変換基板 (`dip8/sop`) は中身の IC が違うので引かない。
 *
 * **1 列のヘッダ (`sip4`) も同じ表を引く** — 面実装を 1 列の変換基板に載せた物
 * (`Q1: sip4 f3 3SK291` の `Q1.G1`)。DIP と違って胴に番号は刷らず、名前だけ。
 *
 * **`pins:` に書いた名前が先** (52 の docs/231)。変換基板でも書いたとおりに呼ぶ。
 */
export function dipPinout(part: PlacedPart): readonly string[] | null {
  if (part.pinNames !== undefined) return part.pinNames;
  const kind = footprintOf(part.type, null)?.kind;
  if (part.variant !== null || (kind !== 'dip' && kind !== 'sip')) return null;
  return lookupPinout(part.value, part.pins.length)?.names ?? null;
}

/**
 * ネットリストで呼ぶピンの名前 (0 始まりの添字)。**2 本以上に刷られた名前**
 * (TL071 の `NC`) はどのピンか決まらないので番号で呼ぶ。
 */
export function dipPinName(names: readonly string[], index: number): string {
  const name = names[index] ?? `${index + 1}`;
  return names.filter((other) => other === name).length === 1 ? name : `${index + 1}`;
}

/**
 * 型番が表に無い DIP のお知らせ (回路図と同じ文面)。**エラーにはしない** — 表に無い
 * IC も番号で描ければ試せる。型番を書かない DIP は言わない。
 */
export function unnamedDipNotices(parts: readonly PlacedPart[]): FenceError[] {
  return parts.flatMap((part) => {
    if (part.variant !== null || part.value === null || part.pinNames !== undefined || footprintOf(part.type, null)?.kind !== 'dip') return [];
    if (dipPinout(part) !== null) return [];
    const known = pinoutModels(part.pins.length);
    const listed = known.length === 0
      ? `${part.type} の型番は表にありません`
      : `${part.type} で表にあるのは ${known.join(' / ')}`;
    return [notice(
      `${safeToken(part.id)} の型番 ${safeToken(part.value)} のピンの名前は表に無いので、番号で描きました (${listed})`,
      part.line,
    )];
  });
}

/**
 * 3 ピンのトランジスタ・レギュレータのピンの名前 (52 の docs/119)。**型番が fence-kit の
 * ディスクリートの表にあれば**、書いた穴の順 (印字面を手前に、左から) に表の名前で呼ぶ。
 *
 * **面実装の変換基板 (`sot23-dip` など) は引かない** — 穴の並びが基板ごとに違う。
 * **直付けの `sot23` は、表のパッケージも SOT-23 の型番 (2N7002・BSS84) だけ引く**。穴は端子の番号
 * (1・2・3) の順に書き、表の並びも同じ番号の順。TO-92 の型番 (2SC1815) の並びは番号と違うので、番号のまま呼ぶ。
 */
export function discretePins(part: PlacedPart): readonly string[] | null {
  if (footprintOf(part.type, null)?.kind !== 'three-lead') return null;
  const found = lookupDiscrete(part.type, part.value);
  if (found === null) return null;
  if (!(part.variant ?? '').startsWith('sot')) return found.names;
  return part.variant === 'sot23' && found.pkg === 'SOT-23' ? found.names : null;
}
