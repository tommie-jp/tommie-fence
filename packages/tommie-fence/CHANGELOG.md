# 変更履歴

書き方は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/)、
版のつけ方は [Semantic Versioning](https://semver.org/lang/ja/) に従う。

## [Unreleased]

## [0.169.0] - 2026-12-31

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.101.0 / circuit-fence 0.97.0 / copper-fence 0.20.0 / fence-kit 0.77.0 / fence-mcp 0.39.0 / perfboard-fence 0.94.0)。詳しくは各パッケージの CHANGELOG。

## [0.168.0] - 2026-12-30

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.100.0 / fence-mcp 0.37.0)。詳しくは各パッケージの CHANGELOG。

## [0.167.0] - 2026-12-29

### Added

- **プレビューが、写していない KiCad の公式の記号も描く (デスクトップ版)。** 内蔵にも手元の写し (`.tommie-fence/kicad/`) にも無い記号は、
  公式ライブラリの索引 (コマンド「KiCad の記号を探して挿入」か `part-card kicad-fetch` で作った物) があれば、その元のライブラリから読んで描く。
  読んだ記号は Problems に「情報」で出す — その機械でだけ描ける図になるので、文書に残すなら写す。索引が無ければ今までどおり。
  マップ (移動エディタ) と Problems の検査も同じ表で描く。信頼されていないワークスペースと web 版では読まない
- ライブラリに無い名前 (KiCad の古い版の `Device/CP` など) は、そう言って探し直すように言う。あっても描けない記号 (ピンの無いロゴなど) は、描けないわけを言う

### Fixed

- 写さずにライブラリから読んだ KiCad の記号を、お知らせで「手元の写し」と言わず「KiCad のライブラリから」と言う。ライブラリからも引けない名前
  (`Device/CP` など) には「写すと描けます」と勧めず、名前を探し直すように言う
- **プレビューのタブの基板の形のボタンからも、図のエディタが開く。** `Ctrl+Shift+V` でプレビューに替えたタブで押すと、
  「フェンスのある Markdown を開いてから使います」と出るだけだった。元の文書をテキストで開き、横に図のエディタを出す
- **VS Code を開いたときに前にあった文書の Problems に、描けている部品が「ありません」と残っていた (デスクトップ版)。** 部品カードと KiCad の記号を
  読む前に検査した結果が、1 字直すまで残っていた。読めるようになったところで検査し直す

## [0.166.0] - 2026-12-28

### Fixed

- **`sheets:` の図の題でも、YAML のコメントになった字をお知らせで言う。** `title: 一枚 #1 目` が「一枚」に切れても、プレビューは何も言っていなかった
- 行をまたぐ `[ ]` `{ }` の中でも、値の途中で YAML のコメントになった字をお知らせで言う (`wires: [ a1 -- b2 #赤` の `#赤`)

## [0.165.0] - 2026-12-27

### Fixed

- **値の途中で YAML のコメントになった字を、お知らせで言う。** `title: LED #1 を光らせる` の題が「LED」で切れても、
  プレビューも Problems も何も言わなかった。`#` のすぐ後ろが字か数のときだけ言う (`# 説明` のコメントには言わない)。図は今までと変わらない

## [0.164.0] - 2026-12-27

### Changed

- **束ねるフェンスを上げた。** Arduino Nano・ESP32-DevKitC・ESP32-S3-DevKitC-1 を回路図・ブレッドボード・ユニバーサル基板で描ける。
  型番 `74LS02` `74LS04` `74LS08` `74LS32` `74LS74` `DS18B20` でピンの名前が付く。
  線の詰まった回路図で、KiCad の記号の名札と値が線やほかの字に掛かりにくくなった。詳しくは各パッケージの CHANGELOG

## [0.163.0] - 2026-12-26

### Added

- **命令「KiCad の回路図を取り込む」。** `.kicad_sch` を選ぶと (エクスプローラーの右クリックからも)、回路図のフェンスの入った `.md` を隣に作り
  (ワークスペースの外の図面なら、ワークスペースの根に作る)、  図が使う記号も `.tommie-fence/kicad/` へ写す。既にある `.md` は上書きしない
- **命令「回路図を KiCad の回路図に書き出す」。** カーソルのある回路図のフェンスを `.kicad_sch` にする。KiCad で保存した図面は上書きしない
- どちらもデスクトップ版だけ。中身は CLI の `circuit-fence from-kicad` `to-kicad` と同じ

## [0.162.0] - 2026-12-26

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.97.0 / circuit-fence 0.92.0 / copper-fence 0.18.0 / fence-kit 0.73.0 / graph-fence 0.14.1 /
  logic-fence 0.9.1 / perfboard-fence 0.91.0 / scope-fence 0.14.1 / spectrum-fence 0.12.1 / vna-fence 0.16.1)。詳しくは各パッケージの CHANGELOG。
  回路図に圧電スピーカー (`speaker-piezo`) とクリスタルイヤホン (`earphone-crystal`) を足し、似た部品の選び方をパレットに出す
- 拡張の README を 9 つのフェンスに合わせて直した (3 つのままだった)

### Security

- 信頼していないワークスペース (制限モード) では動かないことを、`package.json` に明示した (`capabilities.untrustedWorkspaces`)。
  今までも VS Code の既定で動いておらず、挙動は変わらない

## [0.161.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.96.0 / circuit-fence 0.91.0 / fence-kit 0.72.0 / fence-mcp 0.32.0 / perfboard-fence 0.90.0)。詳しくは各パッケージの CHANGELOG。

## [0.160.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.90.0 / fence-mcp 0.30.0)。詳しくは各パッケージの CHANGELOG。

## [0.159.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.89.0 / fence-mcp 0.29.0 / graph-fence 0.14.0)。詳しくは各パッケージの CHANGELOG。

## [0.158.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.88.0 / fence-mcp 0.28.0)。詳しくは各パッケージの CHANGELOG。

## [0.157.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.87.0 / fence-mcp 0.27.0)。詳しくは各パッケージの CHANGELOG。

## [0.156.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.86.0 / fence-kit 0.71.0 / fence-mcp 0.26.0)。詳しくは各パッケージの CHANGELOG。

## [0.155.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.95.1 / circuit-fence 0.85.0 / fence-kit 0.70.1 / fence-mcp 0.25.0 / perfboard-fence 0.89.1 / scope-fence 0.14.0)。詳しくは各パッケージの CHANGELOG。

## [0.154.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.84.0 / fence-mcp 0.24.0)。詳しくは各パッケージの CHANGELOG。

## [0.153.1] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.83.1 / fence-mcp 0.23.2)。詳しくは各パッケージの CHANGELOG。

## [0.153.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.83.0 / fence-kit 0.70.0 / fence-mcp 0.23.0 / graph-fence 0.13.1)。詳しくは各パッケージの CHANGELOG。

## [0.152.0] - 2026-12-25

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.82.0 / fence-kit 0.69.0 / fence-mcp 0.22.0 / graph-fence 0.13.0)。詳しくは各パッケージの CHANGELOG。

## [0.151.0] - 2026-12-24

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.81.0 / fence-mcp 0.19.0)。詳しくは各パッケージの CHANGELOG。

## [0.150.0] - 2026-12-24

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.95.0 / circuit-fence 0.80.0 / fence-kit 0.68.0 / fence-mcp 0.18.0 / perfboard-fence 0.89.0)。詳しくは各パッケージの CHANGELOG。

## [0.149.0] - 2026-12-24

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.79.0)。詳しくは各パッケージの CHANGELOG。

## [0.148.0] - 2026-12-24

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.78.0 / fence-mcp 0.15.0)。詳しくは各パッケージの CHANGELOG。

## [0.147.0] - 2026-12-24

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.77.0 / fence-mcp 0.14.0)。詳しくは各パッケージの CHANGELOG。

## [0.146.1] - 2026-12-23

### Fixed

- ブレッドボードとユニバーサル基板の図で、TO-92 の胴の平らな面が実物と違う向きに描かれることがあった。穴の順の向きに合わせた (breadboard-fence・perfboard-fence)

## [0.146.0] - 2026-12-23

### Added

- 回路図の KiCad の記号に向き (`r90` / `r180` / `r270` / `mirror`) を書ける。エディターの回転と反転も効く (circuit-fence)

### Changed

- 「KiCad の記号を探して挿入」は、SQLite の無い古い VS Code では、ライブラリを取ってよいかを訊く前に断る

## [0.145.1] - 2026-12-23

### Fixed

- 「KiCad の記号を探して挿入」が、公式ライブラリを取るときに GitLab に断られる (HTTP 406) ことがあった

## [0.145.0] - 2026-12-23

### Added

- **コマンド「KiCad の記号を探して挿入」** (デスクトップ版)。KiCad の公式の記号 (約 23,000 個) を型番・英語の説明・ピンの名前・
  おもな日本語から探し、選んだ記号を `.tommie-fence/kicad/` へ写して回路図に足す。初めて使うときに、ライブラリ (約 12 MB) を
  取ってよいかを尋ねる。入れてある KiCad も使える

### Changed

- 回路図の KiCad の記号のお知らせを、ピンの名前の出どころごとに 1 件へまとめた

## [0.144.0] - 2026-12-23

### Added

- **回路図で、手元へ写した KiCad の記号も描ける** (デスクトップ版)。ワークスペースの `.tommie-fence/kicad/` の記号を読み、
  ファイルが変わるとプレビューを描き直す。写すのは `part-card vendor-kicad ライブラリ/記号`

## [0.143.0] - 2026-12-23

### Fixed

- **KiCad の記号 (`kicad`) の字の重なりを直した。** KiCad が字を縮めた名前 (`LM386` の `GAIN` `BYPASS` など) は番号だけにし、
  オペアンプの入力は `+` `−` で刷る。型番をピンの番号に重ねず、`MCP3008` の中の縦書きの字は縦に描く

## [0.142.0] - 2026-12-23

### Added

- **回路図で KiCad の記号が描ける** (`U1: kicad 5,4 Timer/NE555P`)。KiCad の公式ライブラリの記号を、そのままの形で描く。
  内蔵は 58 個 (555・オペアンプ・74HC・トランジスタ・FET・レギュレータなど)。ユニットに分かれた記号は ID の末尾の大文字で選ぶ (`U2A`)。
  記号のデータは KiCad の公式ライブラリの写しで、CC-BY-SA 4.0 (KiCad の例外つき)。描いた図にはこのライセンスは及ばない

## [0.141.0] - 2026-12-22

### Changed

- **ブレッドボード図とユニバーサル基板の図で、Tang Nano 9K・20K のチップのすぐ下にボードの名前を刷る** (`Tang Nano 20K`)。
  チップの型番だけではどのボードか分かりにくかったため

## [0.140.0] - 2026-12-22

### Added

- **ブレッドボード図とユニバーサル基板の図で、図の一部の矩形だけを描ける** (`view: U1.LED U1.WS2812`)。並べた物を囲む範囲だけを
  2 倍に大きくして描く。同じ配線で LED の点き方だけが違う図を、全体を描かずに並べられる

## [0.139.0] - 2026-12-22

### Added

- **ブレッドボード図とユニバーサル基板の図で、ボードに載った RGB LED の色を描ける** (`U1: tang-nano-20k @ b5 rgb=red`)。
  色は名前 8 つか 6 桁の 16 進 (`rgb=#ff8000`)、消灯は `rgb=off`。図の下の凡例に色が字で出る

## [0.138.0] - 2026-12-21

### Changed

- 回路図のコアから、使われなくなった TeX の段を外した (circuit-fence の整理。プレビューの図は変わらない)

## [0.137.0] - 2026-12-21

### Changed

- **回路図を描くのに TeX を使わなくなった。** プレビューはどの回路図もその場で描き、「描いています」の下書きは出ない。
  web 版 (vscode.dev) でもデスクトップと同じ図が出る。拡張から TeX の一式 (`node-tikzjax`) を外したので `.vsix` も小さくなる

## [0.136.0] - 2026-12-21

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.70.0)。詳しくは各パッケージの CHANGELOG。

## [0.135.0] - 2026-12-20

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.69.0)。詳しくは各パッケージの CHANGELOG。

## [0.134.0] - 2026-12-20

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.68.0 / fence-mcp 0.9.3)。詳しくは各パッケージの CHANGELOG。

## [0.133.0] - 2026-12-19

### Changed

- **回路図のプレビューが「図を描いています」を待たずに出る。** TeX を使わずに描ける図 (教科書の図はすべて) はその場で描く。
  web 版 (vscode.dev / github.dev) でも、その図は出るようになった

## [0.132.0] - 2026-12-19

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.66.0)。詳しくは各パッケージの CHANGELOG。

## [0.131.0] - 2026-12-19

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.65.0)。詳しくは各パッケージの CHANGELOG。

## [0.130.1] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.91.1 / fence-kit 0.64.1 / fence-mcp 0.7.3)。詳しくは各パッケージの CHANGELOG。

## [0.130.0] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.91.0 / circuit-fence 0.64.0 / copper-fence 0.17.0 / fence-kit 0.64.0 / fence-mcp 0.7.0 / graph-fence 0.12.0 / logic-fence 0.9.0 / perfboard-fence 0.85.0 / scope-fence 0.13.0 / spectrum-fence 0.12.0 / vna-fence 0.16.0)。詳しくは各パッケージの CHANGELOG。

## [0.129.1] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.63.1 / fence-mcp 0.6.2)。詳しくは各パッケージの CHANGELOG。

## [0.129.0] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.63.0 / fence-mcp 0.6.0)。詳しくは各パッケージの CHANGELOG。

## [0.128.0] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.62.0 / fence-mcp 0.5.0)。詳しくは各パッケージの CHANGELOG。

## [0.127.0] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.61.0 / fence-mcp 0.4.0)。詳しくは各パッケージの CHANGELOG。

## [0.126.0] - 2026-12-18

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.90.0 / circuit-fence 0.60.0 / fence-mcp 0.3.0)。詳しくは各パッケージの CHANGELOG。

## [0.125.0] - 2026-12-17

### Changed

- **束ねるフェンスを上げた** (copper-fence 0.16.0 / fence-kit 0.63.0 / perfboard-fence 0.84.0 / scope-fence 0.12.1 / spectrum-fence 0.11.1 / vna-fence 0.15.0)。詳しくは各パッケージの CHANGELOG。

## [0.124.0] - 2026-12-16

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.89.0 / fence-kit 0.62.0 / perfboard-fence 0.83.0)。詳しくは各パッケージの CHANGELOG。

## [0.123.0] - 2026-12-16

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.88.0 / perfboard-fence 0.82.0)。詳しくは各パッケージの CHANGELOG。

## [0.122.0] - 2026-12-16

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.87.0 / fence-kit 0.61.0 / perfboard-fence 0.81.0)。詳しくは各パッケージの CHANGELOG。

## [0.121.0] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.86.0 / fence-kit 0.60.0 / perfboard-fence 0.80.0)。詳しくは各パッケージの CHANGELOG。

## [0.120.1] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.85.1 / fence-kit 0.59.1 / perfboard-fence 0.79.1)。詳しくは各パッケージの CHANGELOG。

## [0.120.0] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.85.0 / fence-kit 0.59.0 / perfboard-fence 0.79.0)。詳しくは各パッケージの CHANGELOG。

## [0.119.5] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (fence-kit・breadboard-fence・perfboard-fence。Tang Nano 9K の LED の位置)。詳しくは各パッケージの CHANGELOG。

## [0.119.4] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (fence-kit・breadboard-fence・perfboard-fence。Tang Nano 20K の UPDATE・WS2812・LED の位置)。詳しくは各パッケージの CHANGELOG。

## [0.119.3] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (fence-kit・breadboard-fence・perfboard-fence。Tang Nano 20K のスイッチの位置)。詳しくは各パッケージの CHANGELOG。

## [0.119.2] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.84.1・perfboard-fence 0.78.1)。詳しくは各パッケージの CHANGELOG。

## [0.119.1] - 2026-12-15

### Changed

- **束ねるフェンスを上げた** (fence-kit 0.58.1)。詳しくは各パッケージの CHANGELOG。

## [0.119.0] - 2026-12-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.84.0 / circuit-fence 0.59.0 / copper-fence 0.15.0 / fence-kit 0.58.0 / graph-fence 0.11.0 / logic-fence 0.8.0 / perfboard-fence 0.78.0 / scope-fence 0.12.0 / spectrum-fence 0.11.0 / vna-fence 0.14.0)。詳しくは各パッケージの CHANGELOG。

## [0.118.0] - 2026-12-14

### Changed

- **`expect:` で承知したお知らせを Problems に並べない。** 重さを Warning から Hint に下げた。
  Hint は Problems の一覧にも件数にも出ず、波線も出ない (行の頭の薄い点だけ)。点に乗せれば
  `[想定どおり: 理由]` の文面が読める。直す場所のあるお知らせは今までどおり Warning

## [0.117.1] - 2026-12-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.83.1 / fence-kit 0.56.1 / perfboard-fence 0.77.1)。詳しくは各パッケージの CHANGELOG。

## [0.117.0] - 2026-12-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.83.0 / fence-kit 0.56.0 / perfboard-fence 0.77.0)。詳しくは各パッケージの CHANGELOG。

## [0.116.1] - 2026-12-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.82.2)。詳しくは各パッケージの CHANGELOG。

## [0.116.0] - 2026-12-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.82.1 / fence-kit 0.55.0 / perfboard-fence 0.76.1)。詳しくは各パッケージの CHANGELOG。

## [0.115.0] - 2026-12-13

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.82.0 / circuit-fence 0.58.0 / fence-kit 0.54.0 / perfboard-fence 0.76.0)。詳しくは各パッケージの CHANGELOG。

## [0.114.0] - 2026-12-11

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.81.0 / fence-kit 0.53.0)。詳しくは各パッケージの CHANGELOG。

## [0.113.0] - 2026-12-11

### Added

- 部品カードの JSON Schema に board の `pads:` を足した

## [0.112.0] - 2026-12-11

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.56.0)。詳しくは各パッケージの CHANGELOG。

## [0.111.0] - 2026-12-10

### Changed

- **束ねるフェンスを上げた** (graph-fence 0.10.0)。詳しくは各パッケージの CHANGELOG。

## [0.110.0] - 2026-12-06

### Changed

- **束ねるフェンスを上げた** (fence-kit 0.51.0)。詳しくは各パッケージの CHANGELOG。

## [0.109.0] - 2026-12-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.79.0 / circuit-fence 0.55.1 / scope-fence 0.11.1 / vna-fence 0.13.0)。詳しくは各パッケージの CHANGELOG。

## [0.108.0] - 2026-12-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.78.0 / copper-fence 0.14.0 / graph-fence 0.9.0 / logic-fence 0.7.0 / perfboard-fence 0.74.0 / scope-fence 0.11.0 / spectrum-fence 0.10.0 / vna-fence 0.12.0)。詳しくは各パッケージの CHANGELOG。

## [0.107.0] - 2026-12-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.77.0 / circuit-fence 0.55.0 / perfboard-fence 0.73.0)。詳しくは各パッケージの CHANGELOG。

## [0.106.1] - 2026-11-16

### Fixed

- VS Code の中で部品カード (`.tommie-fence/parts/*.part.yaml`) を作る・保存する・消す・名前を変えたときも、
  ファイルの見張りを待たずに読み直す。VS Code は新しいファイルの「作成」の知らせを時々落とし、
  置いたカードが図と Problems に出ないことがあった

## [0.106.0] - 2026-11-15

### Added

- 描いた回路図を拡張の保存領域に控える。VS Code を開き直しても、別の文書を開いても、同じ図は TeX を回し直さない
- 回路図が描き上がるまでの間、下書き (TeX を使わない絵) を薄く出す。打ってから図が見えるまでが 0.8 秒 → 数 ms

## [0.105.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.75.0)。詳しくは各パッケージの CHANGELOG。

## [0.104.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.74.0 / fence-kit 0.49.0 / perfboard-fence 0.71.0)。詳しくは各パッケージの CHANGELOG。

## [0.103.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.73.0 / circuit-fence 0.53.0 / fence-kit 0.48.0 / perfboard-fence 0.70.0)。詳しくは各パッケージの CHANGELOG。

## [0.102.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.72.0 / fence-kit 0.47.0 / perfboard-fence 0.69.0)。詳しくは各パッケージの CHANGELOG。

## [0.101.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.71.0 / fence-kit 0.46.0 / perfboard-fence 0.68.0)。詳しくは各パッケージの CHANGELOG。

## [0.100.0] - 2026-11-15

### Added

- 部品カード: ワークスペースの `.tommie-fence/parts/*.part.yaml` を読み、プレビュー・Problems・マップのエディタに渡す。カードを保存するとプレビューが描き直る (再表示の操作は要らない)。カードの誤りはカードのファイルの行に Problems として出る。信頼されていないワークスペースと web 版では読まない
- `*.part.yaml` に JSON Schema を当てる (`contributes.yamlValidation`。補完と赤線は YAML 拡張が出す)。YAML のスニペット `part-card` `part-card-transistor` `part-card-device`

## [0.99.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.69.0 / fence-kit 0.44.0 / perfboard-fence 0.66.0)。詳しくは各パッケージの CHANGELOG。

## [0.98.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.68.0)。詳しくは各パッケージの CHANGELOG。

## [0.97.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.67.0 / circuit-fence 0.51.0 / fence-kit 0.43.0 / perfboard-fence 0.65.0)。詳しくは各パッケージの CHANGELOG。

## [0.96.1] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.66.1 / fence-kit 0.42.1 / perfboard-fence 0.64.1)。詳しくは各パッケージの CHANGELOG。

## [0.96.0] - 2026-11-15

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.66.0 / fence-kit 0.42.0 / perfboard-fence 0.64.0)。詳しくは各パッケージの CHANGELOG。

## [0.95.0] - 2026-11-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.65.0 / circuit-fence 0.50.0 / fence-kit 0.41.0 / perfboard-fence 0.63.0)。詳しくは各パッケージの CHANGELOG。

## [0.94.0] - 2026-11-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.64.0 / circuit-fence 0.49.0 / fence-kit 0.40.0 / perfboard-fence 0.62.0)。詳しくは各パッケージの CHANGELOG。

## [0.93.0] - 2026-11-12

### Changed

- **束ねるフェンスを上げた** (fence-kit 0.39.0 / graph-fence 0.7.0 / spectrum-fence 0.8.0)。詳しくは各パッケージの CHANGELOG。

## [0.92.0] - 2026-11-12

### Changed

- **束ねるフェンスを上げた** (graph-fence 0.6.0)。詳しくは各パッケージの CHANGELOG。

## [0.91.0] - 2026-11-12

### Changed

- perfboard-fence を束ねる (マイコンボードに `r180` を書ける)

## [0.90.0] - 2026-11-11

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.60.0)。詳しくは各パッケージの CHANGELOG。

## [0.89.0] - 2026-11-10

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.63.0 / fence-kit 0.38.0 / perfboard-fence 0.59.0)。詳しくは各パッケージの CHANGELOG。

## [0.88.1] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.62.1)。詳しくは各パッケージの CHANGELOG。

## [0.88.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.62.0 / perfboard-fence 0.58.0)。詳しくは各パッケージの CHANGELOG。

## [0.87.2] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.61.2)。詳しくは各パッケージの CHANGELOG。

## [0.87.1] - 2026-11-08

### Fixed

- breadboard-fence の修正を束ねる (`sheets:` の図の部品表の行の高さをそろえる)

## [0.87.0] - 2026-11-08

### Changed

- breadboard-fence 0.61.0 を束ねる (`sheets:` の図の部品表を最後の枚の下に枚ごとに並べる。Pico などのボードで部品表の行が広がらない)

## [0.86.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.57.0)。詳しくは各パッケージの CHANGELOG。

## [0.85.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.60.0)。詳しくは各パッケージの CHANGELOG。

## [0.84.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.56.0)。詳しくは各パッケージの CHANGELOG。

## [0.83.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.59.0 / fence-kit 0.37.0)。詳しくは各パッケージの CHANGELOG。

## [0.82.0] - 2026-11-08

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.58.0 / fence-kit 0.36.0)。詳しくは各パッケージの CHANGELOG。

## [0.81.0] - 2026-11-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.57.0 / circuit-fence 0.48.0 / fence-kit 0.35.1 / perfboard-fence 0.55.0)。詳しくは各パッケージの CHANGELOG。

## [0.80.0] - 2026-11-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.56.1 / fence-kit 0.35.0 / perfboard-fence 0.54.1)。詳しくは各パッケージの CHANGELOG。

## [0.79.0] - 2026-11-02

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.56.0 / circuit-fence 0.47.0 / copper-fence 0.12.0 / fence-kit 0.34.0 / graph-fence 0.5.0 / logic-fence 0.5.0 / perfboard-fence 0.54.0 / scope-fence 0.9.0 / spectrum-fence 0.7.0 / vna-fence 0.10.0)。詳しくは各パッケージの CHANGELOG。

## [0.78.0] - 2026-11-02

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.55.0 / circuit-fence 0.46.1 / fence-kit 0.33.0 / perfboard-fence 0.53.1)。詳しくは各パッケージの CHANGELOG。

## [0.77.0] - 2026-11-02

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.54.0 / circuit-fence 0.46.0 / fence-kit 0.32.0 / perfboard-fence 0.53.0)。詳しくは各パッケージの CHANGELOG。

## [0.76.1] - 2026-11-02

### Changed

- **束ねるフェンスを上げた** (graph-fence 0.4.1)。詳しくは各パッケージの CHANGELOG。

## [0.76.0] - 2026-11-01

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.53.0 / circuit-fence 0.45.0 / fence-kit 0.31.0 / perfboard-fence 0.52.0)。詳しくは各パッケージの CHANGELOG。

## [0.75.0] - 2026-10-22

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.44.0)。詳しくは各パッケージの CHANGELOG。

## [0.74.0] - 2026-10-22

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.52.0 / circuit-fence 0.43.0 / fence-kit 0.30.0 / perfboard-fence 0.51.0)。詳しくは各パッケージの CHANGELOG。

## [0.73.1] - 2026-10-22

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.51.1 / circuit-fence 0.42.1 / fence-kit 0.29.1 / perfboard-fence 0.50.1)。詳しくは各パッケージの CHANGELOG。

## [0.73.0] - 2026-10-21

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.51.0 / circuit-fence 0.42.0 / fence-kit 0.29.0 / perfboard-fence 0.50.0)。詳しくは各パッケージの CHANGELOG。

## [0.72.0] - 2026-10-21

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.50.0 / circuit-fence 0.41.0 / fence-kit 0.28.0 / perfboard-fence 0.49.0)。詳しくは各パッケージの CHANGELOG。

## [0.71.0] - 2026-10-20

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.49.0 / fence-kit 0.27.0 / perfboard-fence 0.48.0)。詳しくは各パッケージの CHANGELOG。

## [0.70.0] - 2026-10-20

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.48.0 / circuit-fence 0.40.0 / fence-kit 0.26.0 / perfboard-fence 0.47.0)。詳しくは各パッケージの CHANGELOG。

## [0.69.0] - 2026-10-20

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.47.0 / fence-kit 0.25.0 / perfboard-fence 0.46.0)。詳しくは各パッケージの CHANGELOG。

## [0.68.0] - 2026-10-19

### Changed

- **束ねるフェンスを上げた** (breadboard-fence・fence-kit・perfboard-fence)。秋月の LAN コネクターDIP化キット (`105404`) のキットの基板とジャックを描き、縦に立てた 1 列の部品の名札がピンの名前に重なるのを直した。詳しくは各パッケージの CHANGELOG。

## [0.67.0] - 2026-10-19

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.45.0 / circuit-fence 0.39.0 / fence-kit 0.23.0 / perfboard-fence 0.44.0)。秋月の LAN コネクターDIP化キット (`105404`) をピンの名前の表に足した。詳しくは各パッケージの CHANGELOG。

## [0.66.0] - 2026-10-18

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.44.0 / copper-fence 0.11.0 / fence-kit 0.22.0 / graph-fence 0.4.0 / logic-fence 0.4.0 / perfboard-fence 0.43.0 / scope-fence 0.8.0 / spectrum-fence 0.6.0 / vna-fence 0.9.0)。詳しくは各パッケージの CHANGELOG。

## [0.65.1] - 2026-10-17

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.43.1 / fence-kit 0.21.1)。詳しくは各パッケージの CHANGELOG。

## [0.65.0] - 2026-10-14

### Changed

- **束ねるフェンスを上げた** (spectrum-fence 0.5.0)。詳しくは各パッケージの CHANGELOG。

## [0.64.0] - 2026-10-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.43.0 / fence-kit 0.21.0 / perfboard-fence 0.42.0)。詳しくは各パッケージの CHANGELOG。

## [0.63.2] - 2026-10-14

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.42.1 / fence-kit 0.20.1)。詳しくは各パッケージの CHANGELOG。

## [0.63.1] - 2026-10-13

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.38.1)。詳しくは各パッケージの CHANGELOG。

## [0.63.0] - 2026-10-11

### Changed

- **回路図の DIP・マイコンボード・機器・ピンヘッダのピンが番地に乗る。** 相手の番地をピンの行に置けば `-|` の線がピンの手前で折れない。束ねるフェンスを上げた (circuit-fence 0.38.0)。詳しくは circuit-fence の CHANGELOG。

## [0.62.0] - 2026-10-11

### Added

- **4 桁の 7 セグメント LED (`seg7x4`、OSL40562-LR) を回路図・ブレッドボード・ユニバーサル基板で描ける。** 束ねるフェンスを上げた (circuit-fence 0.37.0・breadboard-fence 0.42.0・perfboard-fence 0.41.0)。詳しくは各パッケージの CHANGELOG。

## [0.61.2] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.36.2)。詳しくは各パッケージの CHANGELOG。

## [0.61.1] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.36.1)。詳しくは各パッケージの CHANGELOG。

## [0.61.0] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.36.0)。詳しくは各パッケージの CHANGELOG。

## [0.60.0] - 2026-10-07

### Added

- circuit の「旧い綴りです」(番地 `a1f5`) の問題にクイックフィックス「回路図の番地を x,y に書き換える (N か所)」。文書の ```circuit フェンスをまとめて書き換える

### Changed

- **束ねる circuit-fence の番地の書き方が `x,y` (列,行) に替わった** (破壊的変更。詳しくは circuit-fence の CHANGELOG)。部品・節点を動かすときの番地の例も `3,2` に
- 回路図のスニペットを `x,y` の番地に

## [0.59.0] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.41.0)。詳しくは各パッケージの CHANGELOG。

## [0.58.0] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.40.0 / copper-fence 0.10.0 / fence-kit 0.18.0 / perfboard-fence 0.40.0)。詳しくは各パッケージの CHANGELOG。

## [0.57.0] - 2026-10-07

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.39.0 / circuit-fence 0.34.0 / copper-fence 0.9.0 / fence-kit 0.17.0 / perfboard-fence 0.39.0)。詳しくは各パッケージの CHANGELOG。

## [0.56.0] - 2026-10-06

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.38.0 / circuit-fence 0.33.0 / copper-fence 0.8.0 / fence-kit 0.16.0 / perfboard-fence 0.38.0)。詳しくは各パッケージの CHANGELOG。

## [0.55.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (vna-fence 0.8.0)。詳しくは各パッケージの CHANGELOG。

## [0.54.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.37.0 / scope-fence 0.7.0 / vna-fence 0.7.0)。詳しくは各パッケージの CHANGELOG。

## [0.53.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.37.0 / circuit-fence 0.32.0 / perfboard-fence 0.36.0)。詳しくは各パッケージの CHANGELOG。

## [0.52.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.36.0 / perfboard-fence 0.35.0)。詳しくは各パッケージの CHANGELOG。

## [0.51.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.35.0 / perfboard-fence 0.34.0)。詳しくは各パッケージの CHANGELOG。

## [0.50.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.33.0)。詳しくは各パッケージの CHANGELOG。

## [0.49.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (fence-kit 0.15.0 / perfboard-fence 0.32.0)。詳しくは各パッケージの CHANGELOG。

## [0.48.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.34.0 / perfboard-fence 0.31.0)。詳しくは各パッケージの CHANGELOG。

## [0.47.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.33.0 / circuit-fence 0.31.0 / fence-kit 0.14.0 / perfboard-fence 0.30.0)。詳しくは各パッケージの CHANGELOG。

## [0.46.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.32.0 / circuit-fence 0.30.0 / fence-kit 0.13.0 / graph-fence 0.3.0 / perfboard-fence 0.29.0 / scope-fence 0.6.0 / spectrum-fence 0.4.0)。詳しくは各パッケージの CHANGELOG。

## [0.45.0] - 2026-10-05

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.31.1 / circuit-fence 0.29.0 / vna-fence 0.6.0)。詳しくは各パッケージの CHANGELOG。

## [0.44.1] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.28.1)。詳しくは各パッケージの CHANGELOG。

## [0.44.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.31.0 / fence-kit 0.12.0 / perfboard-fence 0.28.0)。詳しくは各パッケージの CHANGELOG。

## [0.43.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.30.0 / circuit-fence 0.28.0 / fence-kit 0.11.0 / perfboard-fence 0.27.0 / vna-fence 0.5.0)。詳しくは各パッケージの CHANGELOG。

## [0.42.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.26.0)。詳しくは各パッケージの CHANGELOG。

## [0.41.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.25.0)。詳しくは各パッケージの CHANGELOG。

## [0.40.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.29.0 / fence-kit 0.10.0 / perfboard-fence 0.24.0)。詳しくは各パッケージの CHANGELOG。

## [0.39.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.28.0 / circuit-fence 0.27.0 / fence-kit 0.9.0 / perfboard-fence 0.23.0)。詳しくは各パッケージの CHANGELOG。

## [0.38.1] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.27.1 / perfboard-fence 0.22.1)。詳しくは各パッケージの CHANGELOG。

## [0.38.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.27.0 / circuit-fence 0.26.0 / fence-kit 0.8.0 / perfboard-fence 0.22.0)。詳しくは各パッケージの CHANGELOG。

## [0.37.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.26.0 / circuit-fence 0.25.0 / fence-kit 0.7.0 / perfboard-fence 0.21.0)。詳しくは各パッケージの CHANGELOG。

## [0.36.1] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.20.1)。詳しくは各パッケージの CHANGELOG。

## [0.36.0] - 2026-10-04

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.25.0 / circuit-fence 0.24.0 / copper-fence 0.7.0 / fence-kit 0.6.0 / perfboard-fence 0.20.0)。詳しくは各パッケージの CHANGELOG。

## [0.35.0] - 2026-10-02

### Fixed

- **` ```plantuml ` の直後の GitHub 用の画像も、プレビューで畳む。** PlantUML は別の拡張が図にするので、
  拡張が描くフェンスの一覧には入れず、畳む対象にだけ足した。畳まないと、PlantUML の図と GitHub 用の画像が 2 枚続けて出ていた。

## [0.34.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.24.0)。詳しくは各パッケージの CHANGELOG。

## [0.33.1] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.23.1 / circuit-fence 0.23.1 / copper-fence 0.6.1 / fence-kit 0.5.1 / graph-fence 0.2.1 / perfboard-fence 0.19.1 / scope-fence 0.5.1 / spectrum-fence 0.3.1 / vna-fence 0.4.1)。詳しくは各パッケージの CHANGELOG。

## [0.33.0] - 2026-09-30

### Added

- **9 つ目のフェンス ` ```logic `** — ロジックアナライザの画面 (Analog Discovery 3 の Logic。レーン・バス・カーソル・
  トリガ・UART の読み下し)。scope・spectrum・graph と同じくマップ (殻) を持たず、プレビュー・文法の色分け・
  スニペット (`logic`)・Problems パネルに出る。`data:` はまだ無い。詳しくは logic-fence の CHANGELOG。

## [0.32.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.23.0 / circuit-fence 0.23.0 / fence-kit 0.5.0 / perfboard-fence 0.19.0)。詳しくは各パッケージの CHANGELOG。

## [0.31.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.22.0 / spectrum-fence 0.3.0 / vna-fence 0.4.0)。詳しくは各パッケージの CHANGELOG。

## [0.30.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (copper-fence 0.6.0)。詳しくは各パッケージの CHANGELOG。

## [0.29.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (copper-fence 0.5.0)。詳しくは各パッケージの CHANGELOG。

## [0.28.0] - 2026-09-30

### Changed

- **束ねるフェンスを上げた** (perfboard-fence 0.18.0)。詳しくは各パッケージの CHANGELOG。

## [0.27.2] - 2026-09-29

### Fixed

- **束ねる circuit-fence を上げる** — 題も注釈も無い回路図が描けなかった。

## [0.27.1] - 2026-09-29

### Changed

- **束ねる circuit-fence を上げる** — `ic` の上下の辺の足の名前が隣とくっつかないようにする。

## [0.27.0] - 2026-09-29

### Changed

- **束ねる breadboard-fence・perfboard-fence を上げる** — 部品表の IC に働き (`2 入力 AND ×4`) を出す。
- **束ねる breadboard-fence・perfboard-fence を上げる** — 部品表を名前の順に並べる。

## [0.26.0] - 2026-09-29

### Added

- **束ねる circuit-fence を上げる** — 電源レールに電圧を書ける (`VCC: vcc a1 5V` で図に `+5V`)。

### Changed

- **束ねる circuit-fence を上げる** — 版の刻印を図の下から 1 行分離して置く。

## [0.25.4] - 2026-09-29

### Changed

- **束ねる breadboard-fence を上げる** — 部品の足先 (2 本足・3 本足) に配線の端と同じ金属の粒を置く。

## [0.25.3] - 2026-09-29

### Changed

- **束ねる breadboard-fence を上げる** — 部品リストの字を黒 (暗い配色は白) で書く。

## [0.25.2] - 2026-09-29

### Changed

- **束ねる breadboard-fence を上げる** — 配線の両端を剥き、芯線が穴の中央まで出ているように描く。詳しくは breadboard-fence の CHANGELOG。

## [0.25.1] - 2026-09-29

### Changed

- **束ねる breadboard-fence を上げる** — 部品の足を配線と同じ太さ・見やすい色で描く。詳しくは breadboard-fence の CHANGELOG。

## [0.25.0] - 2026-09-29

### Changed

- **束ねるフェンスを上げた** (breadboard-fence 0.18.1 / circuit-fence 0.21.0 / graph-fence 0.2.0 / scope-fence 0.5.0 / spectrum-fence 0.2.0 / vna-fence 0.3.0)。詳しくは各パッケージの CHANGELOG。

## [0.24.0] - 2026-09-29

### Added

- **フェンスの直後の GitHub 用の画像をプレビューで畳む。** フェンスの閉じの直後に画像 1 枚だけの段落
  (フェンスを図にしない GitHub のために置いた、同じ図の SVG) があると、図が 2 重に出ていた。
  閉じた見出し「GitHub 用の画像: 回路図」の下に畳み、開けば見比べられる。
  設定 `tommieFence.preview.imageAfterFence` (`collapse` 既定 / `hide` / `show`)。

## [0.23.0] - 2026-09-29

### Changed

- **束ねるフェンスを上げた** (circuit-fence 0.20.0)。詳しくは各パッケージの CHANGELOG。

## [0.22.0] - 2026-09-29

### Changed

- **ブレッドボードとユニバーサル基板の図で、部品名などの字そのものも透かす** (縁取りに加えて)。
  名札の下を通る配線が字越しにも見える。

## [0.21.0] - 2026-09-29

### Fixed

- **ブレッドボードとユニバーサル基板の図で、板の外の機器の足の名前が隣の名前とくっつかない**
  (PIR の `GND VCC OUT` が `GNDVCCOUT` と読めた)。縮めても入らなければ 2 段に互い違いに置く。
- **ブレッドボードの図で、板の外の機器の線が隣の線を横切らない** (足の並びと行き先の列の並びが同じとき。
  AD の `2+` の線が `1+` の線の上を横切った)。
- **回路図で、回した・反転したリレーの型番がコイルと接点を結ぶ破線に重ならない** (接点の外側に出す)。
- **ブレッドボードの図で、3 本足 (TO-92 など) の名札が足の列の穴を伏せない** (名札を足の名前の横に 1 行で置く。
  E の足の列を降ろす線が名札の下から出ていた)。

## [0.20.0] - 2026-09-29

### Added

- **DIP の足の名前の表に 3 つの型番を足した** (74HC595・CD4511B・CD74HC283)。
  束ねる circuit・breadboard・perfboard のフェンスで足に名前が出る。

### Changed

- **ユニバーサル基板の図で、DIP・リレーの足の名前を胴の中に刷る** (足から出る線が名前を横切らない)。
  ブレッドボードとユニバーサル基板とも、足の名前の字を胴の片側ごとに 1 つの大きさにした。
- **ブレッドボードとユニバーサル基板の図で、部品名・足の名前などの字の背景 (縁取り) を半分透かす**。
  名札の下を通る配線が途切れて見えなくなる。

## [0.19.0] - 2026-09-29

### Added

- **DIP の足の名前の表に 8 つの型番を足した** (CD4013B・CD4070B・CD40106B・74HC04・74HC08・74HC32・L293D・MCP3008)。
  束ねる circuit・breadboard・perfboard のフェンスで足に名前が出る。

## [0.18.0] - 2026-09-29

scope-fence 0.4.1 と spectrum-fence 0.1.0 と graph-fence 0.1.0 を束ねる。

### Added

- **束ねるフェンスが、型番が表にある DIP (NE555・LM358・TL071/072・CD4017・CD4040・CD4069・CD4071/4081/4011/4001 など) の足に名前と番号を刷る。**
  回路図は箱の中に名前、外側の端に番号。板は胴の縁に番号、胴の外側に名前。名前でも番号でも配線でき (`U1.TRIG` = `U1.2`)、
  ネットリストは名前で出る。表に無い型番は番号だけでお知らせ。詳しくは各フェンスの CHANGELOG。
- **8 つ目のフェンス ` ```graph `** — 教科書の x-y グラフ (周波数応答・特性曲線)。計器の画面ではない。
  scope・spectrum・vna と同じくマップ (殻) を持たず、プレビュー・文法の色分け・スニペット (`graph`)・
  Problems パネルに出る。`data:` (測った値の CSV) はデスクトップ版だけが `.md` の隣から読む。
- **7 つ目のフェンス ` ```spectrum `** — スペクトラムの画面 (FFT 型の Analog Discovery と
  掃引型の tinySA)。scope・vna と同じくマップ (殻) を持たず、プレビュー・文法の色分け・
  スニペット (`spectrum`)・Problems パネルに出る。`data:` はデスクトップ版だけが `.md` の隣から読む。
- **6 つ目のフェンス ` ```scope `** — オシロスコープの画面 (時間波形)。vna と同じく
  マップ (殻) を持たず、プレビュー・文法の色分け・スニペット (`scope`)・Problems パネルに出る。
  `data:` (WaveForms の CSV) はデスクトップ版だけが `.md` の隣から読む。

### Changed

- **束ねるフェンスが、黙って別の意味に読んでいた値の書き方を断る** (直下の CLAUDE.md の
  文法の方針 1)。breadboard と perfboard は読めない抵抗値 (`whatever` `10k 1% 2%`) と
  コンデンサ・インダクタの素の数 (`47`) を断る。circuit は C・L・水晶・電流源の素の数と
  大きい `K` (`100K`) を断る。vna は L・C と周波数の素の数を断る。copper は長さに `mm` を要り (`3.06mm` `4x4mm` `h: 1.6mm`)、
  `f:` の素の数を断る。書き方は各フェンスの CHANGELOG。スニペットの copper も `mm` 付きに直した。
- 殻を持たないフェンスの口を `vna.ts` / `vnaData.ts` から `mapless.ts` / `neighborData.ts` に
  改めた (vna と scope の 2 つを並べる)。

## [0.17.1] - 2026-09-28

circuit-fence 0.15.1 を束ねた。

### Fixed

- circuit: **抵抗を箱で描く流儀 (`standard: jis` / `european`) の可変抵抗の矢が、右上を
  向かなかった** (横に置くと左上、縦に置くと右下)。どう置いても右上を向く。

## [0.17.0] - 2026-09-28

circuit-fence 0.15.0 を束ねた。

### Added

- circuit: **可変コンデンサ (`capacitor-var`)**。極板 2 枚を斜めの矢が貫く記号で、
  ポリバリコン・トリマを描く。バリキャップ (`varicap`) とは別の種類。Fence Editor の
  パレットは「バリコン」でも引ける。

### Fixed

- circuit: **可変抵抗の矢が、置いた向きによって右上を向かなかった** (横に置くと左上)。
  置いた向きごとに返して、どう置いても右上を向く。

## [0.16.1] - 2026-09-28

circuit-fence 0.14.1 を束ねた。

### Changed

- circuit: **電流の矢 (`i=`) と、矢で描く電圧 (european / jis) を 4 分の 3 に縮めた**。
  矢が字より目立ちすぎた。

### Fixed

- circuit: **縦に置いた LED の値が光の矢に食い込んで見えた**。値を矢の先からさらに 0.2 cm 外に置く。

## [0.16.0] - 2026-09-28

circuit-fence 0.14.0 / breadboard-fence 0.14.0 / perfboard-fence 0.12.0 /
copper-fence 0.3.0 / vna-fence 0.2.0 を束ねた。

### Changed

- 5 つのフェンスとも、**図の右下に処理系の版 (`circuit-fence 0.14.0` など) を既定で刻む**。
  今までは `style: stamp: on` を書いた図だけだった。刻まないときは `style:` に `stamp: off` を書く。

## [0.15.4] - 2026-09-28

breadboard-fence 0.13.2 を束ねた。

### Fixed

- breadboard: **縦に立てた部品の名札が胴の下端に食い込んでいた** (a〜e 行に立てた抵抗で
  一番下の色の帯が隠れた)。胴の長さも数えて、名札を胴の下端の下に出す。
- breadboard: **縦に立てた胴の下から列番号の欠片が覗くことがあった**。胴が乗る所の番号は伏せる。

## [0.15.3] - 2026-09-26

breadboard-fence 0.13.1 / perfboard-fence 0.11.1 を束ねた。

### Fixed

- breadboard: **白い線と既定の灰色の線が板や部品の足に溶けて見えなかった**。縁取りを敷く。
- breadboard: **`[h10]` などで曲げた線・機器からの線・上下のレールを渡す線が、穴の行や
  列の上を走り、そこにつながって見えていた**。行と行、列と列の間を通す。
- breadboard: **部品の名札に下の行の穴の欠片がかぶっていた**。名札の下には穴を描かない。
- perfboard: **端面の SMA が行の名前を隠していた**。

## [0.15.2] - 2026-09-26

circuit-fence 0.13.1 を束ねた。

### Fixed

- circuit: **LED・フォトダイオードの値が光の矢に重なっていた**。値を矢の先より外に置く。
- circuit: **DIP の型番が足の番号に重なり、長いと箱からはみ出していた**。立てた箱では
  型番を箱の下の外に出す。
- circuit: **`type: device` に `turn: mirror` を付けると、名前が足の名前に重なっていた**。

## [0.15.1] - 2026-09-25

circuit-fence 0.13.0 を束ねた。

### Changed

- circuit: **値の接頭辞 `u` を `µ` で出す** (`1.5u` → `1.5 µF`)。今までは字のまま
  `1.5 uF` と出ていた。数式の `\mu` で組む (斜体の µ)。

### Fixed

- circuit: **題が一番上の記号 (計器の丸など) に重なる**。題を図の上端から 4pt 離した
  (図の高さが 4pt 増える)。

## [0.15.0] - 2026-09-25

breadboard-fence 0.13.0 / perfboard-fence 0.11.0 / vna-fence 0.1.1 を束ねた。

### Added

- **短いフェンス名 ` ```bread ` / ` ```perf `。** こちらを正にした。長い綴り
  (` ```breadboard ` / ` ```perfboard `) は別名として**今後も動く** — 期限を切らない。
  プレビュー・文法の色分け・Fence Editor・Problems パネル・題の釦のどれもが
  両方の綴りを読む。

### Changed

- スニペットの本文と、Fence Editor が空の文書に作るフェンスを短い綴りで書く。
  スニペットは `bread` / `breadboard` (`perf` / `perfboard`) のどちらを打っても出る。
- Problems パネルの「コード」の欄と報告の名札が `bread` / `perf` になった。

### Fixed

- **題と太字の Ω が Windows の VS Code で別の字に化けうる** (breadboard・perfboard・
  vna)。太字は欧文のフォントを先に並べる。

## [0.14.0] - 2026-09-25

circuit-fence 0.12.0 を束ねた。

### Added

- circuit: **伝送線路 (`tline`)**。値は特性インピーダンス (Ω)。copper の例に添えた
  等価回路がこれで描ける。

## [0.13.0] - 2026-09-25

vna-fence 0.1.0 を束ねた。**5 つ目のフェンス ` ```vna `** — VNA (NanoVNA) の画面。

### Added

- **vna: NanoVNA の画面** — S21 / S11 の Log Mag・位相・群遅延・Smith・極・SWR・
  R / X / |Z|・TDR を、理想の模型 (`dut:`、破線) から計算し、`.md` の隣に置いた
  Touchstone (`data:`、実線) を重ねる。マーカーの読み値は図の下の表。
  プレビュー・文法の色分け・スニペット (`vna`)・Problems パネルに出る。
  **`data:` を読むのはデスクトップ版だけ** (プレビューしている文書と同じ場所の
  通常のファイル。シンボリックリンクは辿らない。web 版は「読めません」と言って
  理想だけ描く)。**マップ (Fence Editor) は無い** — 図の中に動かす部品が無い。

## [0.12.0] - 2026-09-25

copper-fence 0.2.0 を束ねた。

### Added

- copper: どの図の下にも**裏から見た図** (左右反転。裏のベタ・via・切り欠き・SMA の腕)。
  `style: back: off` で消せる。

## [0.11.1] - 2026-09-25

copper-fence 0.1.1 を束ねた。

### Fixed

- copper: 題の Ω が Windows で化けた (`50и`)。題の字の種類を欧文から並べる。

## [0.11.0] - 2026-09-24

copper-fence 0.1.0 を束ねた。**4 つ目のフェンス ` ```copper `** — 銅張り基板の寸法図。

### Added

- **copper: 銅張り基板のマイクロストリップ・CPW・Manhattan の島** — 位置は mm の
  `x,y`、線路の字に幅・Z0・電気長、線路の上のチップは線路を切る、端面 SMA、
  ネットリストと ERC。プレビュー・文法の色分け・スニペット (`copper`)・Problems
  パネル・マップのエディタ (1mm の升、線路を引くと 50Ω の幅) まで、他の 3 つと同じ。

## [0.10.1] - 2026-09-24

breadboard-fence 0.12.1 と perfboard-fence 0.10.1 を束ねた。

### Fixed

- **DIP・名前付き DIP・マイコンボードの足の番号が実物の鏡像だった** (breadboard の
  上のブロックに置いたもの、perfboard の全部)。実物を上から見た並び (切り欠きを
  左にして 1 番が左下、反時計回り) に直した。部品が覆う穴は変わらず、足の番号だけが
  変わる。IC へ穴で配線していた図は、つながる先を確かめてほしい。
- 2 列の形は裏返せない (`mirror` とマップの裏返しを断る)。実物は裏返して挿せない。
- perfboard: フォトダイオードの当たり判定を描く玉 (砲弾型) に合わせた。

## [0.10.0] - 2026-09-24

circuit-fence 0.10.0、breadboard-fence 0.12.0、perfboard-fence 0.10.0 を束ねた。
回路の教科書に要る部品を 3 つのフェンスに足した。

### Added

- **circuit: 板の外の機器・モジュール (`device`)** — 実体配線図の 2 つと同じ
  マップ形式 (`type: device` / `at` / `pins` / `label` / `turn`)。足の名前を刷った箱で
  描き、配線からは名前でも番号でも指せる。
- **circuit: モータ (`motor`)** — 丸に M の 2 端子。
- **リレー (`relay`)・フォトカプラ (`photocoupler`)・7 セグメント LED (`seg7`)** を
  3 つのフェンスで。足の名前と番号は 3 つで同じ表 (G5V-2 / PC817 / 5161AS)。
  板の 2 つは DIP と同じ置き方、回路図はリレーとフォトカプラを記号で、7 セグを
  足の名前を刷った箱で描く。
- **フォトトランジスタ (`phototransistor`)** — 足は C と E の 2 本。板では黒い
  砲弾型 (`3mm` / `5mm`)。
- **3 本足の IC (`ic3`)** — ホール素子・LM35・メロディ IC などを 1 つで受ける。
  回路図はレギュレータと同じ箱に書き手の足の名前を刷り、板はトランジスタと同じ
  3 つの穴 (`to92` / `to220`)。

### Changed

- circuit: ネットリスト・ERC・お知らせで、箱の足を図に刷ってある名前で言う
  (`U1.GP0` `J1.VBUS` `U1.Vout`)。
- breadboard: 3 本足の足の名前が隣とぶつかるときだけ縮める。

## [0.9.1] - 2026-09-24

circuit-fence 0.9.4 を束ねた。

### Fixed

- **circuit: マップで、回した箱の足の名前と切り欠きが重ならなくなった。**
  回した `pico2` で足の名前が真ん中で重なり、回した DIP で切り欠きが番号に
  触れていた。

## [0.9.0] - 2026-09-24

breadboard-fence 0.11.0 と perfboard-fence 0.9.0 を束ねた。

### Added

- **面実装の部品を置けるようになった** (板の 2 つ)。変換基板に載せた姿
  (`transistor/sot346-dip`、`dip8/sop`) は breadboard と perfboard の両方で、
  板に直付けした姿 (`transistor/sot346`、`resistor/2012`、`diode/sod123` など) は
  perfboard だけで書ける。**S-Mini (SC-59・SOT-346) は `sot346`**。
- マップのパレットの種類の欄に、面実装の姿が並ぶ。perfboard で直付けの姿を
  1 穴で置くと、置き方どおりに穴を並べる (チップは隣の穴、SOT は三角)。

## [0.8.2] - 2026-09-23

circuit-fence 0.9.3 を束ねた。

### Fixed

- **circuit: マップで、回した DIP とマイコンボードの切り欠きが 1 番ピンの隣に
  出るようになった。** `r90` と `r180` で反対の端に出ていた。

## [0.8.1] - 2026-09-23

circuit-fence 0.9.2 を束ねた。

### Fixed

- **circuit: マップで、USB コネクタとレギュレータの足へ引いた線が足の点から
  出るようになった。** 箱の真ん中から斜めに出ているように見えていた。
- **circuit: マップで、足の升の真下・真横へ折った線が直角になった。**
  角が足に重なって 1 本の斜めの線になっていた。

## [0.8.0] - 2026-09-23

perfboard-fence 0.8.0 を束ねた。

### Added

- **perfboard: 番地で置いた機器の箱が板に被ると、帯と Problems に出る。**
  避けられる番地を添える (`USB の箱が板に重なっています (-a10)。-b10 から上に
  置くと板を避けられます`)。

### Fixed

- **perfboard: 板の外に書いた注釈が題に重ならず、図の外で切れなくなった。**
- **perfboard: 行と列の名前が、板の外の機器の足と配線に隠れなくなった。**
  名前を線の上に、地の色で縁取って描く。

## [0.7.0] - 2026-09-22

### Added

- **3 つのフェンスに USB コネクタ (`usb-a` / `usb-c`) が入った** (circuit-fence 0.9.0 /
  breadboard-fence 0.10.0 / perfboard-fence 0.7.0)。マップのパレットにも絵つきで
  出る。板の 2 つはパレットから 2 つの穴を結んで置く (電源だけの変換基板)。

## [0.6.1] - 2026-09-22

### Fixed

- **部品をドラッグすると、影が掴んだ所からずれていた。** 胴の途中を掴んで
  持ち上げると、1 升目は影のアンカー (書かれた 1 つ目の穴) がカーソルに来て、
  隣の升へ移った瞬間に掴んだ差のぶん飛んでいた。持ち上げた直後の試し当てに
  掴んだ升が添わなかったため。掴んだ升へ戻ったときも同じ飛び方をしていた
  (差が 0 なら行き先はアンカーそのものなのに、落とした升を返していた)。
  circuit では升の中のどこを掴んだか (1/10 升の端数) も落としていたので、
  影も落とし先も最大で半升ずれていた。まとめて選んで動かすときも、
  押した部品の掴んだ差を引く (影と落ちる所が揃う)。

## [0.6.0] - 2026-09-21

**0.4.0 と 0.5.0 は Release を出していない。** 同じ日に続けて入れたので、
Release はこの版から取る。題の釦・スニペット・Problems は下の 2 つの節にある。

### Added

- **絵札。** 拡張ビューと Release の頁に、playground と同じ図案 (穴の並んだ板に
  1 本の配線) が出る。
- **英語。** 命令の題・設定の説明・拡張の案内文は英語が元になり、VS Code の
  表示言語が日本語なら日本語で出る。マップ (webview) の字とフェンスが言う文面は
  日本語のまま (マップは playground と共有している)。

### Changed

- **VS Code 1.90 以上が要る** (前は 1.75 と書いていた)。本物の VS Code で
  試すようにしたら、1.75 ではマップが開かなかった — 窓の鍵 (nonce) を作る
  `crypto` が、拡張ホストの Node が 20 になる 1.90 まで大域に無い。書いていた
  下限は一度も確かめていなかった。1.90 と最新で試験が通る。
- **命令の題を改めた。** 「Open the Fence Editor」(日本語では「図を掴んで動かす
  (Fence Editor)」)、「Move a Circuit Part by Address」「Move a Circuit Node by
  Address」。分類は 3 つとも `tommie-fence`。**命令の id は変わらない**
  (キー割り当てはそのまま効く)。
- マップの操作に失敗したときの頭を「Circuit Fence:」から「tommie-fence:」に。
- README を使う人向けに書き直した (英語。日本語はリポジトリの README.ja.md)。

### Fixed

- **板の 2 つで、`style: debug: off` がマップの帯と Problems のお知らせを
  伏せていなかった。** プレビューの帯と circuit は伏せていた。読めなかった行と、
  頼んで出す ERC は伏せない。
- **差分の窓で古い版を開くと、同じ読めない行が Problems に 2 回並んでいた。**
  古い写し (`git:`) には診断を置かない。

## [0.5.0] - 2026-09-21

### Added

- **読めなかった行とお知らせを Problems パネルに出す。** 読めない行に波線が付き、
  `Ctrl+Shift+M` の一覧から押すとその行へ飛ぶ。これまでは図の下の帯とマップの
  帯と CLI にしか出ず、字で書く人は図の下まで見に行っていた。

  重さは、読めなかった行が **エラー**、読めたが思ったとおりには出ないもの
  (お知らせ) が **警告**。出どころは `tommie-fence`、コードはフェンスの名前。
  **帯はそのまま残る** (プレビューとマップの帯が正で、Problems は写し)。

- **設定 `tommieFence.problems.erc`** — ERC (そのとおりに組んでも動かない
  ところ) も Problems に **情報** として出す。**既定は出さない** — 組んでいる
  途中の板は足 1 本ごとに「つながっていません」が出て、直す場所のある報告が
  埋もれる (マップの帯の「検査 N」を普段は畳んでおくのと同じ考え)。

### Changed

- **起きる時を manifest に書いた** (`onLanguage:markdown`)。Problems と題の釦
  (0.4.0) は拡張が起きていないと出ない。これまでは、Markdown 拡張がプレビューの
  部品 (markdown-it のプラグイン) を読みに来るときに一緒に起きていて、`.md` を
  開けば起きてはいた (VS Code 1.138 で確かめた) が、それは向こうの作りの都合。

### Fixed

- **板の 2 つで、マップの帯の行を押すと 1 行上へ飛んでいた。** 行のずらし方が
  1 つ少なかった (プレビュー・CLI・circuit の帯は正しかった)。あわせて、帯の
  文面が「3 行目」とフェンスの中の行を言っていたのを、Markdown の行
  (circuit と同じ) にした。

## [0.4.0] - 2026-09-21

### Added

- **フェンスのある `.md` のタブの題に、掴んで動かす釦。** 基板の絵の釦で、
  押すと横にマップが開く (`tommie-fence.openMap` と同じ)。これまで入口は
  命令パレットと「エディターで開く」の一覧だけで、`.md` を開いた人が
  図を掴めることに気づく手掛かりが画面に無かった。

  **フェンスの無い `.md` には出さない** — Markdown を書く人の全員が電子工作を
  しているわけではない。数えるのはプレビューで図になるフェンスだけで、
  ほかのコードブロックの中に書いた ` ```circuit ` では出ない。

- **3 つのフェンスの骨組みをスニペットで出す。** 空の行で `circuit` /
  `breadboard` (`bread`) / `perfboard` (`perf`) と打って **Ctrl+Space**。
  題を打ち替えて Tab で配線の最後の行へ移る。中身はすぐ図になる最小の例
  (LED と抵抗、回路図は RC ローパス)。Markdown は打っただけでは候補を
  出さない設定が既定なので、Ctrl+Space で呼ぶ。

### Changed

- **設定の名前を `tommieFence.map.noteFrame` に改めた。** 3 つを 1 つに畳んだとき
  命令は `tommie-fence.` に直したが、設定だけが `circuitFence.map.noteFrame`
  のまま残っていた。**旧い名前も読み続ける** (新しい名前に何も書いていない
  ときだけ)。設定の画面では旧い名前に「改名しました」と出る。

- **掴んで動かす命令は、カーソルがフェンスの外でも開く。** 文書のいちばん上の
  フェンスへカーソルを移して開く。前は「フェンスの中にカーソルを置いてから
  開きます」で止まっていた。題の釦から開く人はカーソルの場所を気にしていない。

## [0.3.3] - 2026-09-10

### Added

- **editor の帯に「検査 N」の釦。** 図のとおりに組んでも動かないところ (ERC) を、
  **件数だけ出して中身は畳んでおく**。押すと帯に広がり、もう一度押すと畳む。
  押した状態は手元だけのもので、フェンスには書かない。

  これまで circuit の ERC は CLI からしか見られず、perfboard は帯に出しっぱなし
  だった。**この板は全穴が独立していて繋ぎ忘れが足 1 本ごとに出る**ので、
  組んでいる途中はほとんどが「まだつないでいない」になり、直す場所のある報告が
  そこに埋もれていた。件数はいつも数えているので、押す前に見るものがあるかは分かる。

  **ERC を持たない breadboard では釦を出さない** (列が最初から導通していて
  繋ぎ忘れが目に留まるので、この板には ERC が無い)。当たり判定 (胴の重なり) は
  帯に残る — 置いたその場で直す間違いで、中間状態ではない。
  **プレビューと CLI の見え方は変わらない。**

- **`FenceView.erc`** — フェンスが ERC の件数と中身を殻へ渡す口。**任意** で、
  持たないフェンスでは殻が釦を組まない。

- **節点を引きずる (`G`) ときも、配線の影を出す。** そこへ来ている配線を薄くし、
  動かないほうの端から行き先へ破線を引く。置けない所では赤。今までは行き先の
  穴が光るだけで、来ている線がどう引き直されるかが見えなかった。

- **配線の端に載ると、掴む端を輪で示す。** 状態欄も「配線の端: ドラッグで
  引き直す」と言う。分岐点でどちらの端を掴むかが、押す前に分かる。

- **`SessionHost.onBind`** — 掴むフェンスが変わったことを宿主に伝える口。
  **同じ文書を殻の外にも映している宿主**が、どのフェンスを見せるかを揃える
  ために要る。VS Code は使わない (カーソルが正で、殻が追う側)。

- **`Outgoing` の `notice`** — 宿主からのお知らせを帯 (読めなかった行と
  お知らせ) に足す口。殻の外で起きたことを言う先が要る宿主のためのもの。

### Changed

- **読めない行があっても、エディタが止まらなくなった。** これまでは YAML が
  1 か所でも転ぶとフェンス全体を捨てていたので、升目が空になり、置く・動かす・
  消す・名前を変えるが**すべて**「フェンスを読めないので…できません」で
  断られていた。直す場所を掴める窓が、直したい瞬間にだけ消えていたことになる。

  これからは**読めた所まで返す**。`yaml` は転んだ行の前後を残すので、読めた
  部品と配線はそのまま図になり、読めなかった行だけが行番号つきで帯に出る。
  置いた行は読めた部品の後ろに入り、**転んだ行は 1 字も触らない** (直すのは
  書いた人)。図 (プレビュー) も同じで、板の 2 つは板を必ず描き、circuit は
  読めた部品が 1 つでもあれば図を出す。

- **`board:` を書く前の perfboard フェンスにも置けるようになった。** 板が
  決まらないと穴の数が決まらないので、これまでは空のフェンスを読めないものと
  して扱っていた。**書き始める前から止まる**ということなので、既定の板
  (`25x15`) で描き、最初に部品か配線を置いたときに `board: 25x15` を書く。

- **本文が 0 行のフェンスにも書き戻せるようになった。** 入れ替える行が無い
  だけで書き足せないわけではないのに、書き戻しが「0 行」を断っていたので、
  空のフェンスに最初の 1 つを置くと「書き換えられませんでした」で終わっていた。

- **`board:` が読めないときに、何の板で描いたかを言うようになった。** 書いた板と
  描いた板が食い違ったまま黙っていると、読み手が図を信じてしまう。`board:` を
  マップで書いて色だけが読めないときは、**書いてある `size:` の板で描く**
  (前は板ごと捨てて既定の板になっていた)。

- **フェンスが 1 本も無い文書でも置けるようになった。** 前は「この文書に …
  フェンスがありません」と言って終わりだったので、新しい `.md` を開いた人は
  まず字でフェンスを書かないと図を掴めなかった。**升目を出し、置いた瞬間に
  文書の終わりへフェンスを 1 本作る**。書いてある字は 1 字も消さない。
  作るのは**タブや頁そのものがマップのとき**だけで、カーソルを追うパネルは
  今までどおり案内を出す (フェンスの外にあるカーソルからは、作る行を決められない)。

- **置いた行が読めないときは断るようになった。** 根がマップでない本文
  (ただの字) へ行を足すと足した行ごと読めなくなるので、「置きました」と言って
  何も増えないことがあった。置いたあとに読み直して、居なければ理由を言う。

- **狭いパネルの字と釦を iOS の寸法にした。** 44px 角は**押せる面**の下限で、
  枠の高さの決めではない。iOS のタブ棒は札 10pt・絵 25pt と小さいまま、
  押せる面が 49pt ある。同じように分けて、縮めるのは字と絵だけにした
  (地の字 15px → 13px、道具の絵 20px → 17px、絵だけの釦 44px → 36px)。
  **押す面は動かしていない** — 道具は 44px のまま、部品や色の一覧の行も
  44px のまま (隣を押すと別の部品が置かれるため)。
  欄の 16px も動かさない (切ると iOS が頁ごと拡大する)。

- **狭いパネルの姿を見直した。** 道具の列を下端に貼り付け (中身がどう動いても
  場所が変わらない)、部品の一覧の行を 44px → 32px に詰め、上の帯の段の間を
  詰めて印を太く濃くした。フェンスの選び手と送りの釦を 1 行に収め、長い題は
  24 字で切る。**高さが足りないとき** (500px 以下) は道具を右へ 2 列で戻し、
  指の案内を畳む。

- **属性の引き出しの印を、部品 (抵抗) の絵にした。** 中身が部品の一覧と属性
  なので、絵がそのまま中身を言う。**言語で描き分けない** — 印は「そこに何が
  あるか」を言うもので、「いま何の言語か」を言うものではない。

- **フェンスの一覧に添える言語名を、その文書に 2 つ以上あるときだけ出す。**
  1 つの言語で書かれた `.md` では、毎行の `(circuit)` は無駄な字だった。

- **消すと、見出しのコメントも一緒に消える。** 見出していた行 (すぐ下から、
  次の見出しか浅い行まで) が全部消えたときだけ。1 行でも残れば残す。
  `parts:` を全部消すと `# 増幅段` だけが宙に残っていた。部品が連れていく
  配線の見出しも同じ。空行の前のコメントや塊の終わりの添え書きは見出しでは
  ないので残る。消えた行数は帯に出す (「コメント 2 行も一緒に」)。

### Removed

- **板 2 つの「フェンスを読めませんでした」のカードを外した** (`.breadboard-error-card`
  / `.perfboard-error-card` と、その中の `-error-title`)。板は必ず描けるように
  なったので、この形は出なくなった。読めなかった行は図の下の帯
  (`.breadboard-errors` / `.perfboard-errors`) に出る。circuit のカードは残る
  (部品が 1 つも読めないと図が組めないため)。

### Fixed

- **板 2 つで、1 行に並べた部品 (`parts: {R1: …, D1: …}`) の欄を直すと行が
  壊れていた。** 行を部品 1 つと見て欄を探していたので、D1 の値を直すと
  `parts: {R1: red b12 b13}` のように**隣の部品ごと消え**、種類を直すと
  `parts:` の鍵のほうを書き換えていた。**その部品の範囲 (`,` か `}` の手前まで)
  だけを書き換える**。circuit はこの形の欄と向き (`r90` / `mirror`) を
  「手で書きます」と断っていたが、3 つとも同じ範囲の決め方で直せるようにした
  (`,` `{` `}` `[` `]` は区切りと読まれるので、この形の値には書けない)。
  範囲が決まらない形 (項目が次の行へ続く) と、**書いたあと読み直すと狙った欄
  以外まで変わる形**は、字を書かずに「手で書きます」と断る。

- **1 行に並べた注釈と配線 (`notes: [...]` / `wires: [...]`) を掴んで直すと、
  行が壊れていた。** 注釈の字・向き・複製と板の配線の色が、行を項目 1 つと
  見て書き換えていたので、色は `]` の外に `red` が付き、字は `notes:` の鍵の
  `:` から後ろを丸ごと差し替え、複製は `notes:` の鍵ごと 2 行目を作り、
  配線の端の付け替えは `[a1` `a3,` の括弧と区切りごと差し替えていた
  (3 つのフェンス)。この形では書き換えずに「手で書きます」と断る。
  **注釈の名札は行番号**なので、1 行に 2 つ以上並んでいるときは、どれを
  掴んだか見分けられないとして注釈の操作をすべて断る (前は 2 つ目を掴んでも
  1 つ目を書き換えていた)。部品を動かす・節点を動かす・改名は並べた形でも
  壊さないので今までどおり通る。例と文法リファレンスにこの書き方は無い。

- **読めない行が残る `parts:` / `wires:` / `notes:` から最後の 1 つを消すと、
  鍵の行ごと消えてフェンスが読めなくなっていた。** 読めた項目だけを見て
  「最後の 1 つだから鍵も消す」と決めていたので、残った読めない行
  (perfboard の数珠つなぎ `- a2 -- b2 -- c5` など) が上の鍵の中身として読まれた
  (3 つのフェンス)。鍵の下に字として書かれた項目が全部消えるときだけ鍵を消す。

- **改名で、1 行に並べた注釈や配線の中の古い名前を取りこぼしていた。**
  `notes: [circle R1 red, circle R1 blue]` の R1 を改名すると 2 つ目が `R1` の
  まま残り、circuit では `wires: [U1.out -- a1, …]` の `[U1.out` を綴りとして
  拾えず、**配線が黙って切れていた** (3 つのフェンス)。同じ行の前の項目の続きから
  探し、括弧と区切りでも綴りを切る。書いたあと読み直して古い名前が残るなら、
  改名せずに断る。circuit は `notes: [circle R1]` の改名を断っていたが、
  板の 2 つと同じく書き換える。

- **breadboard で、1 行に並べた配線 (`wires: [a10 -- b12, …]`) の節点を掴めなかった。**
  行末の `[…]` をヒント (`- a1 -- a3 [v-20]`) として落としていたので、並びごと
  消えて番地が 1 つも見つからなかった。値の頭の `[` は並びとして残す。
  あわせて板 2 つで、1 行に配線が 2 本以上ある行 (並べた形・数珠つなぎ) の番地を
  配線の本数ぶん数えていたのを直した (節点の使われている数が倍になっていた)。

- **circuit で、`{ }` の中に 1 行 1 部品で書いた部品を動かすと、区切りの `,` が
  消えていた。** 1 行に部品が 1 つなのでブロック形式と見て行ごと組み直していた。
  フロー形式の中なら番地の綴りだけを差し替える。

- **板 2 つで、行末にコメントがある部品に欄を足すとコメントの中に書いていた。**
  `D1: led b12 b13 red  # 表示` にラベルを足すと `# 表示 l=状態` になり、
  足したつもりの欄が黙って消えていた。コメントの手前に書く。

- **板 2 つで、フロー形式に足せないときの断りの尻尾が消す側の文面だった。**
  「行ごと足せません。**手で消します**」と出ていた。足せないときの直し方は
  手で**書く**ほう。消す側の文面から綴りを差し替えて作っていたのが原因で、
  足せない側の文面を別に持つようにした。

- **狭いパネルで、下の道具の列が見切れていた。** 道具を下端の横並びにすると
  図の高さが主軸になるが、図に `min-height` を指定していなかったので、
  flex の既定 (`auto` = 中身より小さくしない) が効いて図が縮まず、
  道具・帯・状態欄を枠の外へ押し出していた。枠は `overflow: hidden` なので、
  押し出された分は**スクロールもできずに消える**。iPhone SE の縦
  (375x667) で 36px 分が消えていた。

- **iOS で、図を触ると本文の選択や共有の吹き出しが割り込んでいた。**
  長押しに iOS の「コピー | 検索」が重なり、2 本指の操作が頁の拡大に
  取られていた。図の上では選択と吹き出しを止め、拡大はマップが受け持つ。

- **1 つの `.md` に 2 つの言語が混ざっていると、一覧から選べなかった。**
  フェンスの一覧は 3 つの言語を混ぜて行順に並べるのに、選んだ行は**いまの
  言語だけ**で引いていたので、別の言語の行を選ぶと「フェンスがありません」と
  言っていた。言語をまたいで探す。

- **掴んで動かすとき、図の中に元の字 (`notes: source`) が出ていた。**
  あれは公開する図に「元の字」を添えるためのもので、editor では字は隣の
  エディタに出ている。二重になるうえ、**板より高い帯が付いて図そのものが
  小さくなる** (実測で板が枠の 1/3 ほどになっていた)。
  **貼る図は 1 バイトも変えない** — プレビューと `.svg` は今までどおり。

- **面のどこでも、ブラウザの右クリックの一覧を出さないようにした。**
  こちらの一覧を開いた後、その一覧の上で右クリックすると素通りしていた。
  欄 (`input` / `textarea` / `select`) では残す — 貼り付けに要る。
  (VS Code の webview には元から無いので、拡張では見た目が変わらない。)

- **まとめて操作すると、閉じ記号の前に空行が 1 つ増えていた。** 範囲削除や
  まとめて動かす・複製するときは、剥がした本文をそのまま書き戻していたので、
  本文の末尾の改行のぶん 1 行多く書いていた。**箇条書きの中のフェンスでは
  字下げまで消えていた** (フェンスが箇条書きから外れる)。変わっていない行は
  文書の行をそのまま使い、変わった行だけに開き記号の字下げを付ける。

- **中身を全部消したフェンスで、戻すことも置くこともできなくなっていた。**
  本文が 0 行になり、書き戻す範囲が無くなっていた。空の 1 行を残す。
  (VS Code は範囲の中身を空にするだけなので元から 1 行残り、拡張では
  起きていない。行ごと抜く宿主 — playground — で起きていた。)

- **分岐点で、光る配線と引き直される配線が食い違っていた。** 2 本が重なる所で、
  ホバーと選択は太い線の当たり判定 (別の配線のものかもしれない) を先に採り、
  引きずると端の的の配線の端が動いていた。端の的を先に採る — 端は線より上に
  描いてあるので、図の重なりとも揃う。

- **題を書いていない図が 2 つ以上ある文書で、直すと図が 1 本目へ飛んでいた。**
  頁は字が変わるたびに「いまのフェンス」を**種類と題**で探し直していたので、
  題が無い図はどれも見分けが付かず、2 本目を直すたびに 1 本目が当たっていた。
  **1 本目が読めないフェンスなら図が白くなり**、置いた部品が消えたように見える。
  行で追う (変わった所より上は同じ行、下はずれた行) 。行で当たらないときだけ
  今までどおり題で探す。(頁だけの話。VS Code はカーソルが正で、殻が追う側。)

- **読めなかった行の名前を、次の部品の名前に選んでいた** (circuit / perfboard)。
  種類の綴りを間違えた行 (`R1: resistr a1 a3`) の部品は数に入らないので、
  `R1` が空いていることになり、同じ名前の行を足していた。帯には「二重に
  定義されています」「部品の名前が重なっています」が出て、置いた部品は図に
  出ない。**`parts:` の下に字として書かれている名前も使用中**として数える
  (3 つのフェンスで同じ手。perfboard は機器の名前もこれで数に入る)。

- **`parts:` の最後が入れ子で書いた部品 (機器など) だと、置いた途端に図が
  消えていた。** 新しい行を最後の部品の**頭の行**の次に足していたので、
  `BAT:` と `type: device` の間に入り、中身が新しい行の続きに読まれて
  フェンス全体が読めなくなっていた (breadboard の例 `09-am-radio.md` で
  抵抗を置くと起きた。複製も同じ)。ブロックの終わりの後ろに足す。
  板に挿す部品は板に挿す部品の並びの末尾に置き、機器の見出し
  (`# ボード外`) の下へは入れない。

## [0.3.2] - 2026-09-07

### Fixed

- **図の上に浮かぶものが、図と一緒に流れていた。** 右クリックの一覧・囲みの帯・
  部品を選ぶ窓を、中身ごとスクロールする箱の中に絶対配置していたので、
  スクロールしたぶんだけ押した所からずれていた。深くスクロールしていると
  画面の外へ出て「出ない」ように見える (実機で breadboard で踏んだ)。

- **配線の端を掴んでも、端として扱われないことがあった。** 掴むための太い線は
  端が四角いので線の先端ちょうどには載っておらず、そこを押すと節点の引きずりに
  落ちていた。同じ配線でも押した端によって結果が変わり、引き直しの影が出たり
  出なかったりする。端の丸に載っていれば、いつでもその配線の端として掴む。

- **まとめて消すと、消したはずのものが残ることがあった。** 注釈は行番号、同じ
  名前の記号は書いた順で指すので、1 つ消すたびに残りの指し先がずれる。部品は
  足を指す配線も連れていくため、順番だけでは足りない。下の行から消し、行で指す
  ものは当てる直前に数え直す。**選んでいない配線を消してしまう**場合もあった。

- **カーソルの下の穴が、印で隠れていた。** 触れている穴を升いっぱいに塗って
  いたので、穴そのものが見えなくなっていた。升より小さい輪にして中を空ける。

### Added

- **狭い画面ではマップを畳むようになった。** 720px より狭いとき、属性パネル
  (属性と部品の一覧) は上の帯のボタンで開閉する引き出しになり、道具の列は
  下端の横並びに移って、図が幅いっぱいに出る。

- **指で図を動かせるようになった。** 1 本指は今までどおり (選ぶ・囲む・動かす)、
  2 本指で移動、開いたり閉じたりで拡大・縮小、長押しで右メニュー。

### Changed

- **部品の一覧を属性パネルに据えた。** 図に重なる窓ではなく左に出しっぱなしに
  なり、窓の絵を押したときだけ今までの浮かぶ窓に移る。よく使う部品の絵と
  配線の色見本は升目に並べ、段ごとに位置がずれないようにした。

## [0.3.0] - 2026-09-07

### Fixed

- **マウスの追従が答えを待っていた。** 試し当ての答えを「カーソルの真下では
  ない」と捨てていたので、影は往復の数だけしか動かなかった (実機で「部品を
  移動中の反応が悪い」)。訊いた場所を覚えて、進んだ分は webview が図の上で
  ずらす — 往復を待たずに付いてくる。

- **右クリックの一覧が効かなかった。** 一覧は図に重ねて出しているのに殻扱いに
  なっておらず、項目へカーソルを下ろす途中で対象が外れ、押した瞬間に選択も
  外れていた。

- **ホバーの印が板の 2 つで出ていなかった。** 実物の姿には塗り替える線が無く、
  縁取りを変える手が効いていなかった。姿のまわりに影を出す。

- **置けない向きにすると影が消えていた。** 置ける穴を足場に姿を切り出して、
  指した穴へずらして赤で出す。

- **板の外の機器を動かせなかった。** 指せる穴が無いので影が出ず、掴んでも
  何も起きないように見えていた。掴んだ所からの差で動かす。

- **配線の端を引き直している間、影が出ていなかった。** 動かさないほうの端から
  カーソルまで線を引き、引き直している線は薄くする。

- **`.vsix` の README の図とリンクが黙って 404 になることがあった。** 基準 URL を
  作る所が落ちても止まらず、空のまま詰めていた。

### Added

- **配線の色を固定のパレットから選べるようになった** (breadboard / perfboard)。
  選んだ色が次に引く 1 本に乗り、配線を選んでいればその 1 本にも効く。
  ドロップダウンと違って**開かずに色が見える**。

- **領域選択と Shift クリックで配線も選べるようになった。** 消せるのは部品と
  配線の 2 つなのに、囲みで拾えるのは部品だけだった。

### Changed

- **試し当ては 1 つずつ送る。** カーソルが動くたびに拡張へ訊いていたので、
  circuit の 1/10 升では秒 60 往復になっていた。答えが返るまで次を送らず、
  最新の 1 つだけ覚える — 往復の数が「マウスの速さ」ではなく「答えの速さ」で
  決まる。フェンスは同じ本文を 2 度パースしない。

## [0.2.0] - 2026-09-07

### Added

- **配線の端だけを掴んで引き直せるようになった。** 線の上を掴むと今までどおり
  配線ぜんぶが動くが、**端の丸を掴むとその端だけ**が動く (実機で「配線の先端を
  選択して、その先端だけ移動できるようにする」)。引き直しは書いた行の
  つなぎ先の綴りを 1 つ書き換えるだけなので、色も注記もそのまま残る。
  **3 つのフェンスとも**同じように効く。

- **右クリックの一覧に「テキストコピー」が付いた** (`C`)。カーソルの下の
  `text` の注釈の言葉をクリップボードへ写す。図に書いた言葉を打ち直さずに
  使えるようにするためのもので、**3 つのフェンスとも**同じように効く。
  写せる字を持たない相手 (部品・配線・印) では、そう言って何もしない。

- **フェンスの一覧に「最初へ」「最後へ」が付いた。** 並びも印もメディア
  プレーヤーと同じ (`|◀` `◀` `▶` `▶|`)。前後の `‹` `›` は三角にして、
  ボタンも押しやすい大きさに広げた。

### Changed

- **ドラッグで動かすときに影がずれなくなった。** 部品は書かれた 1 つ目の穴
  (アンカー) を基準に動くので、胴の途中を掴むとその差だけ跳んでいた。
  **掴んだ升を一緒に送って差を引く** ようにしたので、影も落とし先も掴んだ場所の
  ままになる (3 つのフェンス共通)。

- **升目の刻みが既定で 1/10 升になった** (circuit)。`Ctrl` を押している間だけ
  細かかったのを入れ替え、**`Shift` を押している間だけ升ちょうど**に吸い付く
  ようにした。矢印も同じで、素の矢印が 1/10 升、`Shift` + 矢印が 1 穴。
  `Ctrl` + クリックと `Ctrl` + 矢印は無くなった (`Ctrl+D` と `Ctrl+Z` は今まで
  どおり)。配線を引いている間の `Shift` は、升ちょうどと「先に横へ折る」を
  兼ねる。

- **「エディターで開く」の名前を短くした。** 拡張の表示名を `tommie-fence`、
  editor の表示名を `Fence Editor` にして、メニューには
  `Fence Editor - tommie-fence` と並ぶようにした
  (`Fence Editor (図を掴んで動かす) - tommie Fence` は長すぎた)。
  コマンドの分類も `tommie-fence` に揃えた。

- **フェンスの一覧が「行番号: 題」になった** (`185: 図17 コネクタとレギュレータ`)。
  行番号は 3 桁に揃える (`001` `012`) — 桁数が違うと題の頭が縦にずれる。

### Fixed

- **コアを直したのに `.vsix` が作り直されないことがあった。** 束ねる相手
  (breadboard / circuit / perfboard) のソースを入力に数えていなかったので、
  描画を直しても**前の図のまま**の拡張が入ったまま残っていた。数えるのは
  `fence-kit` だけではなく、`WSDEPS` に挙がる依存すべてにした。

## [0.1.0] - 2026-09-05

### Fixed

- **circuit の図が描けなかった** (`Cannot find module './xhr-sync-worker.js'`)。
  TeX エンジン (node-tikzjax) を束ねてしまっていた。WASM もフォントも
  `__dirname` からの相対で読むので、束ねると `dist/` の隣を探しに行く。
  束ねずに同梱する形へ戻した。
- **`.vsix` に `src/` とテストまで入っていた。** 3 つのコアにあった `.vscodeignore` を
  畳んだときに写し忘れていた (5,697 ファイル・47 MB)。書き足して、入るのは
  `dist/` `media/` `syntaxes/` と実行時の依存だけにした。`LICENSE` も添えた。
- **webview が読める場所を `dist/` に絞った** (`localResourceRoots`)。書かないと
  既定でワークスペース全体まで読める。読むのは束ねた `map.js` の 1 本だけ。

### Added

- **3 つのフェンスを 1 つの拡張にした** (`circuit` / `breadboard` /
  `perfboard`)。「エディターで開く」に 3 つ並んでいたのが 1 つになり、
  選び間違いという状態が無くなる。中身は入口だけで、図を描くのは今までどおり
  3 つのコア (52 の docs/19)。

- **掴んで動かす editor が言語をまたぐ。** 1 つの `.md` に circuit と perfboard が
  並んでいても、いまのフェンスの言語で引く。一覧には言語が添う。
  **パレットと候補の一覧も入れ替わる** — 升目と一緒に送り直し、webview が
  受けて差し替える。

- **命令は 1 つ** (`tommie-fence.openMap`)。**畳む前の id もそのまま効く**
  (`circuit-fence.openMap` など) ので、書いてあるキー割り当ては直さなくてよい。

### 入れ方

**畳む前の 3 つを先に消す。** 残っていると文法もプレビューも二重に登録され、
図が 2 つ出る。`make install` は消してから入れるので、そちらを使えば順番を
間違えようがない。手で入れるときは:

```bash
code --uninstall-extension tommie.circuit-fence
code --uninstall-extension tommie.breadboard-fence
code --uninstall-extension tommie.perfboard-fence
code --install-extension tommie-fence-0.1.0.vsix
```
