# 変更履歴

書き方は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/)、
版のつけ方は [Semantic Versioning](https://semver.org/lang/ja/) に従う。

0.2.8 より前の版は Release を出しておらず、変更履歴も付けていない (変更は git の履歴にある)。

## [Unreleased]

### Changed

- **回路図 (circuit) の部品の値・`l=` `i=` `v=`・`device` の `label:` に、日本語が書ける。** 束ねる circuit-fence を
  上げた。今までは `fence_check` と `fence_render` が「プレビューの TeX にフォントがありません」と返して値を落としていた

## [0.2.9] - 2026-12-18

### Changed

- デスクトップ拡張の説明 (拡張の一覧と詳しい画面に出る 2 つ) に、英語のあとに日本語を並べた

## [0.2.8] - 2026-12-18

初めての Release。デスクトップ拡張 (`tommie-fence-0.2.8.mcpb`) を付ける。

### Added

- **`fence_render` の `standalone`。** `format: svg` のとき、単体で見られる SVG にする。回路図は下地を敷いて
  線の色を決め、TeX のフォントを埋める (埋めないと Ω などの記号が化ける)。上限は 60 万字
- **会話の中の画面が、図を SVG に差し替える。** まず PNG を出し、見ている図を `standalone` の SVG で取り直す。
  拡大してもぼけない。取れないときは PNG のまま。モデルに見せる図は PNG のまま (既定の `format` は変えない)
- README に、デスクトップ拡張に同梱する物のライセンスの節

### Changed

- **PNG の上限を、今の Claude が縮めずに読める大きさに上げた。** 長い辺 1568 px → 2576 px。あわせて
  1 枚 4784 トークン (28 px 四方が 1 トークン) の上限も見て、初めから収まる倍率で焼く。既定の倍率 2 は
  変えていないので、変わるのは今まで 1568 px に当たっていた大きい図だけ
- デスクトップ拡張の設定の説明に、日本語を並べた (英語 / 日本語)
