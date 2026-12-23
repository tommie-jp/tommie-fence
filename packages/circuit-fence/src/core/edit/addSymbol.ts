import { insertPart } from './insert.ts';
import { fenceAt } from './map.ts';
import { parseAddress } from '../model/address.ts';
import { applyRewrite, withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';

/**
 * 探した KiCad の記号を Markdown に足す場所と字を決める純関数 (52 の docs/197 の期 C)。拡張と playground が使う。
 *
 * カーソルが circuit フェンスの中なら、そのフェンスの `parts:` に 1 行足す。外なら、カーソルの行の後ろに
 * フェンスを 1 本作る。番地は、前に置いた記号と重なりにくい所にするだけ (動かすのはマップか手で)。
 */
export type SymbolToAdd = { readonly ref: string; readonly prefix: string; readonly units: number };

export type Added =
  /** フェンスの本文を丸ごと置き換える。`fenceLine` は開き記号の行 (1 始まり)、`count` は今の本文の行数。 */
  | { readonly kind: 'body'; readonly id: string; readonly fenceLine: number; readonly count: number; readonly body: readonly string[] }
  /** カーソルの行の終わりに改行して足す行。 */
  | { readonly kind: 'fence'; readonly id: string; readonly lines: readonly string[] }
  | { readonly kind: 'problem'; readonly message: string };

/** 置き始めの番地と、次の記号までの間 (番地の数)、縦に並べる数。 */
const [START_X, START_Y, GAP, ROWS] = [5, 4, 6, 4];

function placeFor(source: string): string {
  const count = source.match(/^\s*[\w-]+:\s*kicad\s/gm)?.length ?? 0;
  return `${START_X + Math.floor(count / ROWS) * GAP},${START_Y + (count % ROWS) * GAP}`;
}

/** 空いている番号の ID。ユニットに分かれた記号は 1 つ目のユニット (`U1A`)。 */
function idFor(source: string, { prefix, units }: SymbolToAdd): string {
  const used = new Set([...source.matchAll(new RegExp(`(?:^|[\\s{,])${prefix}(\\d+)[A-Z]?:`, 'gm'))].map((found) => Number(found[1])));
  let number = 1;
  while (used.has(number)) number += 1;
  return `${prefix}${number}${units > 1 ? 'A' : ''}`;
}

/** `addSymbol` の答えを全文に当てる (エディタを持たないホストのため)。 */
export function applyAdded(markdown: string, line: number, added: Exclude<Added, { readonly kind: 'problem' }>): string {
  const lines = markdown.split('\n');
  const [from, count, put] = added.kind === 'body' ? [added.fenceLine, added.count, added.body] : [line, 0, added.lines];
  return [...lines.slice(0, from), ...put, ...lines.slice(from + count)].join('\n');
}

export function addSymbol(markdown: string, line: number, symbol: SymbolToAdd, cards: CardTable | undefined): Added {
  const fence = fenceAt(markdown, line);
  if (fence === null) {
    const id = idFor('', symbol);
    const isBlank = (text: string | undefined): boolean => text === undefined || text.trim() === '';
    const lines = markdown.split(/\r?\n/);
    return {
      kind: 'fence', id,
      lines: [...(isBlank(lines[line - 1]) ? [] : ['']), '```circuit', 'parts:', `  ${id}: kicad ${placeFor('')} ${symbol.ref}`, '```', ...(isBlank(lines[line]) ? [] : [''])],
    };
  }
  const id = idFor(fence.source, symbol);
  const at = parseAddress(placeFor(fence.source));
  if (at === null) return { kind: 'problem', message: '置く番地を決められませんでした' };
  // 手元の写しを知らないと、足した行が「無い記号」と読まれる。
  const result = withCards(cards, () => insertPart(fence.source, { id, type: 'kicad', at: [at], value: symbol.ref }));
  if (!result.ok) return { kind: 'problem', message: result.error.message };
  const linesOf = (source: string): readonly string[] => (source === '' ? [] : source.replace(/\n$/, '').split('\n'));
  return { kind: 'body', id, fenceLine: fence.line, count: linesOf(fence.source).length, body: linesOf(applyRewrite(fence.source, result.value)) };
}
