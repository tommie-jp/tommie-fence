import { extractFences } from 'fence-kit';
import { FENCE_NAME, KINDS } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { LIMITS } from './limits.ts';

/**
 * 道具が受け取る文書と、そこから取り出す図。
 *
 * 文書は 2 通り: **Markdown** (フェンスを取り出す。CLI に `.md` を渡すのと同じ) と、
 * **丸ごと 1 枚の図** (種類とフェンスの中身。CLI に `.yaml` を渡すのと同じ)。
 * CLI はフェンスごとに別のコマンドだが、ここは 1 本の Markdown から 9 つ全部を拾う
 * (教科書の 1 節には回路図・ブレッドボード図・基板図が並ぶ)。
 */
export type Doc =
  | { readonly whole: false; readonly name: string; readonly markdown: string }
  | { readonly whole: true; readonly name: string; readonly kind: Kind; readonly source: string };

export type Job = {
  /** 文書の中で何枚目か (1 始まり。書いてある順)。 */
  readonly index: number;
  readonly kind: Kind;
  readonly source: string;
  /** CLI と同じ見出し (`<名前> (<行> 行目)`。丸ごと 1 枚の図は名前だけ)。 */
  readonly label: string;
  /** フェンスの開き記号の行。丸ごと 1 枚の図は 0。 */
  readonly line: number;
};

/** 文書から図を書いてある順に並べる。多すぎる分は `dropped` に数える。 */
export function jobsOf(doc: Doc): { readonly jobs: readonly Job[]; readonly dropped: number } {
  if (doc.whole) {
    return { jobs: [{ index: 1, kind: doc.kind, source: doc.source, label: doc.name, line: 0 }], dropped: 0 };
  }
  const found = KINDS.flatMap((kind) =>
    extractFences(doc.markdown, FENCE_NAME[kind]).map((fence) => ({ kind, source: fence.source, line: fence.line })))
    .sort((a, b) => a.line - b.line);
  const jobs = found.slice(0, LIMITS.figures).map((fence, index) => ({
    ...fence, index: index + 1, label: `${doc.name} (${fence.line} 行目)`,
  }));
  return { jobs, dropped: found.length - jobs.length };
}
