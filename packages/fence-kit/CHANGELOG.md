# Changelog

形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/)、
バージョン番号は [Semantic Versioning](https://semver.org/lang/ja/) に従う。

## [Unreleased]

### Added

- 直付けの SOT のピンの名前 `directSotPins`。表のパッケージが書いた姿と同じ型番だけ引く。ユニバーサル基板と銅張り基板が使う

## [0.77.0] - 2026-12-31

### Added

- 図の層 (`layers.ts`)。コアが付ける層の印と、字を一番手前へ移す `liftText`・層を隠す `hideLayers`。`sheets:` の枚をまたぐ線は配線の層に入る
- 図の画像 (PNG) と字をクリップボードへ書く `fence-kit/clipboard` (`copyImage` `copyText` `svgAddress`)。fence-mcp の画面と playground が使う
- `pins:` に書いた IC のピンの名前の決まり (`repeatedPinName` `writtenPinsProblem`) と、入れ子の項目の終わりの行 (`blockEndOf`)

## [0.76.0] - 2026-12-28

### Added

- 意図したつながり (`nets:`) と図のネットリストを突き合わせる `netProblems`
- 2 端子の部品の端を名前で引く `twoLeadEnd` `twoLeadEndNames` (`1` `2`、極性のある部品は `A` `K` `+` `-`)
- 周波数の範囲を両端に割る `splitRange` (`1M..300M`。`-` も読む)
- ほかのフェンスの書き方を書いたときの直し方を返す関数 (`boardSpellingFor` `schematicSpellingFor` `schematicAddressOnBoard` `bentWireOnBoard`)
- マップの部品の検索欄から、KiCad の記号も探せる口。`panelHtml` の `findsSymbols` を真にしたホストへ `findSymbols` `takeSymbol` を送り、
  `symbols` `symbolTaken` の答えを一覧の下に出す。渡さないホスト (VS Code の拡張) の動きは変わらない

### Fixed

- `renderSheets` が、枚に渡らない行 (外の `title:` `links:` `expect:`、枚の `title:` `name:`) で YAML のコメントになった字を言う
- `swallowedNotes` が、行をまたぐフロー形式の中の値も見る。開いたばかりの括弧の後ろのコメント (`[ #5`) には言わない

## [0.75.0] - 2026-12-27

### Added

- `swallowedNotes` — 値の途中で YAML のコメントになった字 (`LED #1` の `#1`) を、行つきのお知らせにする。9 つのフェンスが使う

## [0.74.0] - 2026-12-27

### Added

- 同梱の部品カードを 9 枚足した: マイコンボードの `arduino-nano` `esp32-devkitc` `esp32-s3-devkitc-1`、IC の `74LS02` `74LS04` `74LS08`
  `74LS32` `74LS74`、温度センサの `DS18B20`
- 部品カード (`package: board`) の `usb-end: far`。USB の口が 1 番ピンと反対の端にあるボードを、資料のピン番号のまま描く
- USB の口とケーブルの種類に `mini-b`

### Changed

- 列の間が 6 ピッチ以下のボードでは、USB の口を端のピンの手前で止める (口がピンの名前を覆わない)。長いチップの型番はチップの幅に収める

## [0.73.0] - 2026-12-26

### Added

- `fence_compare` の突き合わせで、圧電スピーカー (`speaker-piezo`) とクリスタルイヤホン (`earphone-crystal`) を向きの無い部品として見る
- `embedKicadSymbol` (KiCad の記号を、回路図に埋める形の字にする。中の字は逐語のまま)
- `splitValue` (値を頭の量と残りに分ける。`100k 1%` → `100k` と `1%`、`0.1 uF 50V` → `0.1uF` と `50V`)。図の突き合わせもこれで値を比べる
- `fence-kit/cli` に、CLI の出口の守りを足した: `writeOutput` (書く先がシンボリックリンクなら書かない)、
  `printable` と `guardTerminal` (端末に出す字から、端末を操る制御文字を除く)
- `dropComment` (行末の注釈を落とす。正規表現を使わずに、前から 1 度だけ読む)

### Changed

- **`sheets:` は 1 つの図に 12 枚まで** (`SHEETS_MAX`)。越えた分は描かずに、読めなかった所として言う。今までは何枚でも描き、
  128 枚を 2 KB で書いた図 1 つで、描いた SVG が数百 MB になった

### Security

- **`map.web.js` (VS Code の外で動くマップの殻) が、親の頁から来た知らせだけを通す。** 今までは相手を確かめずに、
  届いた図・一覧・帯を中へ流し込んでいた。この窓を掴んだよその頁 (頁を開いた側や、枠に入れた側の頁) が、
  図を差し替えたり、中を別の頁へ移したりできた。返事の送り先も、出所が分かるときはその出所に限る
- `escapeMarkup` が、字でない番号 (U+FFFE・U+FFFF) と対にならないサロゲートも捨てる。題などに 1 字入るだけで、
  SVG が XML として読めず、PNG に焼けなかった
- 長い 1 行で、長さの 2 乗の時間がかかる読み方を直した: フェンスの開き記号 (行の中に U+2028 があるとき) と、
  行末の注釈を落とす所 (`#` の続かない長い空白の並び)。10 万字の 1 行で 15〜23 秒かかり、その間プレビューも検査も止まった

## [0.72.0] - 2026-12-25

### Added

- `compareNetlists` に部品の種類と値 (`parts`) を渡せる。渡すと、値の違い (`values`)・抜けた部品 (`missing`)・名前の付け違い (`renamed`) も
  返し、電源・向きの無い部品・端の入れ替わる部品を同じ物として読む。渡さないときの動きは変わらない

## [0.71.0] - 2026-12-25

### Added

- `kicadUnitId` `kicadUnitLetters` — KiCad の記号のユニットの字 (`A` … `Z`、27 個目からは `AA` `AB`) を読み書きする

## [0.70.1] - 2026-12-25

### Fixed

- **`74HC174` の 14 番と 15 番のピンの名前が逆だった。** 正しくは 14 番が `6D`、15 番が `6Q`。**この部品を挿した図は、線の行き先を確かめる**

## [0.70.0] - 2026-12-25

### Added

- KiCad の記号の図形に、破線の印 (`dashed`) を付ける。枠の付いた字 (`text_box`) を四角と字に分けて読む

## [0.69.0] - 2026-12-25

### Added

- `kicadPinNumbers` — KiCad 10 の束ねたピン番号 (`[1,3-5]`) を 1 つずつに開く

### Changed

- **`kicadPinIds` の答えを、番号でなくピン (`KicadPin`) で引く表にした。** 同じ番号のピンが離れて 2 本ある記号で、名前が混ざらない
- `kicadPinIds` は、束ねた番号を開いてから名前と比べ、離れて並ぶ同じ名前には先頭の番号を付ける

## [0.68.0] - 2026-12-24

### Added

- `compareNetlists` が、切り替えスイッチ (`1` `C` `2`) を、相手の図の 2 端子のスイッチ (`1` `2`) に読み替える。片側の接点がどこにも
  つながっていないときだけ。余った接点は結果の `spare` に入る

## [0.67.0] - 2026-12-23

### Added

- 部品カードの表 (`CardTable`) に、手元の KiCad の記号 `kicad` を足した。引く口は `cardKicad` `cardKicadRefs`
- `kicadPinIds` — KiCad のピンの名前を、図に書ける呼び名にする
- `extractKicadSymbol` `scanKicadLibrary` `kicadParentOf` — 全部の記号を 1 つに持つ `.kicad_sym` から、記号と親を切り出す
- `readKicadSymbol` に、ピン・ユニット・図形の点・名前の長さ・座標の上限を置いた (公式ライブラリの記号は全部通る)

## [0.66.0] - 2026-12-23

### Added

- KiCad の記号のピンに、名前の字の大きさ `nameSize` (mm) を足した。記号の中の字には寄せ (`align` `valign`) を足した

### Fixed

- KiCad の記号の中の字の角度を度で返す (ファイルは 0.1 度の単位。`900` が 900 度になっていた)

## [0.65.0] - 2026-12-23

### Added

- **KiCad の記号 (`.kicad_sym`) を読む純関数** (`parseSexpr`・`readKicadSymbol`・`inKicadUnit`・`kicadNameParts`・`kicadPlainName`)。
  S 式を木にし、ピン・図形・属性・ユニットを取り出す。`extends` の親を辿り、壊れた S 式は行番号つきで断る。
  大きさ (2 MB) と括弧の深さ (64 段) に上限がある。ファイルは読まない (字は呼ぶ側が渡す)

## [0.64.1] - 2026-12-18

### Fixed

- **IC の部品カード (`*.part.yaml`) の `source:` を、ピンの表の行 (`PinoutRow`) まで運ぶ。** 今までは落としていて、
  表を引く側 (fence-mcp の `fence_parts`) で `source` が空になっていた
- **ネットリストの突き合わせ (`compareNetlists`) で、ピンの対応 (`V1.1=PS.+`) に使った部品の対応 (`V1=PS`) を「使われなかった」と言わない。**
  ピンの対応の右を、その図での名前で書かなかったとき (`V1.1=V1.+`) のエラーには、書き方を添える

## [0.64.0] - 2026-12-18

### Added

- 見えない字の見張り: フェンスの本文から見えない字 (改行しない空白・ソフトハイフンなど) を行ごとに拾う `invisibleNotes` と、
  その字を名前で言う `invisibleCharName` (名前の無い字は `見えない字 U+202E` のように符号位置で言う)。
  半角と全角の空白・タブ・改行・絵文字のつなぎは拾わない

## [0.63.0] - 2026-12-17

### Added

- ネットリストの突き合わせ: 同じ回路を描いた 2 枚の図のネットリストを比べる `compareNetlists` と、結果を文にする `comparisonLines`。両方にあるピンだけで比べ、合ったネットの数・合わないピンの組・片方にしか無い部品・比べから外した物を返す。2 ピンの部品の向き違い (逆挿し) と、ピンの呼び名の違い (`+ -` と `1 2`、`A K` と `1 2`、トランジスタの名前と頭文字) は読み替える。どちらの図でもどこにもつながっていないピンは食い違いに数えない。「同じ回路」と言うのは、比べから外した物が無いときだけ

## [0.62.0] - 2026-12-16

### Added

- LED の点灯・点滅・消灯の凡例: 図で使った状態を選ぶ `ledLegendStates`、大きさの `ledLegendSize`、絵の `drawLedLegend`

## [0.61.0] - 2026-12-16

### Added

- 部品の行の `led=0,4 blink=2,3` と `led=none` を読む `readLedStates` と、点滅 (点線の筋)・消灯 (暗い塗り) の絵

### Changed

- **`readLitLeds` を `readLedStates` に替えた。** `placeOnboard` と `boardChip` は `lit` でなく `leds` (`{ lit, blink }`) を受ける

## [0.60.0] - 2026-12-15

### Added

- ボードに載った LED の並びに、形の中へ番号を刷る (既定は 0 から。Tang Nano 20K は USB-C の側から、9K は S1 の側から `0`〜`5`)。
  部品カードの `onboard:` の `first:` で最初の番号を変え、`first: none` で出さない。
  `step:` を負にすると、並びを逆の端から数える
- 部品の行の `led=0,2,3` を読む `readLitLeds` と、点いた LED の後光の絵。`placeOnboard` と `boardChip` が点いている番号 (`lit`) を受ける

### Fixed

- Tang Nano 9K の S1・S2 につながる FPGA のピンが逆だったのを直す (S1 は IO4、S2 は IO3)。
  回路図の線の名前が古いままで、そこから読んでいた

## [0.59.1] - 2026-12-15

### Fixed

- 英語の図 (`lang: en`) で、`links:` の札の行き先を読点 (、) でなくコンマでつなぐ

## [0.59.0] - 2026-12-15

### Added

- ボードのカードの `onboard:` の部品に `note:` (そのピンを使ったときのお知らせに添える 1 文) を書けるようにした。`onboardPinNotes` で引ける
- Tang Nano 20K の UPDATE に、つながる FPGA のピン IO75 (ヘッダの 3 番) を書いた。UPDATE は BL616 の起動の切り替え (BOOT) の線にあり、同じ線が 3 番に出る (回路図 v3921)

## [0.58.4] - 2026-12-15

### Fixed

- Tang Nano 9K の LED × 6 を写真に合わせて描く (1 番から 6.4 ピッチ・0.6 ピッチおき・真ん中より少し 1〜24 番の列の側)

## [0.58.3] - 2026-12-15

### Fixed

- Tang Nano 20K の UPDATE を実物どおり真ん中より 21〜40 番の列の側に描く (これまでは逆の側だった)。
  WS2812 はその外に、LED × 6 は実物の間 (0.6 ピッチ) と高さで、1〜20 番の列の側へ寄せて描く

## [0.58.2] - 2026-12-15

### Fixed

- Tang Nano 20K のスイッチ S1・S2 を実物どおり USB-C の上下 (1 番ピンと基板の端の間) に描く。
  列の間が狭いので、1 番・40 番のピンの名前に少し重なる

## [0.58.1] - 2026-12-15

### Fixed

- Tang Nano 9K のスイッチ S1・S2 を実物どおり USB-C の上下 (1 番ピンと基板の端の間) に描く。
  これまでは 1 番から 1.6 ピッチ内側の、USB-C の右に並べていて、写真と違って見えた。S1 が 25〜48 番の列の側なのは前と同じ

## [0.58.0] - 2026-12-14

### Added

- `withoutExpected` を出した。`expect:` で承知したお知らせを除いた並びを返す。9 つのフェンスが帯を組むときに使う

## [0.57.0] - 2026-12-14

### Added

- `EXPECTED_MARK` と `isExpectedText` を出した。`markExpected` が付ける頭の字と、文面がそれで始まるかの判定。
  文面でしか報告を受け取らない拡張の Problems が、承知したお知らせを見分けるのに使う

## [0.56.1] - 2026-12-14

### Fixed

- `boardChip` / `drawOnboard` に `lang` を足した。裏の物の名前に添える語を図の言語で書く (`TF (裏)` / `TF (back)`)。
  英語の図にも日本語の「裏」が出ていた

## [0.56.0] - 2026-12-14

### Added

- ボードの部品カードに `onboard:` (ボードに載ったスイッチ・LED・裏の TF の口) を足した。図の目印で、線の相手ではない。
  位置は `pads:` と同じ測り方、種類は `button` `led` `rgb-led` `slot`、`side: back` は裏の物。
  Tang Nano 20K (S1・S2・LED × 6・WS2812・UPDATE・TF) と 9K (S1・S2・LED × 6・TF) に書いた
- `boardChip` の `onboard` (描くオンボードの部品の名前)。書かなければ表の物を全部描き、裏の物は破線なので描かない
- `readOnboardChoice` (部品の行の `onboard=S1,TF` を読む)・`onboardPins` (オンボードの部品と取り合うヘッダのピン)・
  `placeOnboard`・`drawOnboard`

### Changed

- マイコンボードの絵 (`boardChip` `boardUsbPort` `boardHdmiPort`) を `chips.ts` から `boardChip.ts` へ割った。入口は今までどおり

## [0.55.0] - 2026-12-14

### Added

- ボードの部品カードに `reach-far:` (USB と反対の端の縁の出、ピッチ) を足した。書くと `reach:` は 1 番ピン (USB) の側の端だけになり、
  書かなければ今までどおり両端とも `reach:`。`BoardPart` に `reachFar` を足し、`boardBox` は 4 つめの引数に 1 番ピンの点の添字 (`pinOne`) を取って、
  どちらの端に短い方を付けるかを決める。外形は `boardBox.ts` に割った (`chips.ts` の行数の見張りのため)

### Fixed

- Tang Nano 9K・20K の外形の縁の出を、両端で実物に合わせた。9K は USB-C の側 1.0 ピッチ (2.54 mm)・HDMI の側 3.56 ピッチ (9.04 mm)。
  定規を当てた写真で約 2.5 mm と約 8.9 mm (±0.3 mm ほど) と読み、足して 70.0 − 58.42 = 11.58 mm になる値にした。
  20K は USB-C の側 1.04 ピッチ (2.64 mm)・HDMI の側 1.24 ピッチ (3.14 mm) (ksr/P32W の KiCad のフットプリントの外形)。
  今までは両端とも同じ (9K は 2.28、20K は 1.14) で、USB-C の側が長すぎ、HDMI の側が短すぎた

## [0.54.0] - 2026-12-13

### Added

- 秋月のパルストランス内蔵モジュラージャックDIP化キット (109374) の部品カード 2 枚: `AE-PULSE-DIP-CN1` (`109374-CN1`、
  `GREEN-C` `GREEN-A` `TD-` `TD+` `RD-` `RD+`) と `AE-PULSE-DIP-CN2` (`109374-CN2`、`YELLOW-C` `YELLOW-A` `GND` `GND2` `TD-TCT` `RD-TCT`)。
  基板の両側に 1 列 6 本が出るキットで、外形は CN1 が持つ
- モジュールの外形 (`ModuleOutline`) に、両側にヘッダの出るキットのための欄を足した: `hand` (張り出す向きをピンの順の右・左で決める)、
  `shift` (基板を列の真ん中から 1 番の側へずらす)、`jack.shift`・`jack.mouth: pin1` (胴をずらし、口を 1 番の端に描く)。
  `moduleSide` は外形を 3 つめの引数に取り、`hand` があればそれに従う。どれも書かなければ今までどおり

## [0.53.0] - 2026-12-11

### Added

- HDMI ケーブルの読み方 (`readHdmiCable`・`HDMI_CABLE_TYPE`) と、ボードの HDMI の口の位置 (`boardHdmiPort`)。
  差し込みの種類に `hdmi` を足した型 `PlugKind` と刷る字 `PLUG_STAMP`。`drawUsbCable` は HDMI の差し込みも描く
  (`usb-cable` の `plug:` で選べる種類は変えていない)

### Changed

- ボードの HDMI のコネクタの絵を `chips.ts` から `boardHdmi.ts` へ移した (描く物は同じ)

## [0.52.0] - 2026-12-11

### Added

- FPGA ボード `tang-nano-20k` (Sipeed Tang Nano 20K、Gowin GW2AR-18) の部品カードを足した。2×20 ピン、列の間 8 ピッチ。
  スピーカーの 2 つの穴 (`SPEAKER_P` `SPEAKER_N`) をボードの面のパッドとして持つ
- 部品カードの board に `pads:` (`names:` `along:` `across:` `run:`) を足した。ヘッダの外のパッドを書ける。
  `run: along` は列に沿って並ぶパッドで、名前はボードの真ん中の側へ縦に書く

## [0.51.0] - 2026-12-06

### Changed

- 2N7000 の確かめの注 (`VERIFY_NOTES` と部品カード): 「表は 2007 年版に従う」の「表」が何を指すか読み取りにくかったので、「このフェンスのピンの名前は 2007 年版 (S G D) に従う」と書き直した。ピンの並びは変わらない

## [0.50.0] - 2026-11-15

### Added

- `outsideNotes` — 計器の画面とグラフの外 (上か下) に置く字 (`- text below: 字` `- text above: 字`) を読み、帯の大きさを測り、描く。色と `bold`、`\n` で改行、120 字・8 行まで

### Changed

- 図の SVG を組む時間を縮めた。`escapeMarkup` は直す字 (5 つの実体参照の字と捨てる制御文字) の無い値をそのまま返し、属性の並びは配列を作らずに字を足す。図を描く時間の 25〜35 % がここだった。出力は変わらない
- 同梱の部品カードを焼くとき、描くときに使わない欄 (出典・注・標準の品・見る向き・SPICE) を束に入る表から外した (`bundled.docs.gen.ts` に分ける)。文書の表と試験は `pinoutDocTable` `discreteDocTable` `moduleDocTable` で読む。3 ピンの行の `source`、モジュールの行の `product` `view` `source` は省ける欄になった

## [0.49.0] - 2026-11-15

### Changed

- マイコンボードの USB の口を基板の上に描き (実物も上面実装)、口の内側に種類 (`micro-B`) を刷る。Debug Probe の USB の口の内側にも `micro-B` を刷る
- Debug Probe の姿のピンの名前を、渡された色 (付属のケーブルの色) で白い縁つきの太字で刷る (`LookOptions.pins` の `color`)

## [0.48.0] - 2026-11-15

### Changed

- Debug Probe の姿のピンの名前は、どの大きさでもほかの機器のピンの名前と同じ大きさにし、並びの間を 1/4 em 空ける (口の真ん中から左右へ広げる)。名札は USB の差し込みの字と同じ大きさで、長い名前は 2 行に分ける (`Raspberry Pi` / `Debug Probe`)。`small` の基板を 13 × 19 mm にした (2 行の名札と口の字が重ならない背)
- 部品の表 (ピンの名前 111 行・3 ピン 33 行・モジュール 7 行・Tang Nano 9K) を同梱の部品カード (`parts/chips/` `parts/discretes/` `parts/modules/` `parts/boards/`) へ移した。引ける名前・並び・出典は変わらない。表の並びはカードのファイルの名前の順になった。Pico の 4 種と Debug Probe は TS のまま
- ピンの名前の表の行に置き方 (`package`) を持たせた。英語の働きは各カードの `role-en:` にあり、`pinoutRolesEn.ts` を消した
- 文書の表の注 (`note`) は、早見表で手で直していた字に揃えた (39 行)。Debug Probe の注に実体配線図と回路図の違いを足した
- `npm run cards` は `parts/` の下まで降りて焼き、焼いた物は 1 枚 1 行にした

### Fixed

- 部品カードの `ic:` が全部のピンを置いていなくても読んでいたので、回路図の `ic` の箱が TeX で止まった (`bpin 8` が無い)。全部のピンを 1 度ずつ置いていなければ、置いていないピンを名指しして断る

## [0.47.0] - 2026-11-15

### Added

- 姿と USB ケーブルの大きさ (`PartSize`: `large` `medium` `small`、既定は `medium`)。`lookSize` `lookPinX` `lookUsbPort` `drawDeviceLook` `usbCableMinLength` `usbCableBox` `drawUsbCable` が受け取り、`readUsbCable` が `size:` を読む
  - `large`: 実寸。`medium`: 口とコネクタは実寸のまま全体を小さく (Debug Probe はケース 21 × 27 mm、ケーブルは胴の長さ 0.45 倍)。`small`: コネクタも小さく (口 0.7 倍、ケーブルは金物と胴の幅 0.6 倍・胴の長さ 0.3 倍)
- Pico シリーズの GPIO の機能の表 (UART・I2C・SPI・ADC。Pico 2 のピン配置図と同じ並び) と、`use=GP27:ADC1` を読む `readPinUses`・名前の欄の字を決める `pinLabel`
- USB の口の種類の字 (`micro-B`) をボードの外 (口のすぐ外側) に刷る。ボードの内側では、長くなったピンの名前の縦書きに重なった

## [0.46.0] - 2026-11-15

### Changed

- マイコンボードの SWD のパッドの名前 (`SWCLK` `SWGND` `SWDIO`) を、ボードの**内側** (1 番の側) に置く。ピンの名前の縦書きに触れるときは上下にずらし、字はピンの名前より少し小さく (0.85 倍)。`boardPadNames` に縦書きの字 (`boardLegends`) を渡す
- Debug Probe の姿のピンの名前を、呼ぶ側が渡す大きさ (`pinFont`) で刷る (ほかの機器のピンの名前と同じ大きさ)

## [0.45.0] - 2026-11-15

### Added

- 部品カード (`*.part.yaml`) の本体 (`parts/cards/`)。YAML を読んだ後の値を検める `readCard` (欄・姿・本数・ピンの名前の決まり。`source:` の無いカードは読まない)、表を組む `buildCardTable` (同梱の型番と重なれば同梱が勝ち、知らせる)、描いている間だけカードの表を有効にする `withCards` `withCardsUsed`、殻の全部の操作を包む `editorWithCards`
- 同梱の部品カード (`parts/*.part.yaml` を焼いた `BUNDLED_CARDS`) を、ピンの名前・3 ピン・モジュール・ボードの表の後ろにつなぐ。ボードの種類の名前 (`boardPartNames`) には描いている間の手元のカードのボードも並ぶ
- 表の行に `roleEn` (働きの英語) と `ic` (回路図の `ic` の箱の割り振り) を持てるようにした
- `parseCliArgs` に値を取るオプション (`--cards <dir>`) を足した。書いたときだけ結果に `values` が付く
- `rememberRecentPerCards`: 読み取りの控えを部品カードの表ごとに分ける

### Changed

- `74LS00` を TS の表から同梱の部品カード (`parts/74LS00.part.yaml`) へ移した。引ける名前と並びは変わらない

## [0.44.0] - 2026-11-15

### Changed

- Debug Probe の姿を**実寸**にした (ケース 31 × 37 mm、基板 22 × 32 mm、口は寸法図の位置、口の中のピンは 1 mm 間隔)。ピンの名前は姿が口の上に縦に刷る (`drawDeviceLook` に `pxPerMm` と `pins` を渡す)。大きさは `lookSize`
- USB ケーブルの差し込みとケーブルを**実寸**にした (金物は USB-IF の規格書、胴はメーカー図の値。ケーブルの太さ 3.8 mm)。`drawUsbCable` `usbCableBox` に `pxPerMm` を渡し、`usbCableMinLength` は両端の種類で決まる
- マイコンボードの USB の口 (Pico の micro-B) を実寸にした (幅 7.5 mm、基板の縁から 1.3 mm)

### Added

- 表に製品の正式名称 (`name`) を持てるようにし、Debug Probe に `Raspberry Pi Debug Probe` を入れた (`deviceProductName`)

## [0.43.0] - 2026-11-15

### Added

- Raspberry Pi Debug Probe をモジュールの表に足した (`RPI-DEBUG-PROBE`、別名 `RASPBERRY-PI-DEBUG-PROBE`)。ピンは `TX` `UGND` `RX` `SC` `DGND` `SD` で、表に刷る字 (`silk`: 2 つの GND は GND)・色を書かない線の色 (`wireColors`: 付属のケーブルの橙・黒・黄)・姿 (`look`) を持てるようにした (`deviceSilk` `deviceWireColor` `deviceLookOf`)
- 機器の姿 (`deviceLooks.ts`): Debug Probe を箱ではなく実物に寄せた姿 (ケース・緑の基板・3 ピンの口 `U` `D`・LED・micro-B の口) で描く `drawDeviceLook`、ピンの位置 `lookPinX`、USB の口 `lookUsbPort`。ロゴは描かない
- USB ケーブル (`usbCable.ts`): 口から外へまっすぐ伸ばし、両端の差し込みに種類 (`micro-B` `USB-C` `USB-A`) を刷る `drawUsbCable`、マップを読む `readUsbCable` (bread と perf で同じ決まり)
- マイコンボードの表に USB の口の種類 (`usb`: Pico は `micro-b`、Tang Nano 9K は `usb-c`) を足し、`boardChip` が口の脇に種類を刷るようにした。口の位置と向きは `boardUsbPort`

### Fixed

- `boardPadNames` に、パッドから名前の書き出しまでの間 (`gap`) を渡せるようにした。パッドへ線が入る図で、名前を線より外に置くため

## [0.42.1] - 2026-11-15

### Fixed

- Pico / Pico 2 の SWD のパッドを、基板の縁の手前 (20 番の列から 0.5 ピッチ) へ寄せた。0.3 ピッチでは、20 番・21 番のピンの名前の縦書きに、パッドの輪と入る線が重なっていた

## [0.42.0] - 2026-11-15

### Added

- **Pico シリーズの SWD のパッド** (`BoardPart.debug`)。3 つ (`SWCLK` `SWGND` `SWDIO`) を 1〜20 番の列の側から並べ、位置は 20 番のピンからの量で持つ。Pico / Pico 2 は USB と反対の端、Pico W / Pico 2 W は中ほど (アンテナが端にあるため)。並びと位置は Pico 2 / Pico W / Pico 2 W のデータシートのピンアウト図と寸法図。Tang Nano 9K には無い。`boardPads` が点から位置を出し、`boardChip` が輪と名前を描く (名前は 1 番の反対の側。`padNames: false` で呼ぶ側に任せられる)

## [0.41.0] - 2026-11-14

### Added

- **ピンの名前の表に `74LS00`** (`SN74LS00` `SN74LS00N`)。並びは `74HC00` と同じ (TI SN74LS00 のデータシート) だが、電源は 5 V だけ・入力は TTL レベル・静止電流は mA の別の品なので、`74HC00` の別名にせず独立した行にした

## [0.40.0] - 2026-11-14

### Added

- **トリマコンデンサの胴 (`capacitor` の姿 `trimmer`)。** 上から見た丸い胴に、回す所 (ローター) と斜めの溝 1 本。色はコンデンサの系統 (橙) で、3 桁の記号は刷らない (`capacitorMark` も出さない)。ピンの間隔の決まり `TRIMMER_CAP_HOLES` (5 mm = 2 穴。村田 TZ03 の取り付け穴寸法図) を置く側が読む
- ピンの名前の表に `ADAFRUIT-2045` (Si5351A のクロック発生器のブレークアウト、`sip7`。別名 `SI5351A-BREAKOUT` `CJMCU-5351`) と `AE-SI5351A-B` (秋月の Si5351A モジュール、`dip8`。別名 `AE-SI5351A` `110679`)。並びは Adafruit の基板データと秋月の説明書で確かめた。ブレークアウトの出力の印字は `0` `1` `2` なので、番号と割れないよう `CLK0`〜`CLK2` で呼ぶ

## [0.39.0] - 2026-11-12

### Added

- **名札の置き場 (`placeLabels` `segmentCrossesBox`、型 `Box` `Pixel` `LabelRequest` `PlacedLabel`)。** graph の点の名札の置き方
  (点の周りの 8 方向を近い輪から試し、枠の内で線・ほかの名札・点に掛からない最初の所。空きが無ければ重ねて `clash` で言う) を
  引き上げた。spectrum のマーカーの名札が 2 つ目の使い手。避ける箱 (`obstacles`、既定は空) を渡せる

## [0.38.0] - 2026-11-10

### Added

- **部品の定格・想定値の記法 (`readRating` `withRatings` `ratingWords`)。** `i=` (LED の電流)・`vf=` (LED の順電圧)・`v=` (コンデンサの耐圧) の書ける部品・単位・部品表での見せ方を 1 か所に置いた (breadboard と perfboard が読む)

## [0.37.0] - 2026-11-08

### Added

- **`dipChip` の `numberOut`。** ピン番号を外側 (ピンの側) へ寄せる量 (番号の字の高さに対する比、既定 0)。
  breadboard は 1 を渡す。perfboard はピンの外側にパッドの丸があり、寄せると重なるので渡さない

## [0.36.0] - 2026-11-08

### Added

- **`partIcon` に値 (`value`) を渡せる。** 部品表に図と同じ絵を出すとき (breadboard の `parts-list: symbols`) に、
  抵抗の帯の色やコンデンサの刷り込みを値どおりに描く。パレットは今までどおり値なし。
  部品表の絵の欄の見出し `PARTS_SYMBOL_HEADING_BY_LANG` (`記号` / `Symbol`) を足した

## [0.35.1] - 2026-11-04

### Fixed

- **英語の部品表で、セラミックフィルタの周波数の後ろの注が日本語のまま出た。** CFULA455 の値の欄が
  `455 kHz (4 素子)` だった。その言語の働きから周波数を切り出す (`455 kHz (4 elements)`)

## [0.35.0] - 2026-11-04

### Added

- **`transformerExtent` を足した。** `transformerCore` が実際に描く胴の大きさを返す。トロイダルの輪はピンを囲む箱より
  大きいので、名札を置く基板のフェンスがこれを使う

## [0.34.0] - 2026-11-02

### Added

- `applyExpectations` `readExpectations` `markExpected` `markInfo` — 想定どおりのお知らせ (`expect:`) を読んでお知らせに当て、
  当たらない承知をお知らせにする。全フェンス共通 (複数の基板 (`sheets:`) では図全体の承知を全部の枚に当てる)
- `toroidWindingNote` — L の目安の 1 行と、それが指摘でない情報かどうか

## [0.33.0] - 2026-11-02

### Added

- ピンの名前の表に `NJM4556A` (日清紡のオペアンプ ×2、大出力電流) を足した。印字の `A OUTPUT` `A –INPUT` は `AOUT` `AIN-` に略した

## [0.32.0] - 2026-11-02

### Added

- **ピンの名前の表に PIC マイコン** (Microchip の公式データシートの PDIP の端子図で確かめた): `PIC12F683` (`PIC12F675` `PIC12F629`)・`PIC12F1822`・`PIC16F84A`・`PIC16F628A` (`PIC16F88` `PIC16F1827` など同じ並び)・`PIC16F886` (`PIC16F1938` `PIC16F18857` など同じ並び)・`PIC16F57`。名前は IO ポートの印字 (`RA0` `GP3`)、電源は `VDD` `VSS`
- **秋月の DIP 化キット 2 つ** (`sip4` + 型番、キットの基板とジャックを帯の脇に描く): `AE-DC-POWER-JACK-DIP` (2.1 mm DC ジャック。`GND` `NC` `NC` `VIN`。2・3 番のつながりは資料から読めないので `VERIFY_NOTES` に注意書き) と `AE-PHONE-JACK-DIP` (3.5 mm ステレオミニジャック。`R` `GND` `GND` `L`)
- **フルカラー LED** `OSTA5131A` (カソードコモン、`G` `B` `K` `R`) と `OSTAMA5B31A` (アノードコモン、`G` `B` `A` `R`)。OptoSupply の図の並び。乳白の胴の `sip4`
- **コネクタの表にターミナルブロック** `terminal2` `terminal3` `terminal4` (5.08 mm ピッチ、秋月の TB111 の寸法で青い胴・ねじの頭・線の差し口を描く)。種類ごとの姿 `connectorLooks` (ターミナルブロックはオス・メスが無い) と描き分け `connectorStyle`
- **IC ソケットの枠** (`dipChip` の `socket`、外形 `dipSocketBox`)。端のピンから四方へ半ピッチ出る (Neltron 2227MC・2227 の図)

### Changed

- `KY-040` の注の向きを直した: 部品面を上にしてピンを手前に向けると左から `GND` `VCC` `SW` `DT` `CLK` (前の注は左右が逆)。並び (1 番 = `CLK`) は変わらない。`HC-SR04`・`SG90`・`DHT11` は秋月の付属資料と製造元の資料で並びを確かめ直し、出典を行に書いた (並びは変わらない)

## [0.31.0] - 2026-11-01

### Added

- **ディスクリートの表に、無線の自作で定番の金属缶 (TO-39) の高周波トランジスタ `2N5109` と `2N3866` (`2N3866A`) を足した** (`parts/discretes.ts`)。並びはどちらも 1 E・2 B・3 C (出っ張りの隣が 1)。缶がどの足とつながるかは資料に書かれていないので、行の注で「テスタで確かめる」と言う

## [0.30.0] - 2026-10-22

### Added

- **実物で確かめる注意書き (`VERIFY_NOTES`) に `GY-9833` と `TP4056-MODULE` を足した**。製造元の図が無く、並びを個人のデータの一致で決めたモジュール。文面は「基板の印字で確かめる」で、表の行の注にも埋めた

## [0.29.1] - 2026-10-22

### Fixed

- **`CJMCU-9833` を `GY-9833` の別名から外した**。その名で売られる基板は REF VCC GND DAT CLK FNC OUT の別の並びが多く、別名にすると違う並びを刷っていた (別名は `GY9833` だけ)
- `ULN2003-BOARD` の電源のヘッダの並びを `VCC` `GND` (上が +) にした。Fritzing の部品 2 つで向きを確かめ、「未確認」の注を外した
- モジュールの表の出典を足した: Pololu 2130 の列の間 (公式の寸法図で 10.16 mm)、TP4056 の充電モジュール (独立した 3 つのデータ)、GY-9833 (5 つの KiCad データ)

## [0.29.0] - 2026-10-21

### Added

- **基板の外のモジュールの表** (`parts/modules.ts`)。`moduleTable` / `lookupModule` / `moduleModels` / `deviceRole`。標準の品を 1 つに決め、ヘッダ・端子の物理の並びを資料で確かめて載せた: 降圧の `MBC2596-01` (秋月 131750)、`28BYJ-48` (秋月 113256。ピンは線の色)、`ULN2003-BOARD` (28BYJ-48 と組の駆動基板)、`TP4056-MODULE` (03962A 系の保護つき充電)、`NRF24L01+` (2 × 4)、`EC11` (Alps EC11E15244G1)、`DRV8833-POLOLU` (Pololu 2130)
- **機器の型番からピンを決める `resolveDeviceModel`**。`pins:` が無ければ表の全部を表の並びで、あれば書いた名前だけを書いた順で返し、表に無い名前は断る。モジュールの表に無ければピンの名前の表を本数を問わず引く (`lookupPinoutNames`)
- ピンの名前の表に `GY-9833` (AD9833 の DDS モジュール、`sip7`) と `ADAFRUIT-1782` (MCP9808 のブレークアウト、`sip8`)
- `sipLegendDepth` — 寝た 1 列の帯のピンの名前が胴の縁から出る深さ (名札を置く側が名前を避けるのに使う)

### Changed

- **寝た 1 列の帯のピンの名前は、ピッチに収まらなければ字を小さくし、下限 (4.5) でも収まらなければ縦に刷る** (`sipLegends`)。5 文字の名前が並ぶと隣どうしが重なっていた

## [0.28.0] - 2026-10-21

### Added

- **教科書で使う部品を型番の表に足した** (`parts/pinouts.ts`・`parts/discretes.ts`)。3 本足の IC・センサ `TA7642` (`GND IN OUT`)・`A3144` (`VCC GND OUT`)・`A1324` (`VCC GND VOUT`)・`LM35` (`VS VOUT GND`)、人感センサのモジュール `HC-SR501` (`VCC OUT GND`)、村田のセラミックフィルタ `SFELF10M7`・`CFULA455` (`IN GND OUT`。CFULA の実物の足は三角の配置) を 1 列の姿 (`look`) つきで、8 ピンの I2C 温度センサ `LM75`・`MCP9808` (チップの並び) を足した。ディスクリートの表に `2SC3355` (TO-92、B E C)・`J310` (TO-92、D S G。onsemi の並び)・`BSS84` (SOT-23 の P チャネル、G S D)。並びはメーカーの資料で確かめた (TA7642 だけは互換品 UTC 7642 の資料)。働きの英語 (`ROLES_EN`) も足した

## [0.27.0] - 2026-10-20

### Added

- **トロイダルの L の目安** (`parts/toroids.ts`)。`TOROID_CORES` に AL (nH/回²。Amidon の資料の値) と許容差 (フェライトは ±25 %、鉄粉は資料に無いので null) を足し、値 `FT37-43 10t` / `FT37-43 10t:20t` を読む `parseToroidValue`、L = AL × 巻数² の `toroidInductanceNh`、読みやすい単位の `formatInductance`、お知らせの一文を作る `toroidWindingNotes` を足した。T50-2 の穴の径を 7.6 mm に直した

## [0.26.0] - 2026-10-20

### Added

- **トロイダルコアの表と姿** (`parts/toroids.ts`)。`TOROID_CORES` (`FT37-43` `FT37-61` `T37-2` `T50-2`。外径・穴の径・材質) と `lookupToroid`、上から見たドーナツと巻線を描く `toroidBody` (穴は抜く。フェライトは灰、鉄粉の 2 は赤)、型番と穴の間隔から外径を出す `toroidDiameter`。AL 値は持たない。`inductor` の姿 `toroid` と、`transformerCore` の第 4 引数 (`variant: 'toroid'` と型番 `model`・穴の間隔 `pitch`) で使う
- **中点タップ付きトランスのピンの名前** `TAPPED_TRANSFORMER_PINS` / `tappedTransformerPins` — `transformer-ct` は `A1 A2 B1 CT B2`、`transformer-ct2` は `A1 ACT A2 B1 BCT B2` (穴を書く順)。回路図と実体配線図の 2 つが同じ綴りで読む

## [0.25.0] - 2026-10-20

### Added

- **部品の基板の色** (`parts/plateColor.ts`)。`readPlateColor` が部品の行の末尾の色を読み (基板のある部品だけ。無い部品の `sipN` `dipN` USB には断る理由を返し、LED の色は値に残す)、`plateInk` が変換基板 (`ADAPTER_BOARD`・`CONNECTOR_PLATE`) の塗りを差し替え、`plateLook` が 1 列のモジュールの胴を作る。語彙はユニバーサル基板の `board: color:` と同じ (`PART_PLATE_COLORS`、`bare` を除く)。縁は塗りから暗くして作り (`darkenColor`)、明るい基板では白いシルクを濃い色に替える (`isLightColor`)
- `drawModuleOutline` の `plate` (キットの基板の色)。書かなければ今までどおり緑
- `CONNECTOR_PLATE` (USB の変換基板の塗り) を外に出した

## [0.24.0] - 2026-10-19

### Added

- **1 列のヘッダに載ったモジュールの外形** (`parts/moduleOutline.ts`)。ピンの名前の表の行に `module` (基板とジャックの寸法、mm) を持たせ、`moduleBox`・`moduleSide`・`drawModuleOutline` で帯の脇に描く。`105404` (秋月の LAN コネクターDIP化キット) に基板 25.36 × 15 mm とジャックの目安を入れた

## [0.23.0] - 2026-10-19

### Added

- ピンの名前の表に、秋月の LAN コネクターDIP化キット (`AE-RJ-45-LAN-DIP-A`、キットの型番と販売コード `105404` でも引ける) の 1 行: `sip8` で `P1`〜`P8` (RJ45 の 1〜8 番)。ヘッダを銀の帯で描く。パルストランスは無い。ヘッダとジャックの対応は資料に無いので、ヘッダの n 番がジャックの n 番という前提 (52 の 05-etc 第 5 章、10BASE-T の題)
- 英語の働き `RJ45 modular jack DIP breakout kit`

## [0.22.0] - 2026-10-18

### Added

- **部品表を英語でも出せる。** `lookupRole(model, lang)` と `valueWithRole(value, lang)` が IC の働きを英語で返す (`CD4081 (2-input AND ×4)`)。表は `parts/pinoutRolesEn.ts`。型番を足したら英語の働きも足す (`pinouts.test.ts` ではなく `partsListing.lang.test.ts` が落とす)

## [0.21.1] - 2026-10-17

### Fixed

- **`boardChip`: ピンの番号を 1 番の点 (`pinOne`) から数える。** 回して置いたマイコンボード (breadboard-fence の `r180`) で、名前は半周巡るのに番号が点の添字のままで、「GP15 40」(正しくは 20) と刷られていた

## [0.21.0] - 2026-10-14

### Changed

- **`sipHeader`: ピンを挿した穴の真上 (胴の中心線) に ○ で描く。** 上から見た図なので。縁から出していた小片はやめた。○ の半径は `pinRadius` で渡せる (既定 2.6)
- **`sipHeader` は胴に字を刷らない** (真ん中のピンの ○ と食い合う)。部品の名前は使う側が胴の外に置く。`SipOptions` から `caption` を、`SipLook` から `text` と `mark` を外した (ピンの名前の表の `look` も色だけになった)

## [0.20.1] - 2026-10-14

### Fixed

- `sipHeader`: 横に寝た帯のピンの小片を、名前の側によらず**胴の下の縁から**出す。名前を上に出す帯 (`nameSide: -1`) では小片も上の縁から出ていて、脚が上を向いた逆さの部品に見えた。縦の帯はこれまでどおり名前の側

## [0.20.0] - 2026-10-11

### Added

- 名前つきの DIP 型に `seg7x4` (OptoSupply OSL40562-LR、0.56 インチ 4 桁、カソード共通): `e` (1) `d` (2) `dp` (3) `c` (4) `g` (5) `DIG4` (6) `b` (7) `DIG3` (8) `DIG2` (9) `f` (10) `a` (11) `DIG1` (12)、列の間 6 ピッチ。秋月の資料 (OSL40562-LR.pdf の 2 ページめ) で確かめた。1 桁の 5161AS とはピンの数が違うので姿ではなく種類を分けた
- `NamedChip` に `digits` (7 セグの桁の数) と `bodyAlong` (列に沿う胴の長さ)。`namedChipBox` は名前つきの DIP 型の胴の外形 (描画と当たり判定で同じもの)。`dipChip` は `box` (胴の外形) と `staggerLabels` (隣り合う長い縁の字を 1 段ずらす) を受け取る

## [0.19.0] - 2026-10-07

### Changed

- マップの状態欄: 番地が数の座標 (回路図の `x,y`) のときは数だけを出す (`statusCellText`)。ブレッドボードとユニバーサル基板は穴の番地のまま
- `coordsOf` が数の座標の番地 (`3,2`) にも端数を足す

## [0.18.0] - 2026-10-07

### Added

- `withSheets`: エディタを包み、`sheets:` の図をマップで枚ごとの仮のフェンスとして掴めるようにする。一覧に枚ごとの項目 (行は枚の頭)、選んだ枚の YAML を中のエディタへ渡し (頭に空行を足して行番号を元のフェンスと揃える)、書き換えの桁を字下げのぶん戻す。元の本文に無い行 (足した既定・作った題) の書き換えは断る (`SHEET_LINE_REFUSAL`)
- `FenceBlock.entry`: 一覧で選ばれている項目の行。殻 (`createSession`) は覚える行・図の鍵・一覧の選択にこれを使う (枚を選び直すと描き直す)。宿主への `onBind` は今までどおり開き記号の行

### Changed

- `splitSheets`: 名前の無い枚を `1枚目` から `1枚め` に、枚の題の末尾に必ず `(N枚め)` を付ける (枚が書いた `title:` にも)

## [0.17.0] - 2026-10-07

### Added

- ピンの名前の表に 1 列のモジュール・センサ 4 行: `KY-040` (ロータリーエンコーダのモジュール、`sip5`)・`HC-SR04` (超音波距離センサ、`sip4`)・`SG90` (RC サーボ、`sip3`)・`DHT11` (温湿度センサ、`sip4`)。色つきの胴で描く (52 の docs/121)
- `photocoupler6` (4N35、DIP6): `A` `K` `NC` `E` `C` `B`。PC817 (4 ピン) とはピンの数が違うので姿ではなく種類を分けた (DIP スイッチと同じ)。Vishay Document 81181 Rev. 1.2 で確かめた
- ディスクリートの表に `2N7002` (SOT-23、`G` `S` `D`。Nexperia Rev. 7 と Diodes DS11303 で確かめた)、負電圧レギュレータ `7905` (TO-220、`GND` `IN` `OUT`。TI uA79M00 SLVS060K の TOP VIEW から換算) と `79L05` (TO-92、`GND` `IN` `OUT`。TI LM79L05 SNOSBR8K の Bottom View から換算。**78L05 とは並びが違う**)
- 赤外 LED: LED の値 `ir` (水色がかった透明の胴)
- **データシートが食い違う 2 型番 (`2N7000` `2SD882`) の表の行に、「実物で確かめる」注意書きを同じ文面で置いた** (`VERIFY_NOTES`)。2N7000 は onsemi の 2007 年版の図が S G D、2022 年版の表が D G S で、表は 2007 年版に従う。2SD882 は ST の資料だけ図が B C E で、他は E C B、表は E C B。文書が文面を載せているかは試験が見張る
- `sheetLinks.ts`: `sheets:` の `links:` の線と行き先の札を積んだ図の左右の通り道に描く。`renderSheets` は枚の結果の `anchors` (節点の名前 → 座標) と `look` から描き、外へは返さない。`stackSheets` は `{ links, look }` を受け取れる。`linkColorOf` (+ は赤・GND は黒) と `SHEETS_ADVISED` (3) を出す (52 の docs/118)

### Changed

- `renderSheets`: 枚の間を 32 に、名前の無い枚を `1枚目` に、部品の名前の重なりをエラーに。版の印は最後の枚にだけ (`renderOne` に `stamp` を渡す)。4 枚以上はお知らせ

## [0.16.0] - 2026-10-06

### Added

- `sheets.ts` — `sheets:` の切り分け (`splitSheets`)・枚ごとの SVG を縦に積む (`stackSheets`)・`links:` でネットリストを併せる (`mergeNetlists`)・全体 (`renderSheets`)。perf・bread・copper が使う (52 の docs/118)
- 3 ピンのディスクリート (トランジスタ・FET・三端子レギュレータ) のピンの名前の表 `discretes.ts` (`lookupDiscrete` `discreteTable` `discreteModels`)。
  2SC1815・2SA1015・2SC2120・2SA950・2SC2655・2SA1020 (E C B)、2N3904・2N3906・PN2222A・2SC1008 (E B C)、P2N2222A (C B E)、
  2SD882・2SB772 (TO-126、E C B)、2SK30A (S G D)・2SK170・2SK117・2SJ74 (D G S)、2N7000 (S G D)・BS170 (D G S)、
  IRF520/540・IRLZ44N・IRF9540・2SK2231 (G D S)、7805 (IN GND OUT)・78L05 (OUT GND IN)・LM317 (ADJ OUT IN)。
  並びは「印字面を手前、ピンを下にして左から右」で、データシートの図で確かめた (出典は各行の `source`)。`scripts/discrete-rows.mjs` が文書の表を書き出す
- DIP のピンの名前の表に TL082 (TL072 と同じ並び)・NE5532・LM324・LM741・LM386・ATtiny85・ATmega328P を足した (TI・Atmel・Microchip のデータシートで確かめた)

### Changed

- マップの状態欄は、端数を受けるフェンス (circuit) では**数の座標 (x=列, y=行) を主**にして番地を括弧に回す (`7.3,2.7 (b2d7)`)。穴を指すブレッドボードと基板は番地のまま
- ピンで書いた端の線 (`cf-approx`) を破線から**少し薄い実線**にした (破線だと配線が切れて見える)

## [0.15.0] - 2026-10-05

### Changed

- `FenceEditor` の `step` / `stepsTo` に本文 (`source`) を渡す。番地の英字と数字のどちらが行かが基板のシルクで変わる
  (perfboard の `board: silk:`) ので、隣の穴の綴りを数えるのに本文の基板が要る。実装は引数を無視してよい

## [0.14.0] - 2026-10-05

### Added

- DIP スイッチ `dip-switch4` / `dip-switch8` (足は `A1`〜 / `B1`〜。k 番のスイッチは `Ak` と `Bk` の間の開いた接点)
- FPGA ボード `tang-nano-9k` (Sipeed Tang Nano 9K、48 本)。`BoardPart` に `rowSpan` `reach` `hdmi` `mark` を足し、`boardBox` はボードの定義を受けて縁の出を変えられる

## [0.13.0] - 2026-10-05

### Added

- 足の名前の表に ULN2003A (`ULN2003` `ULN2003APG` `ULN2003AN`) を足した (TI SLRS027T の端子図で確かめた)。
  1〜7 番は入力 `1B`〜`7B`、8 番は `GND` (印字は `E`)、9 番は `COM`、10〜16 番は出力 `7C`〜`1C`。働きは「7 回路のダーリントン (シンクドライバ)」

## [0.12.0] - 2026-10-04

### Added

- 部品表の欄の中身 `partKind` `valueWithRole` `partsMark` `bandColors` `capacitorMark` `PARTS_HEADINGS`
  (breadboard と perfboard の部品表で共有)

## [0.11.0] - 2026-10-04

### Added

- フェライトビーズ `ferrite-bead` の胴 (帯の無い濃い灰色の円筒)

## [0.10.0] - 2026-10-04

### Changed

- USB-C の変換基板を濃い青にし、足の名前をいつも図の上でパッドの下に刷る。刷り字は VBUS を `V` と縮める (配線で指す名前は `VBUS` のまま)

## [0.9.0] - 2026-10-04

### Added

- 足の名前の表の行に**面実装の胴の寸法** (`chip`。mm) — 3SK291 の SMQ (2.9 mm 角、胴の幅 1.5 mm、足の間隔 1.9 mm、足 0.4 mm で 4 番だけ 0.6 mm、印字 `U.F`)。`drawDipAdapter` に `chip` を渡すと変換基板に実寸の胴を載せて描く。1 列の変換基板は `drawSipAdapter`。1 列ヘッダの足の名前だけを描く `sipLegends`

## [0.8.0] - 2026-10-04

### Changed

- USB Type-C の変換基板を実物どおり 4 ピン (`GND D+ D- VBUS`、14.5 × 9.2mm) で描く。`lookupConnector` は変換基板の足、回路図の記号用に `lookupConnectorSymbol` (CC1・CC2 まで) を分けた

## [0.7.0] - 2026-10-04

### Added

- 足の名前と働きの表に SFU455B (村田の 455 kHz セラミックフィルタ。1 列 3 本 = IN・GND・OUT。`SFU455A` `SFU455` でも)。行に `look` (樹脂の色と胴の字) を持たせ、`sipHeader` が橙の胴で描く (`SipLook`)

## [0.6.0] - 2026-10-04

### Added

- `lookupGateUnits(型番)` — ゲートの IC の回路ごとの足の番号 (74HC00 → 1・2 → 3、4・5 → 6 …)。足の名前の表の印字 (`1A` `1B` `1Y`、CD4000 系は `A` `B` `J` … の字の並び) から導く。回路図のゲートの足の番号 (circuit-fence) が使う
- **足の名前の表にロジック IC 38 型番** — 74HC14・00・10・11・27・20・30・132・125・126・393・164・4066・138・139・157・153・151・175・174・112・390・4040・4060・193・165・85・123・4051・4052・4053・244・541・240・573・574・161・194。TI のデータシートの端子図 (N) から写した。74HC86・02・74 もデータシートと突き合わせて「未確認」を外した (表の出典は `pinouts.ts` の頭書き)
- 表の行に `note` (文書の表に添える一言) と、文書の表の行を書き出す `scripts/pinout-rows.mjs`。全行に掛かる見張りの試験 (足の数・電源と GND・型番の重複)
- 足の名前と働きの表に 3SK291 (デュアルゲート MOSFET (N)、面実装 SMQ の 1〜4 番 = G1・G2・D・S。変換基板が SMQ の番号をそのまま使う前提)
- 足の名前と働きの表に 74HC86 (XOR ×4)・74HC02 (NOR ×4)・74HC74 (D フリップフロップ ×2)。データシートとの突き合わせは未済

## [0.5.1] - 2026-09-30

### Fixed

- **足の間隔の表 (`leadSpan`) が `constructor` などの継承された名前を引いていた** — 自分の持つ種類だけ引き、それ以外は既定の間隔にする

## [0.5.0] - 2026-09-30

### Added

- **足の名前と働きの表に 6 行**: 74HC163 (`4 ビット同期カウンタ (同期クリア)`)、74HC154 (`4 → 16 デコーダ`)、
  62256 (`SRAM 32K×8`)、6116 (`SRAM 2K×8`)、74HC245、74HC273。`dip16` / `dip20` / `dip24` / `dip28` で
  型番を書くと、胴に名前が出て部品表に働きが出る。

## [0.4.0] - 2026-09-29

### Added

- **`svgText` の `inkOpacity`** — 字そのものの不透明度。縁 (`haloOpacity`) とは別に、字の `<text>` に
  `opacity` を付ける (`<g>` で包まないので、名札を上の層へ移す処理はそのまま効く)。
  実体配線図の既定は `BOARD_INK_OPACITY` (0.7)。DIP・SIP の足の名前と名札に掛ける。

## [0.3.0] - 2026-09-29

### Added

- **`pinNameRow` / `pinNameInner` / `pinNameWidth` / `PIN_NAME_GAP`** — 板の外の機器の足の名前を横 1 列に
  並べるときの字の大きさ。隣の名前と `PIN_NAME_GAP` 空く大きさまで縮め、下限を割るなら 2 段に
  互い違いにする (breadboard と perfboard が同じ形で `GNDVCCOUT` を踏んだ)。

## [0.2.0] - 2026-09-29

### Changed

- **`dipChip` の足の名前の字は胴の片側ごとに 1 つの大きさ** (足ごとに縮めていたので、LM358 の
  `V-` と `IN1+` の字が揃わなかった)。隣どうしの名前の幅の和で決め、長い名前は短い隣が空けた所へ
  はみ出してよい (NE555 の `RESET` は縮まない)。端の名前は内へ寄せる。下限は 4.5。それでも縮むときは
  `GROUND` を `GND` と刷り、下限でも入らない `/` で働きを並べた名前は前の働きだけ (`LE/STROBE` → `LE`。
  上に線の印の `/Q1` はそのまま)。絵の字だけで、表の名前は変えない。
- **`dipChip` の `namesInside`** — 名前を胴の中、番号のすぐ内側に刷る (perfboard が使う)。立てた胴に
  名前を書いたときは、キャプションを胴の下に出す (真ん中に寝かせると両側の名前に重なった)。
- **SIP の足の名前の縁取りを半分透かす** (`BOARD_HALO_OPACITY`)。
- **`parsePicofarads` と `parseMicrohenries` は素の数 (`47` `470`) を読まない** (null)。接頭辞か
  単位 (`47p` `47pF` `100u` `10mH`) が要る。今までは pF・µH で読んでいた。
- **`resistorBands(0)` は黒 1 本** (0Ω のジャンパ)。今までは null。
- **部品の胴は、書いてあって読めない抵抗値を既定の帯で埋めない** (帯を描かない)。読めない値は
  フェンスの側で断る。値を書かなかった抵抗だけ既定の帯。

### Added

- **足の名前の表に 3 行を足した**: 74HC595・CD4511B・CD74HC283 (TI の SCLS041J・SCHS072B・SCHS176E で
  確かめた)。74HC595 の上に線の `OE` `SRCLR` は線を落とし、9 番の `QH′` は `QH'`。CD4511B の印字は
  入力 `A`〜`D` と出力 `a`〜`g` が大文字小文字だけ違う (回路図は足の名前を大文字小文字を問わず引く) ので、
  両方を `INA`〜`IND` と `Oa`〜`Og` にした — 片方だけ変えると、もう片方の印字で書いた配線が黙って
  別の足に付くため。表の名前が大文字小文字だけで重ならないことを試験で見張る。
- **足の名前の表に 8 行を足した**: CD4013B・CD4070B・CD40106B・74HC04・74HC08・74HC32・L293D・MCP3008
  (TI の SCHS023E・SCHS055E・SCHS097F・SCLS078H・SCLS081J・SCLS200F・SLRS008D、Microchip の DS21295D で確かめた)。
  CD4013B の Q の上に線は `/Q1` `/Q2`、L293D の `1,2EN` は `12EN`、MCP3008 は印字どおり `CS/SHDN`。
- **`dipChip` の `numbers`** — 渡すと番号を胴の縁、`names` を胴の外の足の向こう側 (胴の縁と
  隣の穴の列のあいだ、縁取りつき) に刷る 2 段になる。名前は 1 ピッチに収まるまで字を縮める。
  立てた胴 (足の列が縦。perfboard の `r90` / `r270`) だけは、外へ出すと隣の穴の列に字が乗るので
  胴の中 (番号の内側、キャプションの手前) に書く。渡さなければ今までと同じ絵。`drawNamedChip` はリレーとフォトカプラに番号を渡す (7 セグは今のまま)
  (52 の docs/95)。計画は名前を番号の 1 段内側に置く案だったが、ブレッドボードの胴 (e・f 行の間)
  には入らなかったので、判断の記録の代案 (胴の外) にした。
- **DIP の足の名前の表** (`parts/pinouts.ts` — `lookupPinout(model, pins)` `pinoutModels` `pinoutTable`)。
  型番 (大文字小文字を問わず完全一致。別名を行に並べる) と足の本数から、TI のデータシートの印字の
  足の名前を引く。本数がパッケージと合わない型番と表に無い型番は null。NE555・TLC555・LM358・
  TL071・TL072・CD4017B・CD4040B・CD4069UB・CD4071B・CD4081B・CD4011B・CD4001B の 12 行。
  3 つのフェンスが同じ表を読む (52 の docs/95)。
- **`svgText` の `haloOpacity`** — 縁取りの不透明度 (既定 1)。1 未満なら縁を字と別の `<text>`
  (aria-hidden) に分けて要素の `opacity` で透かし、字は不透明のまま上に重ねる。
  実体配線図の既定値は `BOARD_HALO_OPACITY` (0.5)。
- **`parsePrefixedHertz` `isBareNumber` `HERTZ_HINT`** — フェンスの周波数の欄の読み。素の数
  (`10000000`) は null (vna と copper が使う。`parseHertz` は素の数も受けたまま)。
- **`partValueProblem(type, value)`** — breadboard と perfboard が部品の値を断る理由
  (読めない抵抗値・色の無い許容差と温度係数・コンデンサとインダクタの素の数)。直し方の例を添える。
- **周波数の読み書き** (`parseHertz` `formatHertz` `formatHertzShort` `hertzUnit`)。
  vna と copper が同じ物を持っていたので引き上げた。接頭辞は `k` `M` `G`、単位は `Hz`
  だけ。素の数も受ける (単位の無い数を断る欄は呼ぶ側が先に断る)。
- **等幅の帯** (`mono.ts` — `monoText` `monoLinesSize` `monoTableSize` `renderMonoTable` など)。
  perfboard・copper・vna が同じ組み方を写して持っていた。行送りと余白は `MonoSpacing` で渡す。
- **`data:` の読み口** (`fence-kit/cli` の `readNeighbor`)。vna が持っていた物。
  シンボリックリンクを辿らず、通常のファイルだけを、上限まで読む。開いた後に、開いた物と
  名前の指す物が同じファイル (`dev` と `ino`) かを見直す (`O_NOFOLLOW` の無い OS での差し替えに備える)。
- **計器の画面の単位** (`units.ts` — `parseVolts` `parseSeconds` `parseDegrees` `parsePercent`
  `parsePerDiv` と `format*`)。**単位の無い数は読まない**。`-10dBm` は 50 Ω の正弦の peak に直す。
- **波形発生器の波** (`wave.ts` — `parseWave` `sampleWave` `periodOf`)。`sine 1kHz 1V offset 1V`。
  周波数はほかの欄と同じ綴り (`1k` でも `1kHz` でも。素の数 `1000` は断る)。
  振幅は peak (`2Vpp` は半分、`Vrms` は sine だけ)。scope と spectrum が同じ綴りで使う
  spectrum の線スペクトル `linesOf` (sine 1 本、square と pulse は 4A/πn·|sin(πnd)|、triangle は
  奇数次 8A/π²n²、sawtooth は 2A/πn、dc と offset は 0 Hz の線)。`sampleWave` を FFT した値と一致する。
- **FFT と窓** (`dsp.ts` — `fft` `fftArrays` `kaiser` `nextPowerOfTwo`)。vna の TDR が持っていた
  逆 FFT と Kaiser 窓を、向き (`forward` / `inverse`) を引数にして引き上げた (spectrum が 2 つ目の使い手)。
  計器の窓 `windowOf` (`rect` `hann` `flattop`。周期形)。

## [0.1.0] - 2026-09-23

### Added

- **図を掴んで動かすエディタ (マップ) を、VS Code の外で動かせるようになった。**
  配る出口は 2 つ。版ごとの tgz は
  [Releases](https://github.com/tommie-jp/tommie-fence/releases) に
  `SHA256SUMS` つきで置く (npm には出していない)。
  - `fence-kit/shell` — 殻の宿主側 (`createSession` `panelHtml` `makeNonce`
    `changesForFence` `fenceToAppend` と型)。ESM (`dist/shell.mjs`)・CJS
    (`dist/shell.cjs`)・型定義 (`dist/types/shell.d.ts`)。**型定義は 1 ファイルに
    束ねてある** ので、tgz 1 つで型まで成り立つ。
  - `fence-kit/map.web.js` — iframe の中で動く 1 本。VS Code が webview に
    与える送り口 (`acquireVsCodeApi`) と色の変数 (`--vscode-*`) の肩代わり込み。
    これまで playground が持っていたものを引き上げた。
- **iframe の `<html>` に `data-theme="light"` を立てると、端末が暗色でも
  明るいままになる。** ダークモードを持たない宿主のため。既定は今までどおり
  端末の明暗に従う。

### 組み合わせ

殻の型 (`FenceEditor` など) は 3 つのコアの型定義にも写されている。
この版は circuit-fence 0.9.0 / breadboard-fence 0.10.0 / perfboard-fence 0.7.0 と
型が合う。
