import { renderBreadboard, errorText as breadboardErrorText, VERSION as BREADBOARD } from 'breadboard-fence/src/core';
import { renderPerfboard, errorText as perfboardErrorText, VERSION as PERFBOARD } from 'perfboard-fence/src/core';
import { renderCopper, errorText as copperErrorText, VERSION as COPPER } from 'copper-fence/src/core';
import { renderVna, errorText as vnaErrorText, VERSION as VNA } from 'vna-fence/src/core';
import { renderScope, errorText as scopeErrorText, VERSION as SCOPE } from 'scope-fence/src/core';
import { renderSpectrum, errorText as spectrumErrorText, VERSION as SPECTRUM } from 'spectrum-fence/src/core';
import { renderGraph, errorText as graphErrorText, VERSION as GRAPH } from 'graph-fence/src/core';
import { renderLogic, errorText as logicErrorText, VERSION as LOGIC } from 'logic-fence/src/core';
import { VERSION as CIRCUIT } from 'circuit-fence/src/core';
import { withCardsUsed } from 'fence-kit';
import { runCircuit } from './circuit.ts';
import type { Kind } from './kinds.ts';
import { netlistLines } from './ran.ts';
import type { NetRow, Ran, RunOptions } from './ran.ts';

/**
 * 9 つのコアを 1 つの入口にまとめる。**ここと `circuit.ts` だけがコアを知っている。**
 *
 * 返すのは**各フェンスの CLI の `check` が言うのと同じ字**。標準出力に出る行 (見出し・ネットリスト・
 * 読み値) と標準エラーに出る行 (読めなかった所・お知らせ・ERC) を分けて持つ。
 * CLI は console に直に書くので関数を借りられず、言い方をここに写してある。
 * 写しがずれないことは `parity.test.ts` (例の全部で CLI と突き合わせる) が見張る。
 */

type Said<E> = { readonly errors: readonly E[]; readonly notices: readonly E[]; readonly erc?: readonly E[] };

/** 基板の 3 つ (breadboard・perfboard・copper)。見出し → ネットリスト → (寄せた部品) → 言うこと。 */
function boardRan<E>(
  label: string, result: Said<E> & { readonly svg: string; readonly netlist: readonly NetRow[] },
  text: (error: E) => string, extra: readonly string[] = [],
): Ran {
  const errors = result.errors.map(text);
  const notices = result.notices.map(text);
  const erc = (result.erc ?? []).map(text);
  return {
    stdout: [label, ...netlistLines(result.netlist), ...extra],
    stderr: [...errors, ...notices, ...erc],
    failed: errors.length,
    svg: result.svg,
    netlist: result.netlist,
    readings: [],
    errors,
    notices,
    erc,
    circuit: null,
  };
}

/** 計器の画面の 5 つ。見出し → 読み値 → 言うこと。 */
function screenRan<E>(
  label: string, result: Said<E> & { readonly svg: string; readonly readingLines: readonly string[] }, text: (error: E) => string,
): Ran {
  const errors = result.errors.map(text);
  const notices = result.notices.map(text);
  return {
    stdout: [label, ...result.readingLines.map((line) => `  ${line}`)],
    stderr: [...errors, ...notices],
    failed: errors.length,
    svg: result.svg,
    netlist: [],
    readings: result.readingLines,
    errors,
    notices,
    erc: [],
    circuit: null,
  };
}

/** 寄せて描いた部品 (breadboard の CLI が標準出力へ言う)。 */
function relocatedLines(relocated: readonly { readonly id: string; readonly from: readonly string[]; readonly to: readonly string[] }[]): string[] {
  if (relocated.length === 0) return [];
  return [
    '  寄せて描いた部品 (線と同じ穴か、胴の重なり):',
    ...relocated.map(({ id, from, to }) => `    ${id} : ${from.join(' ')} → ${to.join(' ')}`),
  ];
}

/** 1 枚を確かめて、図 (circuit は TeX) まで組む。**同期**。 */
export function runFigure(kind: Kind, source: string, options: RunOptions): Ran {
  const { label, offset, data, cards } = options;
  const lang = options.lang === undefined ? {} : { lang: options.lang };
  const layers = options.layers === true;
  const from = data === undefined ? {} : { data };
  switch (kind) {
    case 'circuit':
      return withCardsUsed(cards, () => runCircuit(source, label, offset, layers)).value;
    case 'breadboard': {
      const result = withCardsUsed(cards, () => renderBreadboard(source, { offset, layers, ...lang })).value;
      return boardRan(label, result, breadboardErrorText, relocatedLines(result.relocated));
    }
    case 'perfboard':
      return boardRan(label, withCardsUsed(cards, () => renderPerfboard(source, { offset, layers, ...lang })).value, perfboardErrorText);
    case 'copper':
      return boardRan(label, renderCopper(source, { offset, layers, ...lang }), copperErrorText);
    case 'vna':
      return screenRan(label, renderVna(source, { offset, ...from, ...lang }), vnaErrorText);
    case 'scope':
      return screenRan(label, renderScope(source, { offset, ...from, ...lang }), scopeErrorText);
    case 'spectrum':
      return screenRan(label, renderSpectrum(source, { offset, ...from, ...lang }), spectrumErrorText);
    case 'graph':
      return screenRan(label, renderGraph(source, { offset, ...from, ...lang }), graphErrorText);
    case 'logic':
      return screenRan(label, renderLogic(source, { offset, ...lang }), logicErrorText);
  }
}

/** 各コアの版。結果に必ず添える (どの版の文法で確かめたかを残す)。 */
export const CORE_VERSIONS: Readonly<Record<Kind, string>> = {
  circuit: CIRCUIT,
  breadboard: BREADBOARD,
  perfboard: PERFBOARD,
  copper: COPPER,
  vna: VNA,
  scope: SCOPE,
  spectrum: SPECTRUM,
  graph: GRAPH,
  logic: LOGIC,
};
