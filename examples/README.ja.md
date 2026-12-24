# 例

[English](README.md) | [日本語](README.ja.md)

**実体は各パッケージの中にある。** ここはリポジトリ直下からの入口。

| フェンス | 描く物 | 例の索引 |
| --- | --- | --- |
| circuit | 回路図 | [packages/circuit-fence/examples/](../packages/circuit-fence/examples/README.md) |
| breadboard | ブレッドボードの実体配線図 | [packages/breadboard-fence/examples/](../packages/breadboard-fence/examples/README.md) |
| perfboard | ユニバーサル基板の配線図 | [packages/perfboard-fence/examples/](../packages/perfboard-fence/examples/README.md) |
| copper | 銅張り基板の治具 | [packages/copper-fence/examples/](../packages/copper-fence/examples/README.md) |
| vna | NanoVNA の画面 | [packages/vna-fence/examples/](../packages/vna-fence/examples/README.md) |
| scope | オシロスコープの画面 | [packages/scope-fence/examples/](../packages/scope-fence/examples/README.md) |
| spectrum | スペクトラムアナライザの画面 | [packages/spectrum-fence/examples/](../packages/spectrum-fence/examples/README.md) |
| graph | x-y のグラフ | [packages/graph-fence/examples/](../packages/graph-fence/examples/README.md) |
| logic | ロジックアナライザの画面 | [packages/logic-fence/examples/](../packages/logic-fence/examples/README.md) |

**描ける部品を全部見るなら [部品ギャラリー](parts-gallery.ja.md)** — ブレッドボード・ユニバーサル基板・回路図の 3 つで、
部品の種類・姿と型番の表にある型番を 1 つ残らず並べたページ 13 本への入口。

どの例も、フェンスの直後に**そのフェンスを描いた図**が貼ってある。
GitHub のようにフェンスが描画されない場所で、書き方と出力を対で読むためのもの。
VS Code のプレビュー (`Ctrl+Shift+V`) ではフェンス自体が図になる。

## circuit — 回路図

部品を番地で置き、配線を `--` で引くと、ネットリストまで出る。
座標計算も分岐の黒丸の手打ちも要らない。

### RC ローパス

[![RC ローパス](../packages/circuit-fence/examples/out/01-rc-lowpass.png)](../packages/circuit-fence/examples/01-rc-lowpass.md)

いちばん小さい例。番地・部品・配線・ネットリストが一通り出てくる
([01-rc-lowpass.md](../packages/circuit-fence/examples/01-rc-lowpass.md))。

### 非反転増幅回路

[![非反転増幅回路](../packages/circuit-fence/examples/out/04-non-inverting-amp.png)](../packages/circuit-fence/examples/04-non-inverting-amp.md)

オペアンプの向き (`+up`) と、ピンの名前への配線の引き方
([04-non-inverting-amp.md](../packages/circuit-fence/examples/04-non-inverting-amp.md))。

### ロジックゲート

[![ロジックゲート](../packages/circuit-fence/examples/out/11-logic-1.png)](../packages/circuit-fence/examples/11-logic.md)

ゲート記号、DIP の IC、切り替えスイッチ
([11-logic.md](../packages/circuit-fence/examples/11-logic.md))。

### 電流の矢と電圧の符号

[![電流の矢と電圧の符号](../packages/circuit-fence/examples/out/15-arrows-1.png)](../packages/circuit-fence/examples/15-arrows.md)

`i=` と `v=` で、解析の向きを図に書き込む
([15-arrows.md](../packages/circuit-fence/examples/15-arrows.md))。

### そのほか

- [02-parts.md](../packages/circuit-fence/examples/02-parts.md) — 2 端子部品 44 種と 1 端子の記号 4 種
- [08-themes.md](../packages/circuit-fence/examples/08-themes.md) — `auto` / `light` / `dark` / `mono`
- [12-notes.md](../packages/circuit-fence/examples/12-notes.md) — 印・枠・指し棒・字の注釈
- [14-half-step.md](../packages/circuit-fence/examples/14-half-step.md) — 交点の間の番地 (`1.5,1` `1,1.5`)
- [24-japanese.md](../packages/circuit-fence/examples/24-japanese.md) — 日本語の値・ラベル・機器の名前
- [25-kicad.md](../packages/circuit-fence/examples/25-kicad.md) — KiCad の記号で描く (`kicad`)
- [26-spice.md](../packages/circuit-fence/examples/26-spice.md) — SPICE のネットリストに書き出すための値 (`spice:`)
- [errors/](../packages/circuit-fence/examples/errors/) — 読めなかったときに何が出るか

## breadboard — ブレッドボード実体配線図

穴の番地に部品を挿すと、**ボード内部の導通から**ネットリストが出る。
**番号は読む順**で、最小の回路から実験回路まで難しくなる。

### LED と抵抗

[![LED と抵抗](../packages/breadboard-fence/examples/out/01-led.png)](../packages/breadboard-fence/examples/01-led.md)

いちばん小さい例。抵抗 1 本と LED 1 個
([01-led.md](../packages/breadboard-fence/examples/01-led.md))。

### Raspberry Pi Pico

[![Raspberry Pi Pico](../packages/breadboard-fence/examples/out/07-pico-1.png)](../packages/breadboard-fence/examples/07-pico.md)

マイコンボードを基板にまたがせて、LED とボタンをつなぐ
([07-pico.md](../packages/breadboard-fence/examples/07-pico.md))。

### 1 石中波ラジオ

[![1 石中波ラジオ](../packages/breadboard-fence/examples/out/09-am-radio.png)](../packages/breadboard-fence/examples/09-am-radio.md)

基板の外の機器 (バーアンテナ・ポリバリコン・イヤホン・電池) を `device` で置き、
図の下に部品リストを出した例
([09-am-radio.md](../packages/breadboard-fence/examples/09-am-radio.md))。

### B-H カーブ測定回路

[![B-H カーブ測定回路](../packages/breadboard-fence/examples/out/10-bh-ad2.png)](../packages/breadboard-fence/examples/10-bh-ad2.md)

オペアンプ・測定器・トロイダルコアを含む実験回路
([10-bh-ad2.md](../packages/breadboard-fence/examples/10-bh-ad2.md))。

### そのほか

- [03-board-variants.md](../packages/breadboard-fence/examples/03-board-variants.md) — 基板の印字を手元の実物に寄せる
- [05-capacitors.md](../packages/breadboard-fence/examples/05-capacitors.md) — 部品の姿を選ぶ (`capacitor/ceramic` など)
- [11-sensors.md](../packages/breadboard-fence/examples/11-sensors.md) — CdS・サーミスタ・ダイオードの仲間
- [13-points.md](../packages/breadboard-fence/examples/13-points.md) — 番地に名前を付ける (`points:`)
- [16-sheets.md](../packages/breadboard-fence/examples/16-sheets.md) — 複数のブレッドボード (`sheets:` と `links:`)
- [17-soft-fpga-td4.md](../packages/breadboard-fence/examples/17-soft-fpga-td4.md) — Soft-FPGA TD4 (Pico 2 + DIP スイッチ + LED)
- [22-tang-nano-led.md](../packages/breadboard-fence/examples/22-tang-nano-led.md) — Tang Nano 20K・9K のボードに載った LED を点ける
- [23-555-one-shot.md](../packages/breadboard-fence/examples/23-555-one-shot.md) — 555 のワンショットタイマー (IC のまわりの置き方の手本)
- [errors/](../packages/breadboard-fence/examples/errors/) — わざと読めなく書いたもの

## perfboard — ユニバーサル基板

穴の番地に部品を置き、配線を `--` で引く。**全穴が独立している**ので、
挿しただけでは何もつながらず、ネットリストは書いた配線からだけ出る。

### 配線とネットリスト

[![配線とネットリスト](../packages/perfboard-fence/examples/out/03-wires-1.png)](../packages/perfboard-fence/examples/03-wires.md)

いちばん小さい例。2 つの穴をまっすぐ結ぶだけで、経路探索は要らない
([03-wires.md](../packages/perfboard-fence/examples/03-wires.md))。

### IC と 3 ピンの部品

[![IC と 3 ピンの部品](../packages/perfboard-fence/examples/out/06-ic-1.png)](../packages/perfboard-fence/examples/06-ic.md)

DIP は 1 番ピンだけ書けばピンが並ぶ。トランジスタは穴を 3 つ書く
([06-ic.md](../packages/perfboard-fence/examples/06-ic.md))。

### 基板の外の機器

[![基板の外の機器](../packages/perfboard-fence/examples/out/07-device-2.png)](../packages/perfboard-fence/examples/07-device.md)

電池やスピーカーは `device` として基板の外の帯に置き、`SPK.1` の形で指す。
線は**そのピンから穴まで**引かれるので、どこへ半田付けするかが図に出る
([07-device.md](../packages/perfboard-fence/examples/07-device.md))。

### つなぎ忘れを見張る (ERC)

[![つなぎ忘れを見張る (ERC)](../packages/perfboard-fence/examples/out/05-check.png)](../packages/perfboard-fence/examples/05-check.md)

繋ぎ忘れは図の上で沈黙するので、浮いたピン・短絡した部品・部品につながらない
配線を行番号つきで名指す
([05-check.md](../packages/perfboard-fence/examples/05-check.md))。

### そのほか

- [01-board.md](../packages/perfboard-fence/examples/01-board.md) — 基板の穴数 (列 × 行) と名前 (`akizuki-c`)、26 行を超える基板の番地
- [02-parts.md](../packages/perfboard-fence/examples/02-parts.md) — 抵抗のカラーコード、LED の色、斜めに置く
- [04-points.md](../packages/perfboard-fence/examples/04-points.md) — 穴に名前を付ける (`points:`)
- [08-notes.md](../packages/perfboard-fence/examples/08-notes.md) — 注釈 (`notes:`) と、テーマ・幅 (`style:`)
- [10-smd.md](../packages/perfboard-fence/examples/10-smd.md) — 面実装の部品を直付けする、変換基板に載せる
- [12-sheets.md](../packages/perfboard-fence/examples/12-sheets.md) — 複数の基板 (`sheets:` と `links:`)
- [errors/](../packages/perfboard-fence/examples/errors/) — わざと読めなく書いたもの

## copper — 銅張り基板

位置は mm、線路は幅つき、字にはどの線路にも Z0。NanoVNA の GHz の治具
(マイクロストリップ・コプレーナ・Manhattan の島) のための図。

### 50Ω のスルー線路

[![50Ω のスルー線路](../packages/copper-fence/examples/out/00-through.png)](../packages/copper-fence/examples/00-through.md)

いちばん小さな治具。FR4 1.6mm に幅 3.06mm の線路と、端面 SMA を 2 つ
([00-through.md](../packages/copper-fence/examples/00-through.md))。

### ヘアピン BPF

[![ヘアピン BPF](../packages/copper-fence/examples/out/05-coupled.png)](../packages/copper-fence/examples/05-coupled.md)

結合線路の隙間は書かずに測って出す
([05-coupled.md](../packages/copper-fence/examples/05-coupled.md))。

### そのほか

- [03-parts.md](../packages/copper-fence/examples/03-parts.md) — 線路を切る直列のチップ、シャント、SOT-89 の MMIC
- [04-manhattan.md](../packages/copper-fence/examples/04-manhattan.md) — 表が地の基板に Manhattan の島
- [06-ground.md](../packages/copper-fence/examples/06-ground.md) — via・切り欠き・パッチアンテナ
- [08-check.md](../packages/copper-fence/examples/08-check.md) — ERC が言うこと
- [09-sheets.md](../packages/copper-fence/examples/09-sheets.md) — 複数の基板 (`sheets:`)。治具と校正用のスルーを 1 つの図に

## vna — NanoVNA の画面

Log Mag・Smith チャート・SWR・位相・群遅延・インピーダンス・TDR。理想の模型
(`dut:`) は測る前から破線で、Markdown の隣に保存した Touchstone (`data:`) は
実線で重なる。

### 直列治具 — 模型と実測

[![直列治具に 100 Ω](../packages/vna-fence/examples/out/00-series-1.png)](../packages/vna-fence/examples/00-series.md)

CH0 と CH1 の間に 100 Ω。どちらも −6.02 dB、実測が模型から離れる所が治具の限界
([00-series.md](../packages/vna-fence/examples/00-series.md))。

### そのほか

- [01-traces.md](../packages/vna-fence/examples/01-traces.md) — トレースの形式 (振幅・位相・群遅延・SWR・Smith・極)
- [02-parts.md](../packages/vna-fence/examples/02-parts.md) — 寄生分のある部品 (コンデンサの SRF・コイルの並列共振・水晶)
- [03-lines.md](../packages/vna-fence/examples/03-lines.md) — 伝送線路・スタブ・TDR
- [04-notes.md](../packages/vna-fence/examples/04-notes.md) — 注釈 (`notes:`) と見た目
- [05-scale.md](../packages/vna-fence/examples/05-scale.md) — 縦の尺度 (1 目盛あたりの量)

## scope — オシロスコープの画面

時間波形・トリガ・カーソル・Measurements。計器の設定の表と同じ語 (`square 100Hz 1V offset 1V`、
`1ms/div`) で波を書き、`| rc 1ms` のような操作を通すと、フェンスが波形を計算して破線で描く。

### RC の充電 — カーソルで 1 τ を読む

[![RC の充電](../packages/scope-fence/examples/out/00-rc-charging-3.png)](../packages/scope-fence/examples/00-rc-charging.md)

τ = 1 ms の RC に 100 Hz の方形波。X2 = 1 ms で CH2 は 1.26 V 上がる
([00-rc-charging.md](../packages/scope-fence/examples/00-rc-charging.md))。

### そのほか

- [01-phase.md](../packages/scope-fence/examples/01-phase.md) — RC 直列の位相 (`phase -58deg` と `| rc 1ms`)
- [02-clipper.md](../packages/scope-fence/examples/02-clipper.md) — クリッパとクランパ
- [03-rectifier.md](../packages/scope-fence/examples/03-rectifier.md) — 半波・全波整流と平滑
- [04-waves.md](../packages/scope-fence/examples/04-waves.md) — 波形発生器の波 6 種と、V/div を手で決める形
- [04-power.md](../packages/scope-fence/examples/04-power.md) — 交流の電力 (`math:` で電圧と電流を掛ける)
- [05-xy.md](../packages/scope-fence/examples/05-xy.md) — リサージュ (`view: xy`)
- [06-diode.md](../packages/scope-fence/examples/06-diode.md) — ダイオードの V–I を XY で
- [07-notes.md](../packages/scope-fence/examples/07-notes.md) — 注釈 (`notes:`) と、微分・積分
- [08-trigger-lc.md](../packages/scope-fence/examples/08-trigger-lc.md) — トリガの位置と、2 次の低域 (`lc`)
- [09-xmas-tree.md](../packages/scope-fence/examples/09-xmas-tree.md) — クリスマスツリーを XY の一筆書きで描く

## spectrum — スペクトラムの画面

FFT 型 (Analog Discovery の Spectrum) と掃引型 (tinySA) を `device:` で分ける。波は scope と
同じ綴り (`square 100MHz -10dBm`)、計器はメニューの語 (`rbw: 300kHz`、`atten: 20dB`、`window: hann`)。

### NanoVNA の出力の高調波

[![NanoVNA の出力の高調波](../packages/spectrum-fence/examples/out/00-harmonics.png)](../packages/spectrum-fence/examples/00-harmonics.md)

100 MHz の方形波 (−10 dBm) を tinySA Ultra で。M1〜M3 は −7.90 / −17.44 / −21.88 dBm
([00-harmonics.md](../packages/spectrum-fence/examples/00-harmonics.md))。

### そのほか

- [01-rbw-floor.md](../packages/spectrum-fence/examples/01-rbw-floor.md) — RBW とノイズフロア、アッテネータ
- [02-ad-harmonics.md](../packages/spectrum-fence/examples/02-ad-harmonics.md) — 方形波の高調波 (AD、dBV)
- [03-windows.md](../packages/spectrum-fence/examples/03-windows.md) — 窓関数 (rect / hann / flattop)
- [04-two-paths.md](../packages/spectrum-fence/examples/04-two-paths.md) — FFT 型と掃引型で同じ dBm になる
- [05-antenna.md](../packages/spectrum-fence/examples/05-antenna.md) — アンテナで受けた FM 放送帯 (`data:` で実測を重ねる)

## graph — 教科書のグラフ

計器の画面ではなく、値を集めて描く図。線は `x` の式か表の点 (破線)、測った CSV は ○ で打ち
線で結ばない。単位の違う線は横軸を共有して縦に積んだ枠に置く。

### 共振曲線

[![共振曲線](../packages/graph-fence/examples/out/00-resonance.png)](../packages/graph-fence/examples/00-resonance.md)

発生器の出力抵抗が 50 Ω とほぼ 0 Ω のときの直列共振の電流。mark は 15.9 kHz で 17.6 / 24.9 mA を読む
([00-resonance.md](../packages/graph-fence/examples/00-resonance.md))。

### そのほか

- [01-bode.md](../packages/graph-fence/examples/01-bode.md) — ボード線図。利得と位相の 2 枠 (`data:` で実測を重ねる)
- [02-diode.md](../packages/graph-fence/examples/02-diode.md) — ダイオードの I-V。電流を対数の軸で
- [03-reactance.md](../packages/graph-fence/examples/03-reactance.md) — X<sub>L</sub> と X<sub>C</sub> を両対数で
- [04-solar.md](../packages/graph-fence/examples/04-solar.md) — 太陽電池の I-V と P-V。peak が最大電力点
- [05-roadmap.md](../packages/graph-fence/examples/05-roadmap.md) — 点に名札を付ける。作る順と難しさ
- [06-loops.md](../packages/graph-fence/examples/06-loops.md) — 戻りのある曲線。ヒステリシスとリサージュ
- [07-family.md](../packages/graph-fence/examples/07-family.md) — 曲線群。トランジスタの出力特性 12 本と負荷線

## logic — ロジックアナライザの画面

レーンは 0 / 1 (オシロの ch は電圧)。信号はクロック・パターン・カウンタで書き、レーンを束ねたバスは
変わり目で値の箱が切り替わり、カーソルが全行の値を読む。トリガは書いた edge が本当にあるかを確かめ、
変わり目が 3 px より近いレーンは塗りで描いて言う。

### 74HC163 のアドレス

[![74HC163 のアドレス 0 1 2 3 4 5 3 4 5 3](../packages/logic-fence/examples/out/00-counter.png)](../packages/logic-fence/examples/00-counter.md)

アドレスは 1 s ごとに変わる (`0 1 2 3 4 5 3 4 5 3`)。カーソルは 4.5 s で `0x4`、5.5 s で `0x5` を読む
([00-counter.md](../packages/logic-fence/examples/00-counter.md))。

### そのほか

- [01-binary-counter.md](../packages/logic-fence/examples/01-binary-counter.md) — 4 ビットの 2 進カウンタ。バスを 10 進で
- [02-uart.md](../packages/logic-fence/examples/02-uart.md) — UART の 1 バイトの読み下し (`decode:`)
- [03-pretrigger.md](../packages/logic-fence/examples/03-pretrigger.md) — トリガの前を見る (`start:`・`pulse`・`edges`)
- [04-spi-byte.md](../packages/logic-fence/examples/04-spi-byte.md) — SPI の 1 バイト (モード 0)。立ち上がりの所をカーソルで読む

## なぜ実体をここに置かないか

例はドキュメントではなく、**ビルドとテストの一部**だから。
パッケージの外へ出すと 3 つとも壊れる。

- `examples/out/` はスナップショットテストの**期待値**
  (`src/core/examples.test.ts` がパッケージ相対で読む)
- `npm run examples --workspace=<パッケージ>` はパッケージの中で回る
- README の相対リンクは `vsce` が**パッケージを基準に**絶対 URL へ書き換える
  (Marketplace と拡張ページの図はこれで出ている)
