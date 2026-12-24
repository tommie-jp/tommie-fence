import { compareFigures, titleOf } from 'fence-check';
import type { NetFigure } from 'fence-check';
import type { Figure } from './check.ts';
import type { Kind } from './kinds.ts';

/** ネットリストを持つ図。計器の画面は比べるものが無い。 */
export const NET_KINDS: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard', 'copper']);

type Compared = Pick<Figure, 'index' | 'kind' | 'source' | 'ran'>;

export const netFigureOf = ({ index, kind, source, ran }: Compared): NetFigure => {
  const title = titleOf(source);
  return {
    id: index,
    label: `${index} 枚目 ${kind}${title === null ? '' : `「${title}」`}`,
    circuit: kind === 'circuit',
    title,
    netlist: ran.netlist,
    failed: ran.failed,
  };
};

const MATED: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard']);

const groupsText = (groups: readonly (readonly string[])[]): string => groups.map((refs) => `{ ${refs.join(', ')} }`).join(' と ');

/**
 * 1 本の文書に、同じ題の回路図と基板図があって、**つなぎ方が違う**とき、基板図の側に言うこと (図の番号 → 文)。
 * `fence_compare` と同じ突き合わせ。呼ぶのを忘れる AI がいるので、確かめるときに一緒に見る。
 */
export function pairDoubtsOf(figures: readonly Compared[]): ReadonlyMap<number, readonly string[]> {
  const mates = figures.filter(({ kind }) => MATED.has(kind));
  if (!mates.some(({ kind }) => kind === 'circuit') || mates.length < 2) return new Map();
  const { pairs } = compareFigures(mates.map(netFigureOf));
  return new Map(pairs.filter(({ base, here, result }) => base.circuit && !here.circuit && result.mismatches.length > 0)
    .map(({ base, here, result }) => [here.id, result.mismatches.map((mismatch) =>
      `${base.id} 枚目の回路図とつなぎ方が違います。回路図では ${groupsText(mismatch.base)}、この図では ${groupsText(mismatch.here)} です。回路図の側の線の抜けか、この図の挿し間違いかを見て、違う方を直します`)]));
}
