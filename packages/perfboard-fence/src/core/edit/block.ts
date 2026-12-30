import { REWRITE_REFUSAL, blockEndOf, entryOf } from 'fence-kit';
import type { PartSpec } from '../types.ts';

/**
 * 入れ子で書いた部品 (`pins:` を持つ `dipN` `sipN`) の、本文の中の場所。
 *
 * **1 行の部品と違い、穴は名前の行に無い。** 動かす側・光らせる側・節点を数える側が、
 * 穴の書かれた行をここから引く。
 */

/** 入れ子の部品には効かない操作 (回す・裏返す・写す) の断り。 */
export const BLOCK_REFUSAL = REWRITE_REFUSAL;

/** その部品の行 (1 始まり)。1 行で書いた部品は 1 つだけ。 */
export function linesOfPart(lines: readonly string[], part: PartSpec): readonly number[] {
  if (part.line === null) return [];
  const { line } = part;
  if (part.block !== true) return [line];
  return Array.from({ length: blockEndOf(lines, line) - line + 1 }, (_, index) => line + index);
}

/** `holes:` の鍵 (引用符で囲んでもよい) と、同じ行に書いた値。値が次の行からなら 2 つ目は空。 */
const HOLES = /(?:^|[\s{,])(["']?)holes\1\s*:(?:\s+|(?=\[)|$)(\[[^\]]*\]|[^\s,}]+)?/;
/** 並びを次の行から書いたときの 1 項目 (`- c3`)。 */
const ITEM = /^\s*-\s+(\S+)/;

/** 行末のコメントを空白にする (桁は動かさない)。 */
const uncommented = (text: string): string => text.replace(/(^|\s)#.*$/, (found) => ' '.repeat(found.length));

/** `value` のほかを空白にした行。引用符も空白にする (穴の綴りだけを残す)。 */
const only = (text: string, start: number, value: string): string =>
  `${' '.repeat(start)}${value.replace(/["']/g, ' ')}${' '.repeat(Math.max(0, text.length - start - value.length))}`;

export type HolesLine = { readonly lineNumber: number; readonly text: string };

/**
 * 穴の書かれた行。入れ子なら `holes:` の値のほかを空白にして返す (桁は動かさない) —
 * `pins:` の `A1` のような名前を、穴の綴りと取り違えないため。見つからなければ null。
 */
export function holesLineOf(lines: readonly string[], part: PartSpec): HolesLine | null {
  if (part.line === null) return null;
  if (part.block !== true) {
    const text = lines[part.line - 1];
    return text === undefined ? null : { lineNumber: part.line, text };
  }
  let isBelowKey = false;
  for (const lineNumber of linesOfPart(lines, part)) {
    const whole = uncommented(lines[lineNumber - 1] ?? '');
    if (isBelowKey) {
      if (whole.trim() === '') continue;
      const item = ITEM.exec(whole);
      return item?.[1] === undefined ? null : { lineNumber, text: only(whole, item[0].length - item[1].length, item[1]) };
    }
    // 名前の行は、その部品の範囲だけを見る (フロー形式で隣に別の部品が並ぶことがある)。
    const own = lineNumber === part.line ? entryOf(lines, lineNumber, part.id) : null;
    const text = own === null ? whole : `${' '.repeat(own.start)}${whole.slice(own.start, own.end)}`;
    const found = HOLES.exec(text);
    if (found === null) continue;
    const value = found[2];
    if (value !== undefined) return { lineNumber, text: only(whole, found.index + found[0].length - value.length, value) };
    isBelowKey = true;
  }
  return null;
}
