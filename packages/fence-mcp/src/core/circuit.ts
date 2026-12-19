import {
  attachSourceText, compileCircuit, errorLine, finishSvg, LIGHT_THEME, messageLine, shiftErrors, snippetLines,
} from 'circuit-fence/src/core';
import type { CompileResult, FenceError } from 'circuit-fence/src/core';
import { texErrors } from 'circuit-fence/src/core/tex/texLog.ts';
import type { RenderOutcome } from 'circuit-fence/queue';
import { netlistLines } from './ran.ts';
import type { Ran } from './ran.ts';

/**
 * circuit の 1 枚。**確かめるところまでは同期** (ほかの 8 つと同じ)。図にするには WASM の TeX が
 * 要るので、ここでは TeX まで組んで返し、描くのは `tex.ts` (非同期・1 枚ずつ)。
 *
 * 言い方は `circuit-fence check` の写し (`cli/main.ts` の `checkJob` と `cli/report.ts`)。
 */

/** TeX まで組めた図。描いた後の仕上げ (注釈・色・大きさ) に要るものを一緒に持つ。 */
export type CircuitDrawing = {
  readonly tex: string;
  readonly source: string;
  readonly offset: number;
  readonly compiled: Pick<CompileResult, 'lineMap' | 'notes' | 'theme' | 'width' | 'drawn'>;
};

/** 読めなかった行 1 件 (CLI の `reportErrors` の 1 件ぶん)。 */
const errorEntry = (error: FenceError): string =>
  [`  ${errorLine(error)}`, ...snippetLines(error).map((row) => `  ${row}`)].join('\n');

/** お知らせ 1 件 (CLI の `reportNotices` の 1 件ぶん)。ERC もこの形で出る。 */
const noticeEntry = (notice: FenceError): string =>
  [`  お知らせ: ${messageLine(notice)}`, ...snippetLines(notice).map((row) => `  ${row}`)].join('\n');

const checkHeading = (label: string, unread: number): string =>
  (unread === 0 ? `${label}: 読めました` : `${label}: ${unread} 件読めませんでした`);

export function runCircuit(source: string, label: string, offset: number): Ran {
  const compiled = compileCircuit(source, { erc: true, draw: true });
  const errors = shiftErrors(compiled.errors, offset).map(errorEntry);
  const base = { svg: '', readings: [], errors };

  if (compiled.tex === null) {
    return {
      ...base,
      stdout: [],
      stderr: [`circuit: ${label}: 図にできませんでした`, ...errors],
      failed: Math.max(errors.length, 1),
      netlist: [],
      notices: [],
      erc: [],
      circuit: null,
    };
  }

  const notices = shiftErrors(compiled.notices, offset).map(noticeEntry);
  const erc = shiftErrors(compiled.erc, offset).map(noticeEntry);
  return {
    ...base,
    stdout: [checkHeading(label, errors.length), ...netlistLines(compiled.netlist)],
    stderr: [...errors, ...notices, ...erc],
    failed: errors.length,
    netlist: compiled.netlist,
    notices,
    erc,
    circuit: { tex: compiled.tex, source, offset, compiled },
  };
}

/** TeX が落ちたときに言うこと (CLI の `runJob` と同じ引き戻し方)。 */
export function texFailureLines(drawing: CircuitDrawing, outcome: Exclude<RenderOutcome, { ok: true }>): string[] {
  const raw = outcome.kind === 'tex-log'
    ? texErrors(outcome.log, drawing.compiled.lineMap, outcome.preambleLines)
    : [{ message: outcome.message, line: null }];
  const failures = shiftErrors(attachSourceText(raw, drawing.source), drawing.offset).map(errorEntry);
  return failures.length > 0 ? failures : ['  TeX が図を描けませんでした'];
}

/**
 * 描けた SVG に、プレビューと同じ注釈・色・大きさを当てる。自前で描いた図 (`drawn`。52 の docs/185) は
 * 注釈の字がもう入っているので差し込まない。
 */
export const finishCircuit = (drawing: CircuitDrawing, svg: string): string =>
  finishSvg(svg, {
    notes: (drawing.compiled.drawn ?? null) === null ? drawing.compiled.notes : [],
    theme: drawing.compiled.theme,
    width: drawing.compiled.width,
  });

const ROOT_TAG = /<svg\b[^>]*\sviewBox="([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)"[^>]*>/;

/**
 * PNG に焼く前に、下地を敷いて線の色を決める (`circuit-fence` の `scripts/figures.mjs` と同じ手順)。
 *
 * 既定のテーマ `auto` の線は `currentColor` で、読み手の文字色を拾う。画像にするときは拾う先が
 * 無いので、明るい地に決め打ちする。地の色だけ書いた図も、線は明るい地の色にする。
 */
export function paintCircuit(drawing: CircuitDrawing, svg: string): string {
  const { theme } = drawing.compiled;
  const ink = theme.followsEditor || theme.ink === 'currentColor' ? LIGHT_THEME.ink : theme.ink;
  const paper = theme.followsEditor ? LIGHT_THEME.paper : theme.paper;
  const root = ROOT_TAG.exec(svg);
  if (root === null) return svg.replaceAll('"currentColor"', `"${ink}"`);
  const [tag, x, y, width, height] = root;
  const backdrop = `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${paper}"/>`;
  // 下地を差し込んでから色を落とす。色は属性の値だけを見る (注釈の字に同じ語を書かれても触らない)。
  return svg.replace(tag, `${tag}${backdrop}`).replaceAll('"currentColor"', `"${ink}"`);
}
