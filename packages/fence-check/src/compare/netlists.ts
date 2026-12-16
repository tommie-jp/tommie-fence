import { extractBreadboardFences, renderBreadboard } from 'breadboard-fence/src/core';
import { compileCircuit, extractCircuitFences } from 'circuit-fence/src/core';
import { extractCopperFences, renderCopper } from 'copper-fence/src/core';
import { extractPerfboardFences, renderPerfboard } from 'perfboard-fence/src/core';
import { withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { titleOf } from '../core/index.ts';
import type { NetFigure } from '../core/index.ts';

/**
 * Markdown から、**ネットリストを持つ図** (回路図と 3 つの基板図) を書いてある順に取り出す。
 * 崩れの検査 (`cli/main.ts`) は幾何を見るが、突き合わせはネットリストだけを見るので、
 * copper もここでは読む。Node は使わない (ファイルを読むのは `main.ts`)。
 */

type Read = { readonly netlist: NetFigure['netlist']; readonly failed: number };

/** 突き合わせに出すフェンス。値は見出しに出す呼び名。 */
const READERS: Readonly<Record<string, {
  readonly extract: (markdown: string) => readonly { readonly source: string; readonly line: number }[];
  readonly read: (source: string) => Read;
}>> = {
  circuit: {
    extract: extractCircuitFences,
    read: (source) => {
      const compiled = compileCircuit(source);
      // 図にできなかった回路図はネットリストが空で返る。読めなかった所として数える。
      return { netlist: compiled.netlist, failed: compiled.tex === null ? Math.max(compiled.errors.length, 1) : compiled.errors.length };
    },
  },
  breadboard: {
    extract: extractBreadboardFences,
    read: (source) => {
      const { netlist, errors } = renderBreadboard(source);
      return { netlist, failed: errors.length };
    },
  },
  perfboard: {
    extract: extractPerfboardFences,
    read: (source) => {
      const { netlist, errors } = renderPerfboard(source);
      return { netlist, failed: errors.length };
    },
  },
  copper: {
    extract: extractCopperFences,
    read: (source) => {
      const { netlist, errors } = renderCopper(source);
      return { netlist, failed: errors.length };
    },
  },
};

/** 図を選ぶ番号は**フェンスの開き記号の行** (各フェンスの CLI の `check` が見出しに出す行と同じ)。 */
export function netFiguresOf(markdown: string, cards?: CardTable): NetFigure[] {
  return Object.entries(READERS)
    .flatMap(([fence, reader]) => reader.extract(markdown).map((block) => ({ fence, reader, ...block })))
    .sort((a, b) => a.line - b.line)
    .map(({ fence, reader, source, line }) => {
      const title = titleOf(source);
      return {
        id: line,
        label: `${line} 行目 ${fence}${title === null ? '' : `「${title}」`}`,
        circuit: fence === 'circuit',
        title,
        ...withCards(cards, () => reader.read(source)),
      };
    });
}
