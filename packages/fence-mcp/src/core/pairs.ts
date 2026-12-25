import { comparedPartsOfBreadboard } from 'breadboard-fence/src/core';
import { looksOfCircuit } from 'circuit-fence/src/core';
import { compareFigures, titleOf } from 'fence-check';
import type { NetFigure } from 'fence-check';
import { withCards } from 'fence-kit';
import type { CardTable, ComparedPart } from 'fence-kit';
import { comparedPartsOfPerfboard } from 'perfboard-fence/src/core';
import type { Figure } from './check.ts';
import type { Kind } from './kinds.ts';

/** ネットリストを持つ図。計器の画面は比べるものが無い。 */
export const NET_KINDS: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard', 'copper']);

type Compared = Pick<Figure, 'index' | 'kind' | 'source' | 'ran'>;

/** 部品の種類と値。読めない所のある図 (比べない) と、部品を持たない図は無し。 */
function partsOf({ kind, source, ran }: Compared, cards: CardTable | undefined): readonly ComparedPart[] | null {
  if (ran.failed > 0) return null;
  const options = cards === undefined ? {} : { cards };
  if (kind === 'circuit') return looksOfCircuit(source, cards)?.kinds ?? null;
  if (kind === 'breadboard') return comparedPartsOfBreadboard(source, options);
  return kind === 'perfboard' ? comparedPartsOfPerfboard(source, options) : null;
}

export const netFigureOf = (figure: Compared, cards?: CardTable): NetFigure => {
  const { index, kind, source, ran } = figure;
  const title = titleOf(source);
  const parts = partsOf(figure, cards);
  return {
    id: index,
    label: `${index} 枚目 ${kind}${title === null ? '' : `「${title}」`}`,
    circuit: kind === 'circuit',
    title,
    netlist: ran.netlist,
    failed: ran.failed,
    ...(parts === null ? {} : { parts }),
  };
};

const MATED: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard']);

const groupsText = (groups: readonly (readonly string[])[]): string => groups.map((refs) => `{ ${refs.join(', ')} }`).join(' と ');

/**
 * 1 本の文書に、同じ題の回路図と基板図があって、**つなぎ方か値が違う**とき、基板図の側に言うこと (図の番号 → 文)。
 * `fence_compare` と同じ突き合わせ。呼ぶのを忘れる AI がいるので、確かめるときに一緒に見る。
 */
export function pairDoubtsOf(figures: readonly Compared[], cards?: CardTable): ReadonlyMap<number, readonly string[]> {
  const mates = figures.filter(({ kind }) => MATED.has(kind));
  if (!mates.some(({ kind }) => kind === 'circuit') || mates.length < 2) return new Map();
  const { pairs } = withCards(cards, () => compareFigures(mates.map((figure) => netFigureOf(figure, cards))));
  return new Map(pairs.filter(({ base, here, result }) => base.circuit && !here.circuit && result.mismatches.length + result.values.length > 0)
    .map(({ base, here, result }) => [here.id, [
      ...result.mismatches.map((mismatch) =>
        `${base.id} 枚目の回路図とつなぎ方が違います。回路図では ${groupsText(mismatch.base)}、この図では ${groupsText(mismatch.here)} です。回路図の側の線の抜けか、この図の挿し間違いかを見て、違う方を直します`),
      ...result.values.map((one) => `${one.part} の値が ${base.id} 枚目の回路図と違います。回路図は ${one.base}、この図は ${one.here} です。正しい方にそろえます`),
    ]]));
}
