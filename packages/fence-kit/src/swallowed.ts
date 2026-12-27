import { YAML_START, readYamlLine } from './editor/scanYaml.ts';
import type { YamlState } from './editor/scanYaml.ts';

/**
 * 値の途中で YAML のコメントになった字。
 *
 * `title: LED #1 を光らせる` の `#1` から後ろは、YAML がコメントとして落とす。配線の行の `#ff8800` も同じ。
 * YAML としては正しいので誰も断らず、**題が切れ、色が消えても `check` は通ってしまう**。
 *
 * 本当のコメントとは字面で分ける。`#` のすぐ後ろが字か数なら、値のつもりだったかもしれないので言う。
 * 空白を置いた `# 説明` や飾りの `#---` は言わない。
 */

/** お知らせ 1 件。`line` はフェンスの中の 1 始まり。 */
export type SwallowedNote = { readonly line: number; readonly message: string };

/** お知らせに写す語の長さ。どの `#` のことかが分かれば足りる。 */
const SHOWN = 20;

/** 続く行が字のまま読まれる形 (`title: |` や `- >-`)。 */
const OPENS_BLOCK = /[:-][ \t]+[|>][-+0-9]*$/;

const indentOf = (line: string): number => line.length - line.trimStart().length;

const shorten = (word: string): string => {
  const chars = [...word];
  return chars.length > SHOWN ? `${chars.slice(0, SHOWN).join('')}…` : word;
};

export function swallowedNotes(source: string): SwallowedNote[] {
  const notes: SwallowedNote[] = [];
  let state: YamlState = YAML_START;
  /** 字のまま読む塊の中なら、それを開いた行の字下げ。 */
  let block: number | null = null;

  source.split('\n').forEach((line, index) => {
    if (block !== null) {
      if (line.trim() === '' || indentOf(line) > block) return;
      block = null;
    }

    // YAML の空白は半角とタブだけ。全角の空白の後ろの `#` は字なので、数え方をそろえる (桁は変えない)。
    const read = readYamlLine(line.replace(/[^\S \t]/g, '_'), state);
    state = read.after;
    const value = line.slice(0, read.comment).trimEnd();
    if (OPENS_BLOCK.test(value)) block = indentOf(line);

    if (!/^#[\p{L}\p{N}]/u.test(line.slice(read.comment, read.comment + 3))) return;
    const last = value.length - 1;
    // 値がまだ無い (行ごとのコメント・`parts: #…`) か、値が閉じている (引用符) なら、切れた字は無い。
    if (value === '' || value.endsWith(':') || value.trim() === '-' || read.quoted[last] === true) return;
    // フロー形式の括弧と `,` の後ろも、値は切れていない。括弧の外なら、同じ字でも値の一部。
    if (/[,[{]$/.test(value) && read.after.depth > 0) return;
    if (/[\]}]$/.test(value) && (read.depths[last] ?? 0) > 0) return;

    const word = shorten(line.slice(read.comment).split(/\s/, 1)[0] ?? '');
    notes.push({
      line: index + 1,
      message: `${word} から後ろは YAML のコメントになり、読んでいません (字として書くなら値ごと "…" で囲みます。コメントなら # の後ろに空白を入れます)`,
    });
  });
  return notes;
}
