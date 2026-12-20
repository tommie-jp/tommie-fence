import type { MarkdownIt } from 'markdown-it';
import { allPlugins } from './markdownItPlugin.ts';
import type { NeighborReaders } from './neighborData.ts';
import type { CardReader } from 'fence-kit';
import type { ImageAfterFenceOptions } from './imageAfterFence.ts';

export type Wiring = {
  /** フェンスの直後の GitHub 用の画像をどう出すか (設定と見出しの訳は入口が持つ)。 */
  readonly imageAfterFence: ImageAfterFenceOptions;
  /**
   * vna の `data:` (Touchstone) と scope・spectrum・graph の `data:` (CSV) を読む口。**デスクトップだけが
   * 持つ** — 描いている文書の隣のファイルを読む。web 版は持たない (フェンスが「読めません」と言う)。
   */
  readonly readers?: NeighborReaders;
  /** 部品カードを訊く口 (52 の docs/158)。**デスクトップだけ** — 文書の上の `.tommie-fence/parts/` を読む。 */
  readonly cards?: CardReader;
};

/**
 * 拡張の組み立て。外の世界に触るもの (プレビューへの指示) は入口から
 * 渡してもらう。ここから下は vscode を知らない。
 *
 * **プレビューは 9 つとも 1 つの `extendMarkdownIt` で登録する** —
 * VS Code は拡張ごとに 1 回しか呼ばない (52 の docs/19)。
 * 回路図も TeX を使わずにその場で描くので (52 の docs/182)、描き上がりを待って描き直させる仕組みは要らない。
 */
export function activateWith(wiring: Wiring) {
  return {
    extendMarkdownIt(md: MarkdownIt): MarkdownIt {
      return allPlugins(wiring.imageAfterFence, wiring.readers, wiring.cards)(md);
    },
  };
}
