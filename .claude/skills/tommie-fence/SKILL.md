---
name: tommie-fence
description: Markdown の ```circuit / ```bread / ```perf / ```copper / ```vna / ```scope / ```spectrum / ```graph / ```logic フェンス (回路図・ブレッドボードの実体配線図・ユニバーサル基板の実体配線図・銅張り基板のマイクロストリップの寸法図・VNA (NanoVNA) の画面・オシロスコープの画面・スペクトラムアナライザ (tinySA / Analog Discovery) の画面・教科書の x-y グラフ (共振曲線・ボード線図・特性曲線)・ロジックアナライザの画面 (Analog Discovery の Logic のレーン・バス・カーソル・トリガ)) を書く・直す・読むときに使う。文法リファレンスの所在、CLI の check で読めたか・つながったかを確かめる手順、図を PNG に焼いて目で確かめる手順、フェンスどうしで取り違えやすい書き方をまとめてある。Use when writing or fixing circuit schematics, breadboard diagrams, perfboard layouts, copper-clad board (microstrip) drawings, VNA (NanoVNA) screens — Log Mag, Smith chart, SWR, TDR — oscilloscope screens (waveforms, trigger, cursors, Measurements), spectrum analyser screens (tinySA, Analog Discovery), textbook x-y graphs (resonance curves, Bode plots, characteristic curves), or logic analyser screens (lanes, buses, cursors, trigger, UART decode) in these Markdown fences.
---

# tommie-fence のフェンスを書く

以下、`<root>` はこのリポジトリの直下 (この SKILL.md の 3 つ上)。

## 1. どのフェンスか

| 描きたいもの | フェンス | 文法 (先に読む順) | 例 |
| --- | --- | --- | --- |
| 回路図 | ` ```circuit ` | `packages/circuit-fence/docs/00-quickstart.md` (ふつうの図はこれだけ) → `02-cheatsheet.md` → `01-syntax.md` | `packages/circuit-fence/examples/*.md` |
| ブレッドボードの実体配線図 | ` ```bread ` | `packages/breadboard-fence/docs/00-quickstart.md` (ふつうの図はこれだけ) → `02-cheatsheet.md` → `01-syntax.md` | `packages/breadboard-fence/examples/*.md` |
| ユニバーサル基板の実体配線図 | ` ```perf ` | `packages/perfboard-fence/docs/00-quickstart.md` (ふつうの図はこれだけ) → `02-cheatsheet.md` → `01-syntax.md` | `packages/perfboard-fence/examples/*.md` |
| 銅張り基板 (マイクロストリップ・CPW・Manhattan の島) の寸法図 | ` ```copper ` | `packages/copper-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/copper-fence/examples/*.md` |
| VNA (NanoVNA) の画面 (S21 / S11 の Log Mag・Smith・SWR・TDR) | ` ```vna ` | `packages/vna-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/vna-fence/examples/*.md` |
| オシロスコープの画面 (時間波形・トリガ・カーソル・Measurements) | ` ```scope ` | `packages/scope-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/scope-fence/examples/*.md` |
| スペクトラムアナライザの画面 (tinySA の掃引型・Analog Discovery の FFT 型) | ` ```spectrum ` | `packages/spectrum-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/spectrum-fence/examples/*.md` |
| 教科書の x-y グラフ (共振曲線・ボード線図・I-V などの特性曲線。**計器の画面ではない**) | ` ```graph ` | `packages/graph-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/graph-fence/examples/*.md` |
| ロジックアナライザの画面 (レーン・バス・カーソル・トリガ・UART の読み下し。Analog Discovery の Logic) | ` ```logic ` | `packages/logic-fence/docs/02-cheatsheet.md` → `01-syntax.md` | `packages/logic-fence/examples/*.md` |

**書く前に文法を読む。** 9 つは似ているが同じではない (§4)。
記憶や別のフェンスの感覚で書かない。例の中から近いものを写して直すのが早い。

## 2. 書いたら check

```bash
node <root>/packages/<x>-fence/dist/cli.cjs check <file.md> 2>&1
```

- 見出しとネットリストは標準出力、読めなかった行・お知らせ・ERC は標準エラー
  (9 つとも同じ。計器の画面の 3 つと graph と logic はネットリストの代わりに読み値を標準出力に出す —
  vna と spectrum はマーカー、scope は Measurements とカーソル、graph は mark と peak、
  logic はカーソルの表と、レーンの変わり目の数・バスの値の並び)。
  まとめて読むので `2>&1` を付ける
- 読めなかった行は、行番号・その行・綴りを指す `^` つきで出る。
  1 つでもあれば終了コードは 0 以外
- ネットリスト (どのピンがどのネットか) は標準出力。**意図した回路と突き合わせる**
- **同じ回路を描いた図 (回路図・ブレッドボード・ユニバーサル基板) が同じ題に 2 つ以上あれば、
  図どうしのネットリストが同じかを突き合わせる。** 実体配線図のピンの取り違え (SIP のピンを
  1 穴おきのつもりで配線した、など) は、その図だけの check では通ってしまう。例: SIP3 の
  GND のピンが宙に浮き、OUT のピンが GND に落ちていたが、check は「問題なし」だった
  - ネットの名前 (`N3`・`-t/-b`・`GND`) は図ごとに違うので、名前ではなく
    **ネットごとのピンの組** (`FL1.OUT, C5.1, L2.1`) で比べる
  - 片方の図にしか無い部品は、組から除いてから比べる: 基板の外の機器 (`type: device`)、
    計器の側の負荷 (51 Ω の終端など)、コネクタ (回路図の `sma` と実体配線図の `sma/female-edge`
    はピンの名前が違う)、回路図の `ground` 記号。除いた部品は返すときに挙げる
  - 合わない組があれば、回路図を正として実体配線図を直す。直したあと、もう一度
    すべての図の組が一致するまで回す
- 計器の画面 (vna・scope・spectrum・logic) と graph は、**読み値を本文の「見るべき値」の表と数で突き合わせ、
  合ってから PNG を 1 度見る**。お知らせ (`time:` が無いので … で描いています、など) は
  既定で埋めた所なので、意図と違えば書き足す
- ERC (つながっていないピン、線で跨いだ部品など) は終了コードを変えない。
  **読めない行があるうちは ERC を掛けない**ので、読めない行から直す
- **何も出ずに終了コード 0** は、フェンスが 1 つも見つからなかったということ。
  フェンス名を確かめる (§4)
- `dist/cli.cjs` が無いときは `<root>` で `npm install` → `npm run build -w <x>-fence`。
  文法リファレンスにある書き方が「知らない」と言われたら dist が古いので組み直す

### 回路図の数を確かめる (ngspice)

回路図は `spice:` の欄に解析を書くと回せる (書き方は `packages/circuit-fence/docs/01-syntax.md` の「計算のための値」)。
ひずみ (`fft`)・雑音 (`noise`)・温度 (`dc temp`)・極 (`pz`)・感度 (`sens`) も出せる。利得・動作点・波形を本文に書くときは、暗算でなくこれで出す。モデルの上の計算なので「測った」とは書かない。

```bash
node <root>/packages/circuit-fence/dist/cli.cjs spice <file.md> --out <tmp>            # .cir に書き出すだけ (LTspice でも読める)
node <root>/packages/fence-sim/dist/cli.cjs run <file.md> --figure 4                    # 回して数と graph フェンスを出す
node <root>/packages/fence-sim/dist/cli.cjs run <file.md> --sweep R3=2.2k,4.7k,6.8k     # 値を振って表にする (出口の直流も見る)
```

## 3. 図を PNG に焼いて見る

check が通っても、字の重なり・部品の胴の重なり・注釈の置き場所は分からない。
SVG は画像として読めないので PNG に焼いてから見る。
**`render` には必ず `--out` で作業用のディレクトリを渡す** (省くと入力の隣に書き出す)。

```bash
# circuit 以外 (ブレッドボードとユニバーサル基板・copper・計器の画面の vna・scope・spectrum・logic・graph)
node <root>/packages/<x>-fence/dist/cli.cjs render <file.md> --out <tmp>
node <root>/packages/<x>-fence/scripts/png.mjs <tmp>

# circuit (1 枚 0.1 秒ほど。figures.mjs は SVG に地の色を焼き込んでから PNG にする)
node <root>/packages/circuit-fence/dist/cli.cjs render <file.md> --out <tmp>
node <root>/packages/circuit-fence/scripts/figures.mjs <file.md> <tmp>
```

できた `<tmp>/*.png` を画像として読む。見るもの: 題・注釈・ラベルの重なり、
基板の外の機器の箱が基板や部品に被っていないか、配線が部品の胴を横切っていないか、
手書きや元の回路図と向き・並びが合っているか。**「重なりなし」と報告する前に、
字の 1 つ 1 つが読めるかを見る** (見落としやすい)。

人が読む図なら、流儀 (出典つき) と PNG の点検表は
[electronics-drawing-skills](https://github.com/tommie-jp/electronics-drawing-skills) にある
(回路図・ブレッドボード・ユニバーサル基板・銅張り基板・計器の画面・グラフの 6 つ)。
計器の画面 (vna・scope・spectrum) は **instrument-screen** (logic の流儀はまだ載っていない) — 並べ方ではなく設定の選び方
(尺度・掃引・表示形式・マーカー) の流儀と、**`check` の読み値を本文の表と数で合わせてから**
PNG を見る点検表。グラフは **readable-graph**。circuit フェンスでの番地の間の目安は
[readable-schematic](../readable-schematic/SKILL.md)。

## 4. 取り違えやすい所

| | circuit | breadboard | perfboard |
| --- | --- | --- | --- |
| 番地 | 升目の交点 **`x,y` = 列,行** (`1,1` が左上、どちらも `1`〜`99`)。交点の間は小数 3 桁まで (`2.5,1.25`)。空白を挟まない。旧い綴り `a1` `a1f5` は断られる (circuit-fence 0.35.0 から。`scripts/migrate-address.mjs` で書き換える)。フロー形式では番地を引用符で囲む。値に `,` は書けない。升目の宣言は要らない | 穴 `a`〜`j` + 列、レール `+t5` `-b20` | `board:` の穴の中。**英字と数字の振り方は基板のシルクの刷りどおり** (下の「perf の番地」)。ユニバーサル基板の外は `a0` `-a1` (4 つ先まで。`fence` の綴り) |
| `board:` | 無い | `mini` / `half` / `full`。省くと `half` | **要る** (`20x4` は列 × 行、`akizuki-c` など)。**単位の無い数は穴数** — 7×5cm のユニバーサル基板を `70x50` と書くと 3,500 穴になる (お知らせが出る)。実寸なら名前か `72x47mm` |
| LED の色 | **値に書く** (`D1: led 3,1 3,3 red`)。記号の脇に字で出るだけで、記号の色は変わらない。テーマの色 (`ink-color` など) は `#rgb` しか受けないが、LED の値は字なので `red` と書ける | 値に書く (`D1: led b12(A) b13(K) red`)。玉の色になる (`red` `green` `blue` `yellow` `white` `orange`、赤外は `ir`) | 値に書く (`D1: led c9 c11 red`)。玉の色になる |
| 印の注釈 | `circle 部品ID か番地` | `circle 部品ID か番地` | **`mark 番地`** (`circle` は無く、部品 ID は指せない) |
| 注釈の種類 | circle box arrow line text source | circle box arrow line text source | mark box arrow text source parts |
| DIP・SIP | 多端子部品 `ID: 種類 番地 [向き] [型番]`。型番がピンの名前の表 (cheatsheet「ピン」の節) にあれば 3 つともピンに名前が出て、名前でも番号でも指せる (`U1.TRIG` = `U1.2`)。表に無い型番は番号のままでお知らせ。**ピンは番地に乗る** (pitch 2 で 0.25 マス・1.2 で 0.4 マス刻み。偶数本は真ん中の上のピンが箱の行。ボード・`device` も同じ)。相手をピンの行に置けば `-\|` がまっすぐ | 胴の左端の列の穴 1 つ (e でも f でも同じ)。`dip8 e5` と書く (`@` は要らない。`dip8 @ e5` は古い綴り)。ピンは実物を上から見た並びで **1 番は左下の f 行** | 胴の左上の穴 1 つ。**`dip8 e5`** (`@` は要らない)。**1 番は 3 行下の左下** (e5 なら h5)。DIP に `mirror` は書けない |
| ピンに名前のある DIP 型 (`relay` `photocoupler` `photocoupler6` (4N35) `seg7` `seg7x4` (4 桁、OSL40562-LR) `dip-switch4` `dip-switch8`) | 多端子部品と同じ。ピンは名前でも DIP の番号でも (`K1.COM1` = `K1.4`、`DS1.DIG1` = `DS1.12`) | DIP と同じ置き方。**7 セグ (1 桁・4 桁) だけ列の間が 6 穴**で、`b5`〜`e5` か `f5`〜`i5` (リレーとフォトカプラは e / f だけ)。1 番は下の列 | DIP と同じ (`relay c3`)。1 番は下の列。基板からはみ出すと断られる |
| 3 ピンのトランジスタ・FET・レギュレータ (`transistor` `regulator`) | 記号 `npn` `pnp` `njfet` `nmos` … でピンの名前は記号が決める (`B` `C` `E` / `G` `D` `S`)。**型番の極性が記号と食い違うとお知らせ** (`npn` に 2SA1015 など) | `Q1: transistor f5 f6 f7 2SC1815` — **穴にピンの名前 `(B)` を書かず型番が表にあれば、書いた穴の順 (印字面を手前、ピンを下にして左から) に表の名前**で呼ぶ (`Q1.E` `Q1.C` `Q1.B`)。**同じ TO-92 でも 2SC1815 は E C B・2N3904 は E B C・2N7000 は S G D・BS170 は D G S**。 **2N7000: 実物で確かめる: onsemi の 2007 年版の図は S G D、2022 年版の表は D G S で食い違う。このフェンスのピンの名前は 2007 年版 (S G D) に従う。実物はテスタで確かめる。2SD882: 実物で確かめる: ST の資料だけ図が B C E で、他は E C B。表は E C B。実物はテスタで確かめる。** 表には `2N7002` (SOT-23、G S D)・負電圧の `7905` `79L05` (GND IN OUT。78 系と並びが違う) もある。名前を書いたときは書いたとおり。表は breadboard の早見表「3 ピンのトランジスタ…」 | breadboard と同じ (穴は書かず、ネットリストが `Q1.E` と出る。図の胴には名前は出ない) |
| ERC | `check` だけが掛ける (`render` は掛けない)。DIP・SIP・機器・リレーなどの使わないピンは言わない | 無い | `check` と `render` の両方に出る |
| 可変コンデンサ | 記号 `capacitor-var` (`TC1: capacitor-var 3,1 3,3 50p`)。トリマもポリバリコンも同じ記号 | **トリマは `capacitor/trimmer`**、値は最大容量。**同じ行で間に 1 列空けて 2 列離す** (`TC1: capacitor/trimmer a5 a7 50p`。ピンの間隔が 5 mm で曲げられない。違うとお知らせ)。ポリバリコンは格子に乗らないので `device` | **`capacitor/trimmer`** を間に 1 穴空けて 2 穴離し、上下か左右に (`TC1: capacitor/trimmer b3 b5 50p`)。ポリバリコンは `device` |
| 面実装 | 無い。記号はパッケージに依らず、型番 1 語だけ書ける (`Q1: npn 3,2 2SC2712`)。**IC のゲートのピンの番号は ID の末尾の大文字 (回路) + 型番** (`U1A: nand 3,3 74HC00` で 1・2 → 3)。**4 ピンの 3SK291 は記号が `nmos-dg` (`Q1: nmos-dg 5,4 3SK291`)、板は変換基板に載せた形を `dip4` (2 列) / `sip4` (1 列) + 型番で (ピンは `G1` `G2` `D` `S`)**。`npn/sot346` も `2SC2712 S-Mini` も読めない | 変換基板に載せた姿だけ (`transistor/sot346-dip f3 f4 f5`、`dip8/sop e5`)。直付けの `transistor/sot346` は書き直し先を添えて断られる | 変換基板 (`-dip`、`dip8/sop b7`) と直付け (`transistor/sot346 d2 d3 c3` は三角、`resistor/2012 f2 f3` は隣の穴)。S-Mini は `sot346` |
| 1 つの穴 | (穴は無い。節点は線の交点・T 字で作ってよい) | **1 つの穴に挿せるのはピンか線の端 1 本だけ**。`a12 -- a22 -- g22` とつないで書くと区間ごとの線に開かれ、途中の `a22` に 2 本挿さる。分かれ目は同じ 5 穴の組の別の穴から出す (`a12 -- a22`、`e22 -- f22`、`g22 -- g24`)。直したら check のネットリストが前と同じかで確かめる | breadboard と同じ (全穴が独立なので、つなぐのは配線の線どうしの半田付け) |
| 意図したつながり | トップの **`nets:`** に `GND: [D1.K, U1.GND]` のように、つながるはずのピンを書く (図には出ない)。図と違えば `check` がエラーで言う。間違えると困るネットだけでよい | 同じ (同じ `nets:` を 3 つの図に写せる) | 同じ (銅張り基板の copper も) |
| ピンの指し方 | 線の端は `U1.OUT` `Q1.C` `R1.2` `D1.K`。**部品の番地にも書ける** (`RC: resistor Q1.C up1.5 2.2k`、`G1: ground Q1.E`)。2 つめの番地は `down2` の形でも | 線の端だけ (`U1.OUT`) | 線の端だけ (`U1.OUT` `R1.1` `D1.K`)。部品の番地は穴 |
| 部品の値の数 | **素の数は Ω と V の種類だけ** (`resistor … 330`、`vsource … 5`)。C・L・水晶・電流源は接頭辞が要る (`47p` / `100u` / `16M` / `1m`。`47` は断られ、値が落ちる)。`47pF` は `47p` と同じ。`100K` は断られる (小文字の `k`) | **素の数は抵抗だけ** (`330` = 330Ω)。C・L は接頭辞が要る (`47p` `100n` `10u` / `100u` `10m`。`47` は断られる)。読めない抵抗値 (`whatever` `10k 1% 2%`、色の無い `10k 3%`) も断られる。0Ω は `0` (黒 1 本) | breadboard と同じ |
| Pico の SWD のパッド (`SWCLK` `SWGND` `SWDIO`) | 無い (ボードの記号は 40 ピンだけ。`U1.SWCLK` は「ピンはありません」と断られる) | **線の端だけ** (`- PROBE.SC -- MCU.SWCLK orange`)。穴に挿さらないので番地では書けない。印字の GND は `SWGND` (40 ピンの `GND3` などとは別のネット)。W は中ほど、ほかは USB と反対の端 | 絵にパッドは出るが**線は引けない** (`U1.SWCLK` は「そんな機器はありません」と断られる) |
| ボードに載った部品 (Tang Nano の `S1` `S2` `LED` `WS2812` `UPDATE` と裏の `TF`) | 無い (部品の行に `onboard=TF` と書くと値として読まれ、「`=` は使えない」と断られる) | 部品の行の **`onboard=名前,…`** で描く物を選ぶ (`U1: tang-nano-9k b5 onboard=TF`)。**書かなければ表の物を描き、TF は描かない**。`none` で何も描かない。並べた物だけを描く。知らない名前は書ける名前を添えて断る。**目印なので線は引けない** (`U1.S1` は「オンボードの部品で、図の目印です」と断られる)。TF・LED などと同じ FPGA のピン (9K の `IO36`〜`IO39` など) と同じ列に線を挿すと、描く・描かないに依らずお知らせ | breadboard と同じ書き方 (`U1: tang-nano-9k c3 onboard=TF`)。お知らせは**同じ穴**に線の端があるとき。`U1.S1` は「そんな機器はありません」と断られる |
| ボードに載った LED の点灯・点滅・消灯 (Tang Nano 9K・20K) | 無い | 部品の行の **`led=0,4 blink=2,3`** (`U1: tang-nano-20k b5 led=0,4 blink=2,3`)。**点灯・点滅する LED の番号**で、書かなかった番号は消灯、全部消灯は `led=none`。信号の 0 / 1 の並び (`101100`) は断る (LED は信号 0 で点く)。LED に番号の無いボード (Pico など) には書けない。図の下に凡例 (点灯・点滅・消灯のうち使った物) が自動で付くので、本文で絵の読み方を説明しなくてよい。絵は動かないので、周期は題か本文に書き、波形は logic・scope で見せる | breadboard と同じ書き方 (`U1: tang-nano-20k c3 led=0,4 blink=2,3`) |
| ボードに載った RGB LED の色 (Tang Nano 20K の `WS2812`) | 無い | 部品の行の **`rgb=red`** (`U1: tang-nano-20k b5 rgb=red`)。色の名前は `red` `green` `blue` `yellow` `cyan` `magenta` `white` `orange` の 8 つ、ほかは 6 桁の 16 進 (`rgb=#ff8000`。`#` の前に空白を置かない)、消灯は `rgb=off`。**描くのは色あいで、明るさは描かない** (`#1f0000` も赤)。色は凡例に字で出る (`RGB LED 赤 (#ff0000)`) ので、本文や注記に色を書き足さなくてよい。`led=` `blink=` とは別々に効く (`rgb=` だけなら 6 つの LED は状態を示さない絵のまま)。RGB LED の無いボード (9K・Pico) には書けない | breadboard と同じ書き方 (`U1: tang-nano-20k c3 rgb=red`) |
| 図の一部だけを描く (同じ配線で LED の点き方だけが違う図を並べるとき) | 無い | トップの **`view:`** に囲みたい物を空白で並べる (`view: U1.LED U1.WS2812`)。書けるのは部品 `U1`、ボードに載った部品 `U1.LED`、ピン `U1.IO15`、穴 `c12`。**矩形の座標は書かない**。囲んだ範囲だけを 2 倍で描き、縁は破線。部品リストは既定で出ない。**`check` のネットリストと ERC は全体のまま** (切り抜いたことがお知らせで出る)。全体の図を 1 枚描き、残りを `view:` にする。`sheets:` の図には書けない | breadboard と同じ書き方。ピンはボードのピンの名前か番号 (`U1.3`)。半田面を並べる図 (`style: back: on`) には書けない |
| 基板の外の機器 | `type: device` + `at: 番地` + `pins: [名前, …]` (**箱の片側にピン**。`label` は箱の中の名前、`turn: mirror` でピンが右)。1 行では書けない。**`pins:` の順は線の交差が減るように変えてよい** (AD3 なら `W1 V+ GND 2+ 1+ 1- 2-` など。名前は実物のまま、順だけ変える。breadboard-wiring の #25) | `type: device` + `at: top` / `bottom` (帯に並ぶ) | `at: top` / `bottom` か番地。**番地は箱の左上**で、板の上なら `-b` 行より上 (`-a` や `0` は箱が板に被り、お知らせが出る) |

copper (銅張り基板) は**位置が穴ではなく mm** で、上の表の書き方はほぼ当てはまらない:

| | copper |
| --- | --- |
| 番地 | **mm の `x,y`** (銅張り基板の左上から。`20,10`)。小数は 2 桁まで (`0,10.125` は読めない) |
| `board:` | 省くと 40×20mm・h 1.6・εr 4.4・裏ベタで描く (お知らせが出る)。**大きさに単位が要る** (`40x20mm`。`40x20` は断られる)。マップ形式 (`size:` の並び) で `h` `er` `ground` `cut` も書ける |
| 銅 | `copper:` に `L1: line 0,10 40,10 3.06mm` (点を並べて最後に幅)。**縦横だけ**。`pad` `via` `slot` も |
| 単位 | **長さはどこでも `mm` が要る** — 幅 `3.06mm`・溝 `gap 0.3mm`・大きさ `4x4mm`・穴 `0.8mm`・`h: 1.6mm`・`cut: 0.3mm` (`3` `4x4` `h: 1.6` は断られる)。素の数でよいのは番地 (`20,10`、`sma left 10`) と `er: 4.4` だけ。`f:` は接頭辞か Hz (`2.4G`。`2400000000` は断られる) |
| 部品 | 端面 SMA は `sma left 10` (辺と位置。`sma/female` は断られる)、面実装は中心の点 (`capacitor/1608 20,10`)、ピンのある部品は端 2 つ (島の名前か点) |
| 印の注釈 | `mark 点` (部品名は指せない)。寸法線 `dim 点 点` がある |
| ERC | `check` と `render` の両方に出る。**銅に乗っていないピン**が多い — 線路の上に置いた 2 端子のチップは線路を切るので、シャントは `r90` で直角に置く |

vna (VNA の画面) は**基板も部品も無い**。位置の代わりに周波数:

| | vna |
| --- | --- |
| 書くもの | `sweep: 1M..300M 101` (開始..終了 点数)、`dut:` (理想の模型。`series R 100` / `shunt C 47p` / `line 50 1m vf 0.66` / 最後に `open` か `short`)、`traces:` (`S21 logmag` のように S11 か S21 と NanoVNA の形式名)、`markers:` (周波数) |
| 値の綴り | R はブレッドボード・ユニバーサル基板と同じ (`4k7`)。**L と C は接頭辞か単位が要る** (`47p` `100n` `1F`。`C 47` も `shunt C 0.1` も断られる。`esl` `cp` も同じ)。長さは単位が要る (`25cm`)。**周波数も接頭辞か `Hz` が要る** (`10M` `900Hz`。`10000000` は断られる。`m` は MHz ではない) |
| 測った値 | `data: <名前>.s2p` は **`.md` と同じ場所のファイルだけ** (`/` `..` は書けない)。CLI は入力の隣を読む。読めない・見つからないはお知らせ (図は理想だけで出る)。凡例は `実測 (<名前>.s2p)` — 計算で作った `.s2p` はファイル名の後に名前を書く (`data: x.s2p 計算`) |
| 部品の Z を見る | 最後に `short` を書いて 1 端子にする。書かないと CH1 の 50 Ω が直列に見える |
| 注釈 | `mark 100M -6dB` / `text 100M -20dB: 字` / `band 88M 108M`。**値の単位で枠が決まる** (dB・deg・ns・Ω・単位なしは SWR) |
| ネットリスト・ERC・マップ | 無い。`check` は読み値の表を出す。お知らせ (機種の範囲の外など) は終了コードを変えない |

scope (オシロの画面) と spectrum (スペクトラムの画面) も**基板も部品も無い**。波は同じ綴り
(fence-kit の波) で書き、横軸は scope が時間、spectrum と vna が周波数:

| | scope | spectrum |
| --- | --- | --- |
| 書くもの | `time: 1ms/div`、`trigger: ch1 rising 1V` (`at -5div` で t = 0 を動かす。書き方は早見表)、`ch1:`〜`ch4:` に波と操作 (`ch2: ch1 \| rc 1ms`)、`cursors: [0, 1ms]`、`measure: [vpp, freq]` | **`device:` (必須)** — `ad2` `ad3` (FFT 型) / `tinysa` `tinysa-ultra` `generic` (掃引型)。`sweep: 0..960M 450` か `center:` + `span:`、`signal:` に波、`markers: [100M, peak]` |
| 波 | `sine 1kHz 1V offset 1V phase -58deg`。周波数は `1kHz` でも `1k` でもよい (**素の数 `1000` は断る**)。**周波数が先** | 同じ (`signal: square 100MHz -10dBm`)。周波数は `sweep:` やマーカーと同じ綴りで `100M` でも `100MHz` でもよい |
| 振幅 | **peak**。`2Vpp` と書けば半分、`0.707Vrms` は sine だけ | 同じ。**`-10dBm` は同じ peak の正弦の電力** — 方形波の基本波は 4/π 倍で −7.90 dBm に立つ |
| 取り違え | `phase -58deg` は**遅れ** (正は進み)。`time:` と `range:` は **`/div` 付き** (`time: 1ms` は断る)。コンデンサ入力の平滑は `\| rc` でなく **`\| peak 150ms`** (整流の後ろ) | **`span:` は幅** (`center:` と対。開始-終了は `sweep:`)。型に無いキーは断る (ad2 に `rbw:`、tinysa に `window:`) |
| 通す操作 | `\| rc 1ms` `\| hp 1ms` (微分回路) `\| peak 150ms` `\| lc 1.59kHz 0.7` (2 次の低域。早見表) `\| integrate 1ms` (= (1/τ)∫、結果も V) `\| delay 250us` (0 以上) `\| clip -0.7V 0.7V` `\| offset -1.4V` `\| gain 0.5` `\| abs` `\| invert` | **書けない** (加工した波は scope で描く) |
| 式 | ch の行を `=` で始める: `ch2: = 2V * step(t) * (1 - exp(-t/1ms))`。**数は単位つき** (`1V` `1ms` `1kHz`)、素の数は倍率だけ — `sin(2*pi*1000*t)` は「sin の中は無次元」と断る。ch の式の結果は V (`= 5 * exp(…)` は断る)。並びの形で `,` のある式は引用で囲む (`{wave: "= max(ch1, 0V)"}`) | 無い |
| Math | `math: {expr: ch1 * ch2 / 10, unit: W}` (`=` は付けない)。**unit は書き手が言う** (`V` 既定・`W`・`1`)。書かないと V で出て、式が V^2 ならお知らせ。Avg が有効電力 | 無い |
| XY | `view: xy` + `xy: ch1 ch2` (math も軸に。無ければ ch1 ch2 とお知らせ)。読み値は各軸の Vpp・Vmax・Vmin。**`time:` `trigger:` `cursors:` `measure:` `data:` `notes:` は断る** | 無い |
| 測った値 (`data:`) | `data: <名前>.csv` は `.md` と同じ場所のファイルだけ。凡例と読み値の見出しは `実測 (<名前>.csv)` — **計算で作ったファイルはファイル名の後に名前を書く** (`data: x.csv 計算`、20 字まで。vna・graph も同じ) | 同じ |
| 注釈 | `notes:` に `- text ch2 1ms 1.26V: 字` / `- mark 1ms 1.26V` / `- band 0 1ms: 字` / `- source`。番地は**時刻 電圧** (どちらも単位が要る。`1.26` は断る)。**電圧は ch1 の V/div で置く** — ほかの ch の線の上なら ch を書く。`- source` は書き出しで、後ろに出典は書けない (断る) | 無い |
| 読み値 (`check`) | Measurements とカーソルの表 (`CH1  2.00 V  100.0 Hz`) | マーカーの表 (`1  100.000 MHz  −7.90 dBm`) |

**spectrum の縦軸の単位は dBm** (上流の既定も dBm。**0.5.0 から** — それ以前は FFT 型の `ad2` `ad3` だけ dBV
だった)。古い版で描く文書には `unit: dBm` を書く。`ref:` `floor:` `signal:` も dBm で書く
(`ref: -10dBm`・`floor: -100dBm`・`signal: sine 1MHz -20dBm`)。dBm は 50 Ω の電力で、tinySA・教科書の
ほかの計器の値と並べて読める。dBV と dBm は **+13.01 dB** 違うので、混ぜると図と本文の数が食い違う。
**dBV で書いてよいのは、dBV そのものを教える題 (汎用オシロの FFT の読み方など) と、`dBV/Pa` のような
単位の一部だけ** (`unit: dBV`。上端の既定は 0 dBV。理由を本文に 1 行)。2026-10-14 に決めた。

**どの計器の画面か**: 加工した波の形 (RC の充電・整流・クリッパ) は scope、信号の中身
(高調波・ノイズフロア・RBW) は spectrum、被測定物 (DUT) の通過・反射の周波数特性
(フィルタの S21・SWR) は vna。vna は周波数・scope は時間。

graph (教科書の x-y グラフ) も**基板も部品も無い**が、**計器の画面ではない** — 画面を見せる題は
scope・spectrum・vna、**値を集めて描く題** (共振曲線・ボード線図・I-V・リアクタンス) が graph。

| | graph |
| --- | --- |
| 書くもの | `x: 周波数 Hz log 2k..32k` (名前 単位 [log] [範囲])、`y:` (同じ形。単位ごとに並び)、`lines:` に「名前 単位: 式」か点列 (`- 2k 0.38` を 1 行 1 点)、戻りのある曲線は `path:` の下に点 (書いた順につなぐ)、`data:` (CSV)、`notes:` (`mark` `level` `band` `text` `peak` `source`) |
| 取り違え | **範囲の区切りは `..`** (vna・spectrum の `sweep:` も同じ。`2k-32k` は graph では断る)。**線のキーの最後の語が単位** (`電流:` は断る。`電流 mA:`)。**掛け算の `*` は省けない** (`2x` は断る)。**`m` と `M` は別** (1/1000 と 10⁶) |
| 式 | 無次元で、値は線の単位で読む (A で出る式を mA の線に書くなら `* 1000`)。式だけの図は `x:` に範囲が要る |
| 枠 | 単位の違う線は横軸を共有して縦に積んだ枠 (3 つまで)。`level -3dB` `text 16k 27mA: 字` は単位で枠が決まる |
| 線の数 | 24 本まで。**8 本を越えると曲線群**で、色は書いた順の濃淡 (変えた値の順に書く)、`mark` の表は線ごとに 1 行 |
| 線の色 | 書いた順に黄・青・緑・赤紫。決めたい線だけ最上位の `colors:` に「名前 単位: 色」(`WDF V: red`。`lines:` のキーと同じ形で、`data:` の列も見出しの名前と単位で指す)。色は `yellow` `blue` `green` `magenta` `red` だけ (`#RRGGBB` は断る)。**線に当たった実測は線と同じ色** — 実測だけ別の色にするなら、列の見出しを線と違う名前にする (`colors:` で名指しした列は、新しい線のお知らせを出さない)。graph-fence の次の版から |
| 実測 | `data:` の CSV は ○ で打ち、**線で結ばない**。列は単位と名前で線に当たる。x は軸の単位に直す (kHz → Hz)。凡例は `<線の名前> (実測)` — 計算の値ならファイル名の後に名前を書く (`data: 9-1.csv 計算`) |
| 読み値 (`check`) | mark の表 (`1.59 kHz  −3.01 dB  −45.0°`) と peak の表 |

logic (ロジックアナライザの画面) も**基板も部品も無い**。scope の ch が電圧の波なのに対し、logic のレーンは 0 / 1。

| | logic |
| --- | --- |
| 書くもの | **`device:` (必須)** — `ad3` (DIO 16 本・125 MS/s) / `generic`。**時間軸は `time: 1s/div` か `window: 10s` のどちらか** (目盛は 10 で固定)。`signals:` に `名前: [dioN] 種類 …` (`clock 1Hz` `pulse 2s 500ms` `pattern 0110 bit 1ms` `high` `low` `edges 0s=0 1s=1` `counter …`)、`buses:` に `名前: A3..A0 hex` (MSB が先・基数は最後)、`cursors: [4.5s, 5.5s]`、`trigger: CLK rising at 0s`、`decode:` (uart) |
| 取り違え | 周波数・時間は**単位が要る** (`1Hz` `500ms`。素の数は断る。`baud` だけ素の整数)。`time:` は **`/div` 付き**。**counter は前に書いたレーンの edge を数え**、`dio1..dio4` の範囲がビット数でレーンは `名前0`〜。`sequence` と `start` / `wrap` は一緒に書けない。**変わり目ちょうどの時刻は新しい値**。**変わり目が 3 px より近いレーンは塗りで描いてお知らせ** (`time:` を細かく)。SPI・I2C は書けない |
| 読み値 (`check`) | カーソルの表 (`Address  0x4  0x5`、ΔX と 1/ΔX) と、レーンごとの変わり目の数・バスの値と時刻の並び (`Address (hex): 0x0@0 s 0x1@1 s …`) |

9 つに共通:

- **フェンス名は `circuit` / `bread` / `perf` / `copper` / `vna` / `scope` / `spectrum` / `graph` / `logic`。** ブレッドボードとユニバーサル基板は長い綴り
  (`breadboard` / `perfboard`) も同じに読む (拡張 0.15.0・breadboard-fence 0.13.0・
  perfboard-fence 0.11.0 から。報告の名札は短い綴り)。新しく書くなら短い綴り。
  **これ以外の綴りは**、プレビューでは灰色のコードブロック、CLI では黙って素通りする
- **`text` の字は `:` の後ろ**: `- text c3 red: ここから電源` (circuit は `- text 3,3 red: …`)。
  番地の後ろに引用で字を書く (`- text c3 "R1: 抵抗"`) と、字の頭が色や向きの語として読まれて通らない。
  字の中にコロンと空白の並びがあるなら、`:` の後ろを囲む (`- text c3: "R1: 抵抗"`)。
  注釈の字に `,` は書けないので、circuit の番地 (`1,1`) を字に書くことはできない
- circuit と breadboard の向きのある 2 端子は**先に書いた番地が + 側** (アノード)
- ブレッドボードとユニバーサル基板は**部品面**を描く。裏面から描いた手書きを写すときは列を反転する
  (列数 + 1 − 手書きの列)。perfboard は `style: back: on` で裏返した基板を下に足せる
- 承知のうえで残す未接続 (抜いたピンなど) は、ERC が言い続けるので本文に理由を書く
- **交差するがつながっていない配線は、なるべく別の色にする** (ブレッドボードとユニバーサル基板。同じ色だと、
  跨ぎの弧があっても、交点でつながって見える)。直し方: 同じネットの線をひとまとめに別の色へ
  (赤は + だけ・黒は GND だけは守り、残りの白・黄・青・橙などから選ぶ)。
  足す前に、線の端点が交点にない組を洗い出して色を見るとよい
- **bread で、線が部品のピンや名札に重なったら、部品・名札・線の道筋を半穴単位で動かす** (PNG で見て、1 つずつ直す):
  - **線の端がピンの間の穴に来て胴やリードに隠れる** (`R1: resistor b3 b9` に `b5` へ線) → 胴を半穴ずらす
    `R1: resistor b3 b9 68k shift=down` (寝かせた部品は `up` / `down`、立てた部品は `left` / `right`。breadboard-fence の次の版から)
  - **線が部品のピンの穴の上を通る** (トランジスタの B の穴に重ねて線が来る、カソードの穴を跨いでレールへ下りる) →
    部品を線の行き先と反対の側へ 1 穴ずらし、線の端を線の来る側の穴に取る (`Q1` を `d19` へ、線は `e19` へ)
  - **名札に線が掛かる** (部品のすぐ下からレールへ下ろす `j14 -- -b14`) → 名札は線を避けないので、
    `cap=below:1,0` (1 穴右へ)・`cap=above`・`cap=left` で置き場所を書く。縦に立てた部品の左右は縦書きになる (次の版から)
  - **溝の脇を走る線が、溝をまたぐ短い線と重なる** → 迂回ヒントで半穴上を通す (`- e9 -- e19 orange [v-10]` は
    d 行と e 行の間。`[v10]` は溝の側)
  - **機器 (AD3) から下ろす 2 本が交差する** (W1 → `a5` と 2+ → `b5`) → 下ろす列を半列ずらす
    (`- AD.2+ -- b5 blue [v40, h-73]` で 6.5 列を下りる)。**ヒントの数は図の px で、機器の箱のピンの位置は配線で変わる** —
    ほかの線の行き先を変えたら、`render` の SVG の `<path d=…>` で座標を読み直して数を合わせる。
    同じ側の線の落とし先を、交差する線より外へ動かす (2− を `-t7` から `-t11` へ) と解けることもある
- **perf の部品表 (`- parts`) は、抵抗をカラーコードの色の四角、コンデンサを 3 桁の記号
  (`105` など) で出す** (perfboard-fence 0.22.0 から。字の `茶黒橙茶` は出ない)。本文の部品表を
  手で書くときも同じ流儀にする: 抵抗に漢字の色名を書かない、セラミック・フィルムのコンデンサには
  記号 (`100n` → `104`) を添える、セラミックフィルタは種類を `セラミックフィルター` と書く
  (実体配線図では `sip3` + `SFU455B`。`ic3` に `455kHz` と書くと表は `ic3` のまま)
- **部品表の記号の欄で、記号が大きすぎて見にくいときは、記号のサイズを小さくして見やすくする**。
  PNG で表を見て、記号が隣の行に重なる・行の間が字の何倍も開く・欄からはみ出す、のどれかなら直す。
  記号は基板と同じ大きさで描くのが既定だが、**背の高すぎる記号は縮める**のが例外の決まり
  (breadboard-fence の次の版から: 4 穴より背の高い記号 — DIP 化キット・USB の受け口・トロイダル — は
  4 穴の高さまで縮める。トランジスタなどは今の大きさのまま)。
  **図のフェンスを書き換えて逃げない** (部品を外す・`parts-list: below` に替える) — 縮め方はフェンスの
  描画 (`partsListIcons.ts` の `MAX_ICON_PITCHES`) で直し、直したら `examples` と `docs` の図を作り直す。
  例: `packages/breadboard-fence/examples/19-gallery-chips.md` の図20
- **基板のある部品は、行の末尾に基板の色を書ける** (perfboard-fence 0.46.0 / breadboard-fence 0.47.0 から。
  `J1: sip8 f16 r90 105404 blue`、breadboard のアンカー 1 つで置く形は型番の後ろ、マップ形式は `color:`)。書けるのはキット (`105404`)・
  1 列のモジュール (KY-040 など)・面実装の変換基板 (`dip8/sop`・`sot23-dip`・3SK291)・USB の変換基板。語彙は `board: color:` と同じ
  (`bare` を除く)、`#RRGGBB` は値ごと引用で。基板の無い部品 (`dip8` + `NE555`) に書くと断られる。
  **既定は実物の色 (キットと変換基板は緑) なので、ユニバーサル基板の図では緑の物に `blue` などを書いて見分ける**
- **USB-C の受け口 (`usb-c`、ブレッドボードとユニバーサル基板) は濃い青の変換基板で、ピンは後ろの縁の四角いパッド**
  (金のランドは描かない)。刷り字は**図の上でいつもパッドの下**に `GND D+ D- V` —
  **配線で指す名前は `VBUS` のまま** (`J1.VBUS`。`V` は刷り字だけ)。下向きならパッドと金物の間、
  上向きなら金物と反対の側に出る。基板の下を通る線は他の部品と同じく
  透かして見える
- **perf の番地は基板のシルクの刷りどおり** (`board:` の `silk:`。図の端の名前と綴りは同じ字)。名前の基板の既定は
  **手持ちの横置き 5x7cm (`7x5cm`) が英字 = 列 (左から)・数字 = 行 (下から)** (`a1` が左下、`x18` が右上)、
  秋月 (`akizuki-*`) が英字 = 行 (下から)・数字 = 列、縦置きの 5x7cm と穴数で書いた基板 (`24x18`) が
  英字 = 行 (上から)・数字 = 列 (`fence`)。`silk: board` / `fence` / `alpha-rows` / `alpha-cols` で選べる。
  **「行」「3 行下」は画面の上から数える向きの話で、番地の英字とは限らない** — `7x5cm` の `e5` の 3 行下は `e2`。
  図を描くときは**基板の名前を決めてから番地を書く**。既存の図を直すときは、`silk:` が無ければ基板の
  刷りどおりで読まれるので、0.31 までの綴りの図は `node scripts/migrate-silk.mjs` で替える
  (掛けた図には `silk: board` の印が付く)。`labels:` の `row` / `col` は無くなった
- **perf の基板は、縁のパッド付き基板を標準にする。** `board:` をマップで書き、`slots: on` と厚み・基材を添える
  (`board:` の下に `size: 7x5cm`・`h: 1.6mm`・`material: FR-4`・`slots: on`)。標準の 5 枚 (`5x7cm`〜`12x18cm`) はどれも
  縁のパッドと四隅の取付穴がある両面スルーホールの基板なので、図もそれに合わせる。パッドは短いほうの両端に出て、
  番号は `0` と `列数 + 1` (5×7 cm 横使いなら 0 列と 25 列)。部品は挿せず、配線の端だけ半田付けできる。
  `slots:` を書かない図は、パッドの無い基板 (秋月の基板など) を名指しした題だけ。手本: `05-etc/03-mixer-dual-gate-fet/01-mixer.md` の図03 と
  `01-circuits/05-power-supplies/04-ldo-usb.md` の図3
- **ターミナルブロック (`terminal2` 〜 `terminal4`) は 5.08 mm ピッチなので、穴を 1 つ飛ばしに書く** (`J1: terminal2 a3 a5`)。
  ピンは番号 (`J1.1`)。回路図は同じ種類名でねじの頭を描いた箱。5.0 mm ピッチの品は格子に乗らないので描かない
- **IC をソケットに挿すなら perf だけ `dipN/socket`** (`U1: dip8/socket e8 NE555`)。ピンの名前もネットリストも IC のまま。ブレッドボードには書けない
- **DC ジャック・3.5 mm ジャック・フルカラー LED は `sip4` + 型番** (`AE-DC-POWER-JACK-DIP` `AE-PHONE-JACK-DIP` `OSTA5131A` `OSTAMA5B31A`)。
  回路図ではモジュールと同じく `device` の `model:` で置く。DC ジャックのキットは 1 番 `GND`・4 番 `VIN` だけを使う
- **挿したまま使わないピン (電源だけを取り出す USB-C 基板の `D+` `D-` など) は、最上位の `unused:` に `ID.ピン名` で並べる**
  (`unused: [J1.D+, J1.D-, J2.D+, J2.D-]`)。ERC の「どこにもつながっていない」から外れ、図は変わらない。
  `points:` で名前を付けて黙らせない (名前の意味が違い、読む人が取り違える)。`check: off` も使わない (本物の繋ぎ忘れまで見えなくなる)。
  部品に無いピンは断られ、実際は配線されているとお知らせが出る。回路図にも同じ綴りで書ける (`unused: [U1.5]`。circuit-fence の次の版から)
- **意図して短絡した部品 (中心導体とシェルを線でつないだ SMA の Short など) は、最上位の `shorted:` に部品の名前で並べる** (`shorted: [J2]`)。
  ERC の「ピンが全部同じネットに来ています」から外れる。書いた部品が短絡していないとお知らせが出る。perfboard-fence の次の版から
- **縦の尺度を決めたい vna の図は、`traces:` の行の末尾に 1 目盛あたりの量を書く** (`S21 logmag 1dB`・`S21 phase 5deg`・`S21 delay 1ns`・`S11 linear 0.1`・`S11 swr 0.5`)。
  スルーのほぼ平らな S21 や、わずかに傾く位相が「動きが 1 目盛に満たない」お知らせになるときに使う。書かなければ今までどおり (10 dB・45°)。vna-fence 0.7.0 から。
  **位相が 90° 付近 (直列のコンデンサなど) にあるときは、中心も書く** (`S21 phase 2deg at 90deg` = 画面の中央が 90°、82〜98°。vna-fence 0.8.0 から)
- **取り違えると壊れる所の字 (`IN 5V` `OUT 3.3V` など) は、`text` に `red large bold` を付けて USB-C 基板の上 (受け口の上の行) に書く**
  (`- text b3 red large bold: IN 5V`・`- text w3 red large bold: OUT 3.3V`。5×7 cm 横使いの 3 行目)。
  `large` と `bold` は perfboard-fence 0.31.0 から (breadboard・circuit は前から)。受け口の金物には `USB-C` と自動で刻まれる
- **基板の図 (ユニバーサル基板の perf・銅張り基板の copper) では、AD3 で調べる点 (Scope の 1+・2+・1−・2−、Supplies の V+・V−・GND) を、
  AD3 の箱 (`type: device`) と線で描かず、挟む穴を黄色の丸 (`mark 番地 yellow`) で囲み、赤の大きな太字で名前を書く。** AD3 は測るときだけ
  挟む一時的な接続で、基板には配線しない。半田付けする線と見分けがつき、「常には配線しない」が図で読める。
  **丸にするのは基板の図だけ。ブレッドボードの図は今までどおり、AD3 の箱 (device) と線で描く** (ブレッドボードは線を挿して測るため)。
  - 字は短く: `V+` `GND` `1+` `2+` `1-/2-` (電源が 2 つ以上並ぶ図は `AD3 V+` のように前に付けてよい)。字は**丸の脇か 1 行上・下**に置き、
    線・部品・ほかの字と重ならないか PNG で確かめる。`- text u17 red large bold right: V+` (丸の右)・`- text n11 red large bold center: 2+`
    (1 行下の真上に中心)・`left` も使える。穴のすぐ脇に線が通るときは、1 行ずらした穴を `center` で指す
  - 出力の確認なら 1+ は出力の USB-C の VBUS につながる線 (5×7 cm 横使いなら W6、パッドの 1 行上)、1− は GND の筋 (T6)
  - `left` / `right` は perfboard-fence 0.32.0 から、`center` は 0.33.0 から
- **電源入力の USB-C 基板 (`usb-c/female`) は、ユニバーサル基板の左下端に置く。** 5×7 cm を横に使う基板 (24 列 × 18 行) なら
  **`J1: usb-c/female b5 c5 d5 e5`** (下から 5 行目の B〜E 列。GND D+ D- VBUS の順。番地は基板の刷りどおり)。
  受け口は下の縁を向き、基板の中に収まる。ほかの大きさの基板も同じ相対位置 (**下から 5 行目の行・左から 2 列目から 4 穴**) を基準にする。
  線はパッドから**上へ**出す (VBUS は + の筋へ、GND は 1 行上の 6 行目へ)。パッドの刷り字は下の縁側にあるので、上へ出せば隠れない。
  手本: `05-etc/03-mixer-dual-gate-fet/01-mixer.md` の図03 と `01-circuits/05-power-supplies/04-ldo-usb.md` の図3。
  GND が左・VBUS が右に並ぶので、VBUS の線が GND の筋を 1 か所跨ぐ (E 列の弧)。許してよい
- **電源出力の USB-C 基板は、ユニバーサル基板の右下端に置く** (入力用を左右に写した位置)。5×7 cm 横使いなら
  **`J2: usb-c/female t5 u5 v5 w5`** (下から 5 行目の T〜W 列)。ほかの大きさの基板は**下から 5 行目の行・右から 2 列目から 4 穴**。
  受け口は下の縁を向き、基板の中に収まる (出っ張らず、ケースに入れやすい。ケーブルは入力と同じ下の縁から出る)。
  **パッドの並びは入力用と同じ** (左から GND D+ D- VBUS)。VBUS は右端の列を上って出力の筋へ、GND は 1 行上の 6 行目で GND の筋に入る。
  GND の筋が GND のパッドの列で止まるので、出力側は交差しない (VBUS を左にすると交差が 1 つ増える)。
  手本: `01-circuits/05-power-supplies/04-ldo-usb.md` の図3
- **入力と出力の USB-C が下の縁に並ぶときは、`notes:` の `text` で `IN 5V` と `OUT 3.3V` (電圧は回路に合わせる) を受け口の上に書く**
  (5×7 cm 横使いなら `- text l3: IN 5V`・`- text l21: OUT 3.3V`。線に重ならないか PNG で確かめる)。本文にも、実物の基板に同じ字を書くよう書く。
  同じ形の受け口が並ぶので取り違えやすく、充電器を出力側に挿すとレギュレータの出力に逆から電圧が入る
- **perf では、部品のピンへ来る線を胴の上にも重ねて引く** — USB-C のパッド・DIP の変換基板・
  電解コンデンサ・セラミックフィルタなど、胴がピンの穴を覆う部品でも**部品面の図でピンの真ん中から
  線が出る**のが見える。**線は他の部品の胴の下を通してよい** — くぐる線は胴の上に**透明度 50%** で
  重なり、行き先が追える (ピンへ来る線は濃いまま)。それでも胴の下を何本も通すと胴が読めなくなるので、
  空いた列があればそちらへ
- **perf の白以外の線は白い 1 px の縁取り** (白い線だけ基板に合わせた暗い縁)。基板の暗い緑の上でも線の形が立つ
- **perf のリード部品 (抵抗など、リードが 2 本の部品) のリードは配線と同じ太さ 4 と白い縁取り**で描く。リードと配線が同じ重みで
  読めるので、ピンのどの穴に線が来るかを図で追える
- **perf の部品面の図にも半田の玉が出る** (半田面と同じ穴。胴に覆われた穴は透明度 50% で胴の上に)。どこを半田付けするかが
  部品面の図だけで読める

- **perf / bread / copper は 1 つのフェンスに基板を何枚も持てる** (`sheets:`。描くのは 12 枚まで、勧めるのは 3 枚まで。circuit・計器の画面には無い)。
  一番外側には `title:` `sheets:` `links:` `board:` `style:` (copper は `f:` も) だけ書ける。**`parts:` `wires:` は枚の中** —
  外に書くと断られる。枚は `- name: 電源` で始め (名前は図の題にもなる。空白と `.` は不可)、中身は 1 枚の図と同じ書き方。
  枚をまたぐ導通は `links:` に **`枚の名前.ネットの名前`** を 2 つ以上並べる (`- 電源.GND LED.GND`。名前は `points:` の名前、
  ブレッドボードの電源レールなら `+t` `-t`。間違えると候補を並べて言う)。ネットリストの名前は `枚.ネット` になり、`links:` で併せたネットは
  そろった名前 (`GND`) になる。**links の線は図に描かれる** (穴から基板の外へ横に出し、図の左右の通り道を通す。基板を出た所に
  行き先の札 `→ LED.VCC`)。線の出る所は perf・bread では **`points:` で名前を付けた穴** (bread はレールも) なので、
  links に書く節点には `points:` で名前を付ける。色は末尾に書ける (`- a.SIG b.SIG yellow`)。書かなければ + は赤・GND は黒・他は灰色。
  部品の名前は図全体で 1 つ (重なるとエラー)。名前を書かない枚は `1枚め` `2枚め`。枚の題の末尾には `(N枚め)` が付く (`図01 LED 回路・電源 (1枚め)`)。**1 つの図は 3 枚まで** (4 枚以上はお知らせ。図を分ける)。
  本文から指すときは「図01 (2枚め)」か「図01 の電源の基板」と書く。**マップでは枚を 1 枚ずつ選んで掴む** (一覧に枚ごとの項目。links はマップに出ないので字で直す)。手本は各パッケージの
  `examples/12-sheets.md` (perf)・`16-sheets.md` (bread)・`09-sheets.md` (copper)
- **表に無い部品を足すときは、まず部品カード** (`*.part.yaml`。手引きは `packages/part-card/README.ja.md`)。
  型番でピンの名前が変わり、既にある姿 (`dipN` `sipN` `transistor/…` `device` `board`) で実物と同じ穴に挿さるならカード。
  穴の位置や胴の絵が部品ごとに違う物 (リレー・コネクタ・新しい記号) だけがコード。図 1 枚だけなら `type: device` の `pins:` で足りる
  (`type: dip8` `sip4` にも `pins:` を書ける。circuit は `at:` と `label:`、bread と perf は `holes:` と `value:`)。
  手元で試すなら `.tommie-fence/parts/`、公開側に足すなら `packages/fence-kit/parts/` に置いて `npm run cards` → `npm run rows` → 各フェンスの `npm run gallery`。
  `node <root>/packages/fence-check/dist/part-card.cjs check <カード>` で検め、`preview` で焼いた図を**データシートの端子図と 1 本ずつ見比べる**
  (並びが正しいかは機械では見られない)
  寸法 (`reach:` `reach-far:` `row-span:` `outline:` など) を書くときは
  [part-dimensions](../part-dimensions/SKILL.md) の順で資料を当たる (寸法も機械では見られない)

## 5. 返すとき

- どのフェンスで何を描いたか、check の結果 (読めない行 0、ネットリストの要点、
  残した ERC とその理由)、PNG で見て直した所を短く伝える
- 同じ回路の図が 2 つ以上あれば、図どうしのネットリストが一致したか (比べるときに除いた部品も) を伝える
- PNG と SVG は作業用のディレクトリに置いたままにし、リポジトリには足さない
  (`docs/out` と `examples/out` は `npm run docs` / `npm run examples` が作る)
- **教科書の .md を指すときは、`tommie-circuit-workbook` からの相対パスで示す**
  (例: `01-circuits/05-power-supplies/04-ldo-usb.md`)。「5-4」だけ、題名だけ、絶対パスにしない。
  題の番号を添えるのはよいが、パスは必ず書く

## 6. フェンスの 1 行目の名札

**どのフェンスにも、1 行目 (`title:` の前) に何の図かを示す名札のコメントを置く。**
GitHub はフェンスの言語名を出さないので、字の側でも何の図か分かるようにする。
名札は YAML のコメントなので、図には出ない。

````markdown
```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図1 分圧回路とテスターの当て方
parts:
```
````

- 形は `# <何の図か> (tommie-fence の <フェンス名> フェンス)`。**フェンス名はフェンスの開きに書いた綴りのまま**
  (` ```bread ` なら `bread`、` ```breadboard ` なら `breadboard`)
- 英語の文書では `# <What it is> (tommie-fence <fence name> fence)`
- 書き手のコメント (`# 上の赤いレール = +5V` など) は名札の下に置く。名札の行には他のことを書かない
- **名札を自動で書く道具がある所では、手で書かない・直さない**。教科書 (`tommie-circuit-workbook`) は
  `npm run figures` が書き、`check` が古さを言う。名札の形を正規表現で拾っているので、言い回しを変えない。
  道具の無い所 (メモ・README の図の元など) では、下の表のとおり手で書く
- ` ```plantuml ` には付けない (名の知れた言語なので)

| フェンス | 名札 (日本語) | 名札 (英語) |
| --- | --- | --- |
| `circuit` | 回路図 | Schematic |
| `bread` / `breadboard` | ブレッドボードの実体配線図 | Breadboard wiring diagram |
| `perf` / `perfboard` | ユニバーサル基板の実体配線図 | Perfboard wiring diagram |
| `copper` | 銅張り基板の寸法図 | Copper-clad board dimension drawing |
| `vna` | NanoVNA の画面 | NanoVNA screen |
| `scope` | オシロスコープの画面 | Oscilloscope screen |
| `spectrum` | スペクトラムアナライザの画面 | Spectrum analyzer screen |
| `graph` | グラフ | Graph |
| `logic` | ロジックアナライザの画面 | Logic analyzer screen |

表は教科書の `scripts/figures.mjs` の `LABELS` / `LABELS_EN` と同じ。片方を変えたら、もう片方も変える。

## 7. GitHub 用の画像 (教科書の本文)

GitHub はフェンスを図にしないので、教科書 (`tommie-circuit-workbook`) は図のフェンスの閉じの直後に、
同じ図の SVG (GitHub Pages) への画像の行を置く。

- **画像の行は `npm run figures` が書く。手で書かない・消さない。** フェンスを足す・動かしたら
  `npm run figures` を回す (`check` が古い行を言う)
- 画像の行は、図のフェンス (9 つと ` ```plantuml `) の直後の、**画像 1 枚だけの段落**。
  間に文を挟むと、次の畳みが効かず、図が 2 枚続けて出る
- **VS Code のプレビューでは、拡張がこの画像を「GitHub 用の画像: …」の閉じた開閉 (トグル) に畳む。**
  フェンスも図になるので、畳まないと同じ図が 2 枚並ぶ。見出しを押すと開き、見比べられる
- 設定 `tommieFence.preview.imageAfterFence` は `collapse` (既定。畳む) / `hide` (消す) / `show` (そのまま)。
  描くたびに読むので、変えても入れ直しは要らない
- ` ```plantuml ` は別の拡張 (jebbs.plantuml) が図にする。PlantUML 拡張は `fence` のトークンを
  `plantuml` に書き換えるので、拡張側は両方を畳む対象にしてある。**ソースを直しても入っている拡張は変わらない**
  — `./doBuild.sh` で作り直して入れ直し、ウィンドウを読み込み直す
- 畳まれない・二重に出るときは、拡張が古い (入れ直していない) か、画像の行がフェンスの直後にない

## 8. 用語 (返事・本文・メモに書く言葉)

フェンスの文法ではなく、**人に向けて書く文**の決まり。図の説明、教科書の本文、検討メモ、返事のどれでも守る。

| 書かない | 書く | 例 |
| --- | --- | --- |
| 板 (基板のこと) | **その物の名前** — ブレッドボード、ユニバーサル基板、銅張り基板、マイコンボード、FPGA ボード。総称が要るときは「基板」 | 「板に出す信号」→「ブレッドボードに出す信号」。「板を使わない題」→「基板を使わない題」 |
| 足 (ピンのこと) | **ピン** | 「足の名前」→「ピンの名前」。「8 本足」→「8 ピン」。「足の割り当て」→「ピンの割り当て」 |

- 抵抗やコンデンサの線は「リード」、チップ部品の両端は「端子」。これも「足」と書かない
- 「足す」「足りない」は動詞なので、置き換えに巻き込まない
- フェンスの docs (早見表・文法) と過去の文書には「板」「足」が残っている (早見表の節の名前「足」など)。
  **節や文書の名前を指すときはその名前のまま**書き、自分の文では上の表に従う
