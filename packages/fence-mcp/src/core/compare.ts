import { compareFigures, compareText, titleOf } from 'fence-check';
import type { CompareRequest, DocumentComparison, FigurePair, NetFigure } from 'fence-check';
import { headLines, runDocument, versionsLine, versionsOf } from './check.ts';
import type { Context, Figure, Versions } from './check.ts';
import type { Doc } from './document.ts';
import type { Kind } from './kinds.ts';

/**
 * `fence_compare` の中身。**同じ回路を描いた図どうし** (回路図・ブレッドボード図・基板図) の
 * ネットリストを突き合わせる。SDK を知らない純関数。
 *
 * 突き合わせ (ピンの組が同じか) は fence-kit の `compareNetlists`、どの図をどの図と比べるかは
 * fence-check の `compareFigures`。**CLI の `fence-check compare` と同じものを呼ぶ**ので、言うことも同じ。
 * 違いは図の呼び方だけ — CLI はフェンスの行、ここは何枚目か (`fence_check` の index、`fence_render` の figure と同じ番号)。
 */

/** ネットリストを持つ図。計器の画面は比べるものが無い。 */
const NET_KINDS: ReadonlySet<Kind> = new Set<Kind>(['circuit', 'breadboard', 'perfboard', 'copper']);

const netFigureOf = ({ index, kind, source, ran }: Figure): NetFigure => {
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

export type PairReport = FigurePair['result'] & {
  /** 基準にした図が何枚目か。 */
  readonly base: number;
  /** 比べた図が何枚目か。 */
  readonly here: number;
  readonly baseLabel: string;
  readonly hereLabel: string;
};

export type CompareReport = {
  /** 組が 1 つ以上あり、どの組にも合わない所が無い。 */
  readonly ok: boolean;
  readonly pairs: readonly PairReport[];
  /** 比べなかった図と、選び方の誤り、文書を読むときに分かったこと。 */
  readonly notes: readonly string[];
  readonly versions: Versions;
};

const pairReport = ({ base, here, result }: FigurePair): PairReport => ({
  base: base.id, here: here.id, baseLabel: base.label, hereLabel: here.label, ...result,
});

export function compareDocument(
  doc: Doc, context: Context = {}, request: CompareRequest = {},
): { readonly text: string; readonly report: CompareReport } {
  const { figures, dropped } = runDocument(doc, context);
  const comparison: DocumentComparison = compareFigures(figures.filter(({ kind }) => NET_KINDS.has(kind)).map(netFigureOf), request);
  const versions = versionsOf(figures.map(({ kind }) => kind));
  const head = headLines(context, dropped);
  return {
    text: [...head, ...compareText(comparison), versionsLine(versions)].join('\n'),
    report: {
      ok: comparison.ok,
      pairs: comparison.pairs.map(pairReport),
      notes: [...head, ...comparison.notes],
      versions,
    },
  };
}
