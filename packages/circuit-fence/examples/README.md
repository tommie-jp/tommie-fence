# 例

[docs/01-syntax.md](../docs/01-syntax.md) に出てくる項目を 1 つずつ図にしたもの。
プレビュー (`Ctrl+Shift+V`) で開くとそのまま図になる。

どのフェンスの直後にも、**そのフェンスを描いた図** ([out/](out/)) を貼ってある。
GitHub のようにフェンスが描画されない場所で、ソースと図を対で読むためのもの。
プレビューではフェンス自体が図になるので、同じ図が 2 回見える。

図の作り直しは `npm run examples` (1 枚につき `.tex` / `.svg` / `.png` が
[out/](out/) に出る)。**描画を変えたら作り直して出力もコミットする** —
`.tex` はスナップショットテストの期待値であり、貼ってある図でもある。
貼るのが `.png` なのは、`.svg` の字が TeX フォントの `<text>` で、
そのフォントが無い場所では `Ω` などが化けるため
(色とフォントを焼く後処理は `scripts/figures.mjs`)。

どの図にも `title: 図NN タイトル` を付けてある。文章から「図02 を直して」と
指せるようにするためのもの。**番号は .md ごとに 01 から数え直す** — 通し番号に
すると、1 つのファイルに図を足しただけで関係のないファイルまで振り直しになる。

[docs/01-syntax.md](../docs/01-syntax.md) も同じやり方で、自分のフェンスを
描いた図を貼ってある (`docs/out`、作り直しは `npm run docs`)。**どちらも
他所の図は流用しない** — 図には題番号が焼き込まれていて、貼ると向こうの
番号を名乗るので体系が崩れる。同じ図が両方にあるので、**題が同じなら
中身も同じ**であることをテストで見張っている — 片方だけ直すと、
同じ名前の図が 2 通りの姿で出てしまう。

| 例 | 01-syntax.md の項目 |
| --- | --- |
| [00-led.md](00-led.md) | いちばん小さな回路 (3 つのフェンスで同じもの) |
| [01-rc-lowpass.md](01-rc-lowpass.md) | 番地 / 部品 / 配線 / ネットリスト |
| [02-parts.md](02-parts.md) | 2 端子部品 44 種、1 端子の記号 4 種 |
| [03-multi-terminal.md](03-multi-terminal.md) | 多端子部品とピンの名前、型番、FET の種類、2 端子のピン |
| [04-non-inverting-amp.md](04-non-inverting-amp.md) | オペアンプの向き (`+up`)、ピンへの引き方 |
| [05-labels.md](05-labels.md) | ID の出方 / 値の出方 |
| [06-bends.md](06-bends.md) | 配線の `--` / `-\|` / `\|-`、分岐の黒丸と T 字、1 行につないで書く |
| [07-diagonal.md](07-diagonal.md) | 斜めに置く |
| [08-themes.md](08-themes.md) | `theme` (`auto` / `light` / `dark` / `mono`) |
| [09-style.md](09-style.md) | 色の上書き / `pitch` / `wire-width` / `standard` / `width` / `stamp` |
| [10-grid.md](10-grid.md) | `grid` / `grid-to` |
| [11-logic.md](11-logic.md) | ロジックゲート / DIP の IC / 切り替えスイッチ |
| [12-notes.md](12-notes.md) | `notes:` の印・枠・指し棒・直線・字、実線の枠、色、大きさ、寄せ、日本語 |
| [13-points.md](13-points.md) | `points:` (番地に名前を付ける) |
| [14-half-step.md](14-half-step.md) | 交点の間の番地 (`1.5,1` `1,1.5`) |
| [15-arrows.md](15-arrows.md) | 電流の矢と電圧の符号 (`i=` `v=`) |
| [16-orientation.md](16-orientation.md) | 記号の向き (`r90` / `r180` / `r270` / `mirror`) |
| [17-named-chips.md](17-named-chips.md) | ピンに名前のある部品 (リレー・フォトカプラ・7 セグ) |
| [18-port-direction.md](18-port-direction.md) | 端子の向き (`in` / `out` / `inout`) |
| [19-gallery-symbols.md](19-gallery-symbols.md) | 部品ギャラリー: 記号を種類ごとに 1 つずつ (2 端子・1 端子・多端子・ゲート、`standard` の違い) |
| [20-gallery-boxes.md](20-gallery-boxes.md) | 部品ギャラリー: 番号だけの DIP・ピンヘッダ・コネクタ・ピンに名前のある部品・マイコンボード |
| [21-gallery-chips.md](21-gallery-chips.md) | 部品ギャラリー: ピンの名前の表の型番を `dipN` で |
| [22-gallery-ic.md](22-gallery-ic.md) | 部品ギャラリー: 働きで並べた IC (`ic`) の型番 |
| [23-gallery-modules.md](23-gallery-modules.md) | 部品ギャラリー: 型番のあるトランジスタ・レギュレータ、`ic3` と `device` の型番 |
| [24-japanese.md](24-japanese.md) | 日本語の値・ラベル・機器の名前と `--emit-tex` |
| [25-kicad.md](25-kicad.md) | KiCad の記号で描く (`kicad`)。555 の無安定回路、トランジスタ・オペアンプ・ゲート、向きを変えた反転増幅 |
| [26-spice.md](26-spice.md) | `spice:` (SPICE のネットリストに書き出す)。分圧・RC ローパス・RL の立ち上がり・エミッタ接地 |

19〜23 の部品ギャラリーは、部品の種類と型番の表から書き出した物
(`src/gallery/gallery.ts`)。**表に部品を足したら `npm run gallery` で書き出し直し、
`npm run examples` で図を作り直す** — 書き出し直さないと `gallery.test.ts` が落ちる。

## わざと壊してある例

[errors/](errors/) は「読めなかったときに何が出るか」の見本。

| 例 | 01-syntax.md の項目 |
| --- | --- |
| [errors/01-unreadable.md](errors/01-unreadable.md) | 読めなかったとき (行番号つきのエラー) |
| [errors/02-overlap.md](errors/02-overlap.md) | 重なりの検出 |
| [errors/03-notes.md](errors/03-notes.md) | 注釈 (`:` の引用符 / 指し先 / 色 / 使える字 / 見た目の言葉) |
| [errors/04-hints.md](errors/04-hints.md) | 読めているが思ったとおりに出ないもの (お知らせ) |

図にならない行が入っているので、`npm run examples` の対象からは外してある
(CLI は `examples/` の直下しか見ない)。貼ってあるエラーの文面が古びないよう、
実際に出る文言と一致するかをテストで見ている。

プレビューではフェンスが図 (か図にできなかったときのカード) に差し替わるので、
**書いた中身は ` ```text ` にも写してある**。ほかの図のように `- source` で
書き出さないのは、図が出ないフェンスがあるため。写しはずれるので、
フェンスの中身と一致するかもテストで見ている。
