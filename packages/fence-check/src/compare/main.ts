import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { cardIssueLines, findCardDir, loadCardDir } from 'part-card/node';
import { createReportingFiller } from 'part-index/node';
import { withCards } from 'fence-kit';
import { compareFigures, compareText } from '../core/index.ts';
import type { DocumentComparison } from '../core/index.ts';
import { COMPARE_USAGE, parseCompareArgs } from './args.ts';
import { netFiguresOf } from './netlists.ts';

/** JSON に出す形。図は行と見出しだけを載せる (ネットリストは `check` が出す)。 */
const jsonOf = ({ ok, pairs, notes }: DocumentComparison) => ({
  ok,
  pairs: pairs.map(({ base, here, result }) => ({
    base: { line: base.id, label: base.label },
    here: { line: here.id, label: here.label },
    ...result,
  })),
  notes,
});

/** `fence-check compare`。終了コードを返す。 */
export function compareMain(argv: readonly string[]): number {
  const parsed = parseCompareArgs(argv);
  if (!parsed.ok) {
    console.error(`${parsed.message}\n\n${COMPARE_USAGE}`);
    return 2;
  }
  const { target, figures, base, same, json } = parsed.value;
  let markdown: string;
  try {
    markdown = readFileSync(target, 'utf8');
  } catch (error) {
    console.error(`読めません: ${target} (${error instanceof Error ? error.message : String(error)})`);
    return 2;
  }
  // 部品カードは `check` と同じ探し方 (上へ辿って `.tommie-fence/parts/`)。カードの言うことは標準エラーへ。
  const cardDir = findCardDir(target);
  const cards = cardDir === null ? null : loadCardDir(cardDir);
  if (cards !== null) for (const line of cardIssueLines(cards)) console.error(line);

  // 内蔵にも手元の写しにも無い KiCad の記号は、利用者の索引があれば、その元のライブラリから読む。
  const table = createReportingFiller((line) => console.error(line))(markdown, cards?.table);

  const shown = relative(process.cwd(), target) || target;
  const comparison = withCards(table, () => compareFigures(netFiguresOf(markdown, table), {
    ...(figures === null ? {} : { figures }),
    ...(base === null ? {} : { base }),
    ...(same.length === 0 ? {} : { same }),
  }));
  console.log(json ? JSON.stringify(jsonOf(comparison), null, 2) : [`${shown}:`, ...compareText(comparison)].join('\n'));
  return comparison.ok ? 0 : 1;
}
