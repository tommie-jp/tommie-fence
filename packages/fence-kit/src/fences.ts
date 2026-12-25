import { isFenceOf } from './fenceNames.ts';
import { normalizeNewlines } from './newlines.ts';

export type FenceBlock = {
  /** フェンスの中身 (末尾は改行で終わる)。 */
  readonly source: string;
  /** 開き記号が書かれた行 (1 始まり)。 */
  readonly line: number;
  /**
   * フェンスの一覧 (`FenceEntry`) で選ばれている項目の行。書かなければ `line`。
   * **1 つのフェンスを何項目かに分けて見せる** `sheets:` の図 (`withSheets`) だけが使う。
   */
  readonly entry?: number;
};

// 情報文字列は `[^]*` で受ける (`.` は U+2028 などの行の区切りに当たらない)。`(.*)$` と書くと、行の中に U+2028 が 1 つあるだけで
// 手前の `\s*` が 1 字ずつ戻り、長い空白の並びで長さの 2 乗の時間がかかる (10 万字の 1 行で 23 秒)。
// markdown-it も行を `\n` でしか割らないので、U+2028 を含む行も開き記号として読む。
const FENCE_LINE = /^(\s{0,3})(`{3,}|~{3,})\s*([^]*)$/;
const CLOSING_LINE = /^\s{0,3}(`{3,}|~{3,})\s*$/;

type OpenFence = {
  readonly char: string;
  readonly length: number;
  readonly indent: number;
  readonly isTarget: boolean;
  readonly startLine: number;
  readonly body: string[];
};

const stripIndent = (line: string, indent: number): string => {
  let removed = 0;
  while (removed < indent && line[removed] === ' ') removed += 1;
  return line.slice(removed);
};

/**
 * Markdown から、指定した言語のフェンスだけを取り出す。
 * markdown-it を通さずに使えるので、CLI や別アプリのサーバー側描画から呼べる。
 *
 * `language` はフェンスの情報文字列の**先頭の語**と突き合わせる
 * (` ```circuit title=... ` のように後ろに語が続いてもよい)。**別名も拾う** —
 * `'bread'` でも `'breadboard'` でも、両方の綴りのフェンスが返る (`fenceNames.ts`)。
 * 各パッケージは自分の言語を渡す薄い包みを持つ (`extractCircuitFences` など)。
 */
export function extractFences(markdown: string, language: string): FenceBlock[] {
  const blocks: FenceBlock[] = [];
  let open: OpenFence | null = null;

  // 読む前に改行を揃える。CRLF のままだと開き記号の行が `(.*)$` に
  // 引っかからず、フェンスを 1 つも見つけないまま黙って終わる。
  for (const [index, raw] of normalizeNewlines(markdown).split('\n').entries()) {
    if (open) {
      const closing = CLOSING_LINE.exec(raw);
      const marker = closing?.[1];
      if (marker && marker[0] === open.char && marker.length >= open.length) {
        if (open.isTarget) blocks.push({ source: open.body.join(''), line: open.startLine });
        open = null;
        continue;
      }
      open.body.push(`${stripIndent(raw, open.indent)}\n`);
      continue;
    }

    const opening = FENCE_LINE.exec(raw);
    if (!opening) continue;
    const [, indent = '', fence = '', info = ''] = opening;
    open = {
      char: fence[0] ?? '`',
      length: fence.length,
      indent: indent.length,
      isTarget: isFenceOf(info, language),
      startLine: index + 1,
      body: [],
    };
  }

  if (open?.isTarget) blocks.push({ source: open.body.join(''), line: open.startLine });

  return blocks;
}

/**
 * 1 枚の図を書き出すときのファイル名 (拡張子を除く)。
 *
 * 1 つの `.md` に図が 2 枚以上あるときだけ連番を付ける。CLI が書き出す名前で
 * あり、`.md` に貼る画像の名前であり、スナップショットの期待値を探す名前でも
 * あるので、**規則はここにだけ置く** (3 通りに書き写していた経緯がある)。
 */
export const outputStem = (stem: string, index: number, count: number): string =>
  count === 1 ? stem : `${stem}-${index + 1}`;
