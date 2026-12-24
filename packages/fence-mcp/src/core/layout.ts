import { scenesOfBreadboard } from 'breadboard-fence/src/core';
import { scenesOfCircuit } from 'circuit-fence/src/core';
import { scenesOfPerfboard } from 'perfboard-fence/src/core';
import { checkFence, formatRow, rowsOf } from 'fence-check';
import type { FigureResult, FindingRow, SceneMakers } from 'fence-check';
import type { CardTable, SceneFence } from 'fence-kit';
import type { Figure } from './check.ts';
import { fixLines, sayFinding } from './hints.ts';
import { LIMITS } from './limits.ts';

/**
 * `fence_check` の `layout`。図の**崩れ** (部品の重なり・線が部品を横切る・線どうしの十字・名札の衝突など) を
 * fence-check で数える。読めるかどうかの検査ではなく、**読みやすいかどうか**の検査。
 *
 * 1 件の頭は `fence-check` の CLI の 1 行と同じ (`<名前>:<行> <フェンス> <題> <項目> A × B <量>`)。その下に読める文を、
 * 指摘の後ろに直し方を足す (`hints.ts`。CLI には無い)。
 *
 * **回路図は TeX に問い合わせない** (CLI の `--tex` を付けないのと同じ)。多端子部品のピンへ行く線は位置が
 * 分からないので見ない — 見なかった本数を言う。回路図の件は格子からの近似で、末尾に `?` が付く。
 */

const SCENE_FENCES: readonly SceneFence[] = ['circuit', 'breadboard', 'perfboard'];

const isSceneFence = (kind: string): kind is SceneFence => (SCENE_FENCES as readonly string[]).includes(kind);

const makersOf = (cards: CardTable | undefined): SceneMakers => (cards === undefined
  ? { circuit: scenesOfCircuit, breadboard: scenesOfBreadboard, perfboard: scenesOfPerfboard }
  : {
    circuit: (source) => scenesOfCircuit(source, cards),
    breadboard: (source) => scenesOfBreadboard(source, { cards }),
    perfboard: (source) => scenesOfPerfboard(source, { cards }),
  });

/** 見つけた崩れ 1 件と、それを読める文にした物。 */
export type LayoutFinding = FindingRow & { readonly said: string };

export type LayoutReport = {
  /** 崩れを見た図の枚数 (`sheets:` の図は枚ごと)。 */
  readonly checked: number;
  /** 見つけた崩れ (先頭の `LIMITS.layoutFindings` 件まで)。 */
  readonly findings: readonly LayoutFinding[];
  /** 見た図にあった崩れの、省く前の件数。 */
  readonly total: number;
  /** 件数が上限に届いたので、見ずに残した図の枚数。 */
  readonly unseen: number;
  /** 位置が分からず見なかった線の本数 (回路図の多端子部品のピンへ行く線)。 */
  readonly skipped: number;
  /**
   * 検査のまとめ (何枚見たか・直し方・見られる図が無かった・見ずに残した図・見なかった線)。文面の、指摘の後ろの行と同じ。
   * `checked` `unseen` `skipped` の数の意味を、構造化した結果だけを見る相手にも言う。
   */
  readonly notes: readonly string[];
};

export const LAYOUT_HEADING = '崩れの検査 (読みやすさ。重なり・横切り・十字・名札の衝突など):';

/** 読めた図の崩れを数える。`name` は 1 行の頭に出す文書の名前。 */
export function layoutOf(name: string, figures: readonly Figure[], cards?: CardTable): { readonly lines: readonly string[]; readonly report: LayoutReport } {
  const makers = makersOf(cards);
  const readable = figures.flatMap(({ kind, source, line, ran }) => (isSceneFence(kind) && ran.failed === 0 ? [{ fence: kind, source, line }] : []));
  const results: FigureResult[] = [];
  let total = 0;
  let seen = 0;
  // 件数が上限に届いたら、残りの図は見ない (1 枚ずつ件数が 2 乗で増えるので、全部見ると時間も結果も膨らむ)。
  for (const fence of readable) {
    if (total >= LIMITS.layoutFindings) break;
    const found = checkFence(name, fence, makers);
    results.push(...found);
    total += rowsOf(found).length;
    seen += 1;
  }
  const findings = rowsOf(results).slice(0, LIMITS.layoutFindings).map((row) => ({ ...row, said: sayFinding(row) }));
  const unseen = readable.length - seen;
  const skipped = results.reduce((sum, result) => sum + result.skipped, 0);
  const failures = results.filter(({ failure }) => failure !== null);
  const checked = results.length - failures.length;
  const closing = [
    ...failures.map(({ line, fence, failure }) => `  ${name}:${line} ${fence} 崩れを見られませんでした: ${failure}`),
    checked === 0
      ? '  崩れを見られる図 (circuit / breadboard / perfboard で、読めた図) がありません'
      : `  図 ${checked} 枚を見ました。${total === 0 ? '崩れは見つかりませんでした' : `崩れが ${total} 件あります (図が読みにくくなる所で、誤りではありません。末尾の ? は近似)`}`,
    ...fixLines(findings),
    ...(total > findings.length ? [`  崩れが多いので、先頭の ${findings.length} 件だけを返しています`] : []),
    ...(unseen > 0 ? [`  残りの図 ${unseen} 枚は見ていません。先に上の崩れを直すか、文書を分けて確かめてください`] : []),
    ...(skipped > 0 ? [`  回路図の多端子部品のピンへ行く線 ${skipped} 本は、位置が分からないので見ていません`] : []),
  ];
  const lines = [LAYOUT_HEADING, ...findings.flatMap((row) => [`  ${formatRow(row)}`, `    → ${row.said}`]), ...closing];
  return { lines, report: { checked, findings, total, unseen, skipped, notes: closing.map((line) => line.trim()) } };
}

/** 崩れの件数だけ。 */
export const layoutTotalOf = (figures: readonly Figure[], cards?: CardTable): number => layoutOf('', figures, cards).report.total;

/**
 * `layout` を頼まれなかったときに言う、崩れの**件数だけ**の 1 行 (無ければ空)。検査があることを知らない相手は、
 * 「読めなかった所はありません」だけを読んで完成した図だと思う。中身を毎回並べないのは、正しい図にも避けられない
 * 交差があるため (リポジトリの例でも、基板の図の 2 割ほどに件が出る)。`ok` は変えない。
 */
export function layoutCountLines(figures: readonly Figure[], cards?: CardTable): string[] {
  const { total, unseen } = layoutOf('', figures, cards).report;
  if (total === 0) return [];
  return [`図の崩れ (重なり・横切り・十字など。読みにくくなる所で、誤りではありません) が ${total} 件${unseen > 0 ? '以上' : ''}あります。fence_check に layout: true を付けると、場所と直し方を言います。`];
}
