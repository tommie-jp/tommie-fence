# 例

[docs/01-syntax.md](../docs/01-syntax.md) に出てくる項目を、回路 1 つずつの形で
見せたもの。プレビュー (`Ctrl+Shift+V`) で開くとフェンスがそのまま図になる。
全形式を 1 画面で見るなら [docs/02-cheatsheet.md](../docs/02-cheatsheet.md)。

どのフェンスの直後にも、**そのフェンスを描いた図** ([out/](out/)) を貼ってある。
GitHub のようにフェンスが描画されない場所で、書き方と出力を対で読むためのもの。

| ファイル | 内容 |
| --- | --- |
| [00-led.md](00-led.md) | いちばん小さな回路 (3 つのフェンスで同じもの) |
| [01-board.md](01-board.md) | 基板 (`board:`) の穴数と名前、番地。26 行を超える基板の読み方 |
| [02-parts.md](02-parts.md) | 2 ピンの部品、抵抗のカラーコード、LED の色、斜めに置く、フォトトランジスタ |
| [03-wires.md](03-wires.md) | 配線 (`wires:`) と、そこから出るネットリスト |
| [04-points.md](04-points.md) | 穴に名前を付ける (`points:`) |
| [05-check.md](05-check.md) | 図のとおりに組むと動かないところ (ERC と当たり判定) |
| [06-ic.md](06-ic.md) | DIP・SIP・3 ピンの部品 |
| [07-device.md](07-device.md) | 基板の外の機器 (`device`。電源・スピーカーなど) |
| [08-notes.md](08-notes.md) | 注釈 (`notes:`) と、テーマ・幅 (`style:`) |
| [09-usb.md](09-usb.md) | USB コネクタ (`usb-a` / `usb-c`)。Type-C の 4 ピンの変換基板と、種類と姿 |
| [10-smd.md](10-smd.md) | 面実装 — S-Mini (`sot346`) やチップを直付けする、変換基板に載せる (`-dip`、`dip8/sop`) |
| [11-named-chips.md](11-named-chips.md) | リレー・フォトカプラ・7 セグ (ピンに名前のある DIP 型) |
| [12-sheets.md](12-sheets.md) | 複数の基板 (`sheets:` と `links:`) |
| [13-gallery-leads.md](13-gallery-leads.md) | 部品ギャラリー: 穴を並べて置く部品の全種類と全部の姿 (2 ピン・3 ピン・巻き物・スイッチ・USB・端子台・直付けの面実装・縁の SMA) |
| [14-gallery-chips.md](14-gallery-chips.md) | 部品ギャラリー: ピンの名前の表にある型番を全部 (DIP・1 列・DIP 化キット・変換基板・IC ソケット・型番を書かない DIP と 1 列) |
| [15-gallery-discretes.md](15-gallery-discretes.md) | 部品ギャラリー: 型番のあるトランジスタ・FET・レギュレータを全部 |
| [16-gallery-boards.md](16-gallery-boards.md) | 部品ギャラリー: マイコンボード・ピンに名前のある DIP 型・7 セグ・基板の外の機器を全部 |

**部品ギャラリー (13〜16) は表から書き出した物**で、手では直さない。部品の表
(fence-kit の `pinouts.ts` など) や種類・姿を足したら、`npm run gallery --workspace=perfboard-fence` で書き出し直してから
`npm run examples --workspace=perfboard-fence` で図を作り直す。書き出し直さないと `src/gallery/gallery.test.ts` が落ちる。

わざと読めなく書いたものは [errors/](errors/) にある。
図にならない行を含むので `npm run examples` の対象ではない。

## 基板・回路図・電源

**基板は縁にパッドのある標準 (`slots: on`、1.6 mm の FR-4) にそろえてある。** 例外は [01-board.md](01-board.md)
(基板の種類そのものを見せる文法の見本。秋月の基板など、パッドの無い基板もここに残す)。

**回路の例 (00・06・07・10) は、基板の図の前に同じ回路の回路図を置いてある**
([circuit-fence](../../circuit-fence/) の ` ```circuit ` フェンス)。2 つの図のネットリストは同じ。
回路図は circuit-fence の CLI で描くので別の工程になる (作り直しは `npm run schematics --workspace=perfboard-fence`)。
**電源が要る回路は、電源を基板の外の機器 (`device`) として描き、基板の左の外から線でつなぐ。**
電圧は 5 V が基本で、部品の値は E24 に寄せてある。

**回路図を付けないもの:** [09-usb.md](09-usb.md) は USB コネクタ・SIP・スライドスイッチを穴に並べるだけの治具で、回路図にしても部品の名前の線が並ぶだけなので付けていない。[01-board.md](01-board.md)・02〜05・08・11 は書き方の見本で、回路ではない。部品ギャラリー (13〜16) は部品を並べただけで配線していない。

## 図の付け方

作り直しは `npm run examples --workspace=perfboard-fence`
(`.svg` と `.png` が [out/](out/) に出る)。
**描画を変えたら作り直して出力もコミットする** — `.svg` はスナップショット
テストの期待値であり、貼ってある図でもある。`.png` は README が使う。

どの図にも `title: 図NN タイトル` を付けてある。文章から「図02 を直して」と
指せるようにするためのもの。**番号は .md ごとに 01 から数え直す** — 通し番号に
すると、1 つのファイルに図を足しただけで関係のないファイルまで振り直しになる。
