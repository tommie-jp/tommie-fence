import { isSafeKicadName } from './symbol.ts';

/**
 * 全部の記号を 1 つのファイルに持つライブラリ (`Timer.kicad_sym`。KiCad 9 までと、KiCad 10 の配布版) から、
 * 記号を**逐語で**切り出す (52 の docs/197 の段 B4)。
 *
 * 大きい物は 16 MB あるので木にしない。括弧と引用符だけを数えて、1 段目の `(symbol "名前" …)` の範囲を取る。
 * **変えるのは改行だけ** (Windows の配布物は CRLF。LF にそろえる)。切り出した 1 個は、KiCad 10 の `*.kicad_symdir/` の中の 1 ファイルと同じ形 (ライブラリの頭 + 記号 1 つ) にする。
 */

/** 1 つのライブラリの字数の上限 (公式で最大の STM32H7 が 16 MB)。 */
export const KICAD_LIBRARY_LIMIT = 64_000_000;
/** 親を辿る段数 (`symbol.ts` と同じ考え)。 */
const MAX_PARENTS = 4;

export type KicadLibraryScan = {
  /** 最初の記号の前まで (`(kicad_symbol_lib (version …) …`)。 */
  readonly head: string;
  /** 記号の名前 → 字の範囲。 */
  readonly ranges: ReadonlyMap<string, readonly [number, number]>;
};

const [OPEN, CLOSE, QUOTE, ESCAPE] = [40, 41, 34, 92];
const SYMBOL = /\(symbol\s+"((?:[^"\\]|\\.)*)"/y;

/** 1 段目の記号の範囲を数える。ライブラリでない・途中で切れているなら理由。 */
export function scanKicadLibrary(text: string): KicadLibraryScan | string {
  if (text.length > KICAD_LIBRARY_LIMIT) return `ライブラリが大きすぎます (${KICAD_LIBRARY_LIMIT / 1_000_000} MB まで)`;
  if (!/^\s*\(kicad_symbol_lib\b/.test(text.slice(0, 200))) return 'kicad_symbol_lib で始まっていません (KiCad 6 以降の .kicad_sym だけを読みます)';
  const ranges = new Map<string, readonly [number, number]>();
  let [depth, start, first] = [0, -1, -1];
  let name: string | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === QUOTE) {
      index += 1;
      while (index < text.length && text.charCodeAt(index) !== QUOTE) index += text.charCodeAt(index) === ESCAPE ? 2 : 1;
    } else if (code === OPEN) {
      if (depth === 1) {
        SYMBOL.lastIndex = index;
        name = SYMBOL.exec(text)?.[1] ?? null;
        start = index;
        if (name !== null && first < 0) first = index;
      }
      depth += 1;
    } else if (code === CLOSE) {
      depth -= 1;
      if (depth === 1 && name !== null) ranges.set(name, [start, index + 1]);
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return '括弧が閉じていません (ファイルが途中で切れています)';
  return { head: first < 0 ? text : text.slice(0, first), ranges };
}

export type KicadExtract =
  | { readonly ok: true; readonly files: readonly { readonly name: string; readonly text: string }[] }
  | { readonly ok: false; readonly error: string };

/** 記号 1 つと `extends` の親を、1 記号 1 ファイルの形で切り出す。先頭が頼まれた記号。 */
export function extractKicadSymbol(library: string, name: string): KicadExtract {
  const scan = scanKicadLibrary(library);
  if (typeof scan === 'string') return { ok: false, error: scan };
  const files: { name: string; text: string }[] = [];
  let wanted: string | undefined = name;
  while (wanted !== undefined) {
    if (!isSafeKicadName(wanted)) return { ok: false, error: `記号の名前 ${JSON.stringify(wanted)} は使えません (英数字と _ . + - # だけ)` };
    if (files.length > MAX_PARENTS || files.some((file) => file.name === wanted)) return { ok: false, error: `${name} の extends が深すぎるか、輪になっています` };
    const range = scan.ranges.get(wanted);
    if (range === undefined) return { ok: false, error: files.length === 0 ? `記号 ${wanted} がありません` : `${name} の親 ${wanted} がありません` };
    const block = library.slice(range[0], range[1]);
    files.push({ name: wanted, text: `${scan.head}${block}\n)\n`.replaceAll('\r\n', '\n') });
    wanted = kicadParentOf(block);
  }
  return { ok: true, files };
}

/** 記号の塊の `(extends "親")`。引用符の中の字を拾わないよう、記号の直下の先頭にある物だけを見る (KiCad はここにだけ書く)。 */
export const kicadParentOf = (block: string): string | undefined =>
  /^\s*(?:\(kicad_symbol_lib\s*(?:\((?!symbol\b)[^()]*\)\s*)*)?\(symbol\s+"(?:[^"\\]|\\.)*"\s*\(extends\s+"((?:[^"\\]|\\.)*)"\s*\)/.exec(block)?.[1];
