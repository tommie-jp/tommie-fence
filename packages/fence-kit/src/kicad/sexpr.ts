/**
 * KiCad の S 式 (`.kicad_sym`) を木にする (52 の docs/197 の段 A1)。
 *
 * **字を読むだけの純関数**。ファイルは呼ぶ側が読む。他人の書いたファイルを読む前提なので、
 * 大きさと深さに上限を置き、壊れた所は行番号つきで断る。
 */

/** 木の節。素の語と引用符の字は、どちらも string (KiCad は見出しの語を引用符で書かない)。 */
export type SNode = string | SList;
export type SList = {
  readonly line: number;
  readonly items: readonly SNode[];
  /** 原文での場所 (開き括弧から、閉じ括弧の次まで)。記号を逐語で切り出すのに使う。 */
  readonly from: number;
  readonly to: number;
};

type Open = { line: number; items: SNode[]; from: number; to: number };

export type SexprResult =
  | { readonly ok: true; readonly value: SList }
  | { readonly ok: false; readonly error: string; readonly line: number };

/** 1 つの記号のファイルは大きくても 1 MB 弱 (KiCad 10 の公式ライブラリで最大 906 KB)。 */
export const KICAD_LIMITS = { bytes: 2_000_000, depth: 64 } as const;

const TOKEN = /[ \t\r]*(?:(\n)|(\()|(\))|"((?:[^"\\]|\\[\s\S])*)"|([^\s()"]+))/y;

const unescape = (text: string): string => text.replace(/\\(["\\])/g, '$1').replace(/\\n/g, '\n');

export const isList = (node: SNode | undefined): node is SList => typeof node === 'object';

export function parseSexpr(text: string): SexprResult {
  if (text.length > KICAD_LIMITS.bytes) {
    return { ok: false, error: `S 式が大きすぎます (${KICAD_LIMITS.bytes} 字まで)`, line: 1 };
  }
  const root: SNode[] = [];
  const stack: { readonly items: SNode[]; readonly node: Open }[] = [];
  let current = root;
  let line = 1;
  TOKEN.lastIndex = 0;

  while (TOKEN.lastIndex < text.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (match === null) {
      // 残りが空白だけなら終わり。そうでなければ閉じていない引用符。
      if (text.slice(start).trim() === '') break;
      return { ok: false, error: '引用符 " が閉じていません', line };
    }
    if (match[1] !== undefined) {
      line += 1;
    } else if (match[2] !== undefined) {
      if (stack.length >= KICAD_LIMITS.depth) return { ok: false, error: `括弧が深すぎます (${KICAD_LIMITS.depth} 段まで)`, line };
      const node: Open = { line, items: [], from: TOKEN.lastIndex - 1, to: text.length };
      current.push(node);
      stack.push({ items: current, node });
      current = node.items;
    } else if (match[3] !== undefined) {
      const outer = stack.pop();
      if (outer === undefined) return { ok: false, error: '閉じ括弧 ) が多すぎます', line };
      outer.node.to = TOKEN.lastIndex;
      current = outer.items;
    } else if (match[4] !== undefined) {
      current.push(unescape(match[4]));
      line += match[4].split('\n').length - 1;
    } else if (match[5] !== undefined) {
      current.push(match[5]);
    }
  }

  const open = stack.at(-1);
  if (open !== undefined) return { ok: false, error: '括弧 ( が閉じていません', line: open.node.line };
  const first = root[0];
  if (!isList(first) || root.length !== 1) return { ok: false, error: 'S 式は 1 つの括弧で始まり、そこで終わります', line: 1 };
  return { ok: true, value: first };
}

/** 見出しの語が `head` の子を全部。 */
export const childrenOf = (list: SList, head: string): readonly SList[] =>
  list.items.filter((item): item is SList => isList(item) && item.items[0] === head);

/** 見出しの語が `head` の最初の子。 */
export const childOf = (list: SList | undefined, head: string): SList | undefined =>
  list?.items.find((item): item is SList => isList(item) && item.items[0] === head);

/** 節の k 番目 (見出しが 0) の字。字でなければ undefined。 */
export const wordAt = (list: SList | undefined, index: number): string | undefined => {
  const item = list?.items[index];
  return typeof item === 'string' ? item : undefined;
};

/** 節の k 番目の数。読めなければ `fallback`。 */
export const numberAt = (list: SList | undefined, index: number, fallback = 0): number => {
  const word = wordAt(list, index);
  const value = word === undefined ? Number.NaN : Number(word);
  return Number.isFinite(value) ? value : fallback;
};
