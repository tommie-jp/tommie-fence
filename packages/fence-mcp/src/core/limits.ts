/**
 * 入力と出力の上限。**上限を置いていない数はいつか無限になる** (各コアの `limits.ts` と同じ考え)。
 *
 * 描画は同期処理で、TeX は途中で止められない。1 回の呼び出しで抱える量をここで切る。
 */
export const LIMITS = {
  /** Markdown 1 本の字数。 */
  markdownChars: 400_000,
  /** フェンス 1 枚の字数 (`kind` + `source` で渡すとき)。 */
  sourceChars: 100_000,
  /** 見出しに使う名前の字数。 */
  nameChars: 80,
  /** 1 本の文書から読む図の枚数。 */
  figures: 100,
  /** `files` (`data:` が読む隣のファイル) の数と、1 つの大きさ。大きさは各コアの上限と同じ。 */
  files: 8,
  fileBytes: 1_000_000,
  /** `cards` (引数で渡す部品カード) の枚数。1 枚の大きさは part-card が決める (64 KB)。 */
  cards: 50,
  /** `fence_compare` の `same` の数と、1 つの字数。 */
  same: 50,
  sameChars: 80,
  /** `fence_parts` が 1 回に全部の欄を返す部品の数と、名前だけ並べる数。 */
  parts: 8,
  /** `fence_parts` が添える KiCad の記号の数と、1 つの文書のためにライブラリから読む記号の数。 */
  kicadHits: 10,
  kicadSymbols: 40,
  partNames: 60,
  /** `fence_parts` の探す言葉の字数。 */
  queryChars: 80,
  /** `fence_examples` の探す言葉と、`fence_guide` の節の見出しの字数。フェンスの 1 行や長い見出しをそのまま渡せる長さ。 */
  phraseChars: 200,
  /** 手元のファイルを `path` で読むときの大きさ。 */
  pathBytes: 2_000_000,
  /** 1 回の呼び出しで返す図の枚数。 */
  images: 4,
  /**
   * PNG の倍率 (SVG の 1px を何 px にするか) と、長い辺の上限・1 枚のトークンの上限。上限は Claude が縮めずに
   * 読める大きさ (Claude 4.7 より後のモデル。それより前のモデルは 1568 px・1568 トークンで、越えた分は API が縮める)。
   * https://platform.claude.com/docs/en/build-with-claude/vision
   */
  scale: { min: 0.5, max: 4, default: 2 },
  maxSide: 2576,
  maxTokens: 4784,
  /** 文字で返す SVG の字数。 */
  svgChars: 120_000,
  /** 単体で見られる SVG (`standalone`) の字数。 */
  standaloneSvgChars: 600_000,
  /**
   * 確かめた結果の長さ。1 枚の図の 1 種類の指摘 (読めなかった所・お知らせ・検査・読み値) の件数、
   * 1 枚ぶんの文面の字数、全体の文面の字数。同じ誤りを何万行も繰り返した入力は、入力の何倍もの結果になる。
   */
  listEntries: 60,
  figureChars: 30_000,
  /** 崩れの検査で返す件数。崩れは線の本数の 2 乗で増えるので、届いたら残りの図は見ない (時間の上限も兼ねる)。 */
  layoutFindings: 200,
  resultChars: 120_000,
  /** 手引きの 1 回ぶんの字数。越える節は目次を返す。 */
  guideChars: 24_000,
  /** 例 1 本の字数。 */
  exampleChars: 60_000,
  /** playground のリンクの長さ。越えたら出さない (貼れない長さのリンクは役に立たない)。 */
  linkChars: 4_000,
} as const;
