import type { Kind } from './kinds.ts';

/**
 * 手引きと例の置き場の形。**中身は各フェンスの `docs/` と `examples/` そのもの** — ここに写しを持たない。
 * 描き方の流儀 (`drawing`) だけは、別のリポジトリのスキルの本文 (`host/drawing.ts`)。
 * 束ねるときに集めて `dist/library.json` に書き、起動のときに読む (`host/library.ts`)。
 */
export type LibraryDoc = {
  /** 道具の引数に書く名前 (`syntax` `cheatsheet` など。ファイル名から番号と拡張子を落としたもの)。 */
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /** 別のリポジトリから来た文書の、名前と版 (`readable-schematic 0.8.1`)。ここの文書には無い。 */
  readonly source?: string;
};

export type LibraryExample = {
  /** 道具の引数に書く名前 (`00-led` など。ファイル名から拡張子を落としたもの)。 */
  readonly name: string;
  readonly title: string;
  /** 図の枚数。 */
  readonly figures: number;
  readonly text: string;
};

export type KindLibrary = {
  readonly docs: readonly LibraryDoc[];
  readonly examples: readonly LibraryExample[];
  /** 例の `data:` が読む隣のファイル (名前 → 中身)。 */
  readonly files: Readonly<Record<string, string>>;
};

export type Library = Readonly<Record<Kind, KindLibrary>>;

/** 文書の節。見出しから、同じ深さか浅い次の見出しの手前まで。 */
export type Section = {
  /** 見出しの深さ (`#` の数)。 */
  readonly level: number;
  readonly title: string;
  /** 節の中身 (見出しの行を含む)。 */
  readonly text: string;
};

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/** その文書の 1 つ目の見出し。無ければ空。 */
export const titleOf = (text: string): string => sectionsOf(text)[0]?.title ?? '';

/**
 * 文書を節に分ける。**フェンスの中の `#` は見出しではない** — 例の YAML は 1 行目に
 * `# ブレッドボード図 (…)` という注を持つので、数えると目次が例の注で埋まる。
 */
export function sectionsOf(text: string): Section[] {
  const lines = text.split('\n');
  const heads: { level: number; title: string; at: number }[] = [];
  let open: string | null = null;
  for (const [at, line] of lines.entries()) {
    const fence = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      if (open === null) open = fence;
      else if (fence.startsWith(open)) open = null;
      continue;
    }
    if (open !== null) continue;
    const heading = HEADING.exec(line);
    if (heading !== null) heads.push({ level: (heading[1] ?? '').length, title: heading[2] ?? '', at });
  }
  return heads.map((head, index) => {
    const next = heads.slice(index + 1).find((later) => later.level <= head.level);
    return { level: head.level, title: head.title, text: lines.slice(head.at, next?.at ?? lines.length).join('\n').trimEnd() };
  });
}
