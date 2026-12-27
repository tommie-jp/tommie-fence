import type { FenceDocument } from '../types.ts';

/** フェンスの本文の中の 1 か所 (行は 1 始まり、桁は 0 始まり)。 */
export type RefSpan = { readonly line: number; readonly column: number; readonly length: number };

/**
 * 配線の端のうち、その部品のピンを指している所の**名前の部分** (`U1.3` の `U1`)。
 * 名前を変えるときは書き換え、部品を消すときはその行ごと消す (指し先の無い線は描けない)。
 */
export function pinRefSpans(lines: readonly string[], doc: FenceDocument, id: string): readonly RefSpan[] {
  const marker = `${id}.`;
  const wireLines = new Set(doc.wires.flatMap((wire) =>
    (wire.line !== null && (wire.from.startsWith(marker) || wire.to.startsWith(marker)) ? [wire.line] : [])));
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...wireLines].flatMap((line) =>
    [...(lines[line - 1] ?? '').matchAll(new RegExp(`(?<![\\w.-])${escaped}(?=\\.\\S)`, 'g'))]
      .map((match) => ({ line, column: match.index, length: id.length })));
}
