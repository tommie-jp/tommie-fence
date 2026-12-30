# perf フェンス 早見表

**1 画面に収めた全形式。** LLM に書かせるときは、これをそのままプロンプトに貼る。
詳しい説明と図は [01-syntax.md](01-syntax.md)。フェンス名は `perf` (長い綴り `perfboard` も動く)。

## かたち

````text
```perf
title: 図01 …              # 任意。図の上に出る題
board: 25x15               # 必須。穴数 (列x行) か基板の名前 (akizuki-c) か実寸 (72x47mm)。マップでも書ける
points:                    # 任意。穴に名前を付ける (配線の端とネットの名前になる)
  VCC: a1
  GND: o1
style: light               # 任意。テーマ名 (light 既定 / dark / mono) か、下の「見た目」のマップ
lang: ja                   # 任意。図の中の固定の字 (部品表の見出しなど)。ja (既定) / en
view: U1.LED c12           # 任意。並べた物 (部品 U1・載った部品 U1.LED・ピン U1.3・穴 c12) を囲む矩形だけを 2 倍で描く。check は全体のまま
parts:                     # ID: 種類[/姿] 穴 … [向き] [値・型番] [末尾の語]
  R1: resistor c3 c7 330
  D1: led c9 c11 red
wires:                     # - 端 -- 端 [色]   端は 2 つだけ。つなぐ線は全部書く
  - VCC -- c3 red
  - c7 -- c9
  - c11 -- GND black
notes:                     # 任意。図に重ねる印と字
  - mark c3 red
```
````

最上位にはほかに `unused:` `shorted:` `expect:` (下の「検査」) と、`sheets:` `links:` (下の「複数の基板」) を書ける。
`board:` `points:` `parts:` `wires:` `notes:` などは 1 つにまとめる (2 回書くと断る)。

**全穴が独立している。** 部品を挿しただけでは何にもつながらず、導通は `wires:` の両端の穴にだけ生まれる。
ネットリストは書いた配線からだけ出て、つなぎ忘れは検査 (ERC) がお知らせで言う。

## bread フェンスから持ち込めない書き方

語彙 (部品の種類・姿・型番の表) は bread と同じだが、次は perf には無い (どれも断る)。

| bread の書き方 | perf では |
| --- | --- |
| `U1: dip8 e5 NE555` | `@` を書かない: `U1: dip8 e5 NE555` |
| `+t5` (レール) | レールは無い。電源も穴と配線で引く (`points:` で名前を付ける) |
| 迂回ヒント `[v-20]` | 無い。端どうしをまっすぐ結ぶ (経路探索は無い) |
| `l=` `cap=` `shift=`、穴に付けるピン名 `a5(B)` | 無い。ピンの名前は型番の表か、`dipN` `sipN` の `pins:` から出る |
| `parts-list: below` | 注釈の `- parts` |
| 注釈の `circle` `line`、語の `tiny` `solid` | 丸は `mark`。`line` は無い。字の大きさの語は `large` だけ |
| `dip28/wide` | 無い (`dipN` の姿は `socket` `sop` `tssop`) |
| 機器の `at: left` / `right` | `top` / `bottom` か番地 |
| `style:` の `text-size` `wire-width` など | `theme` `width` `debug` `stamp` `check` `labels` `back` だけ |

## 基板 (`board:`)

```text
board: 25x15            # 穴数。列x行 (上限 120x120)。大文字の X と空白も受ける (28 X 18)
board: akizuki-c        # 名前 (下の表)。短く c でも、実寸 72x47mm / 7.2x4.7cm でも同じ基板
board:                  # マップ。size: は必須 (スカラーと同じ綴り)
  size: akizuki-c
  silk: fence           # 番地の振り方。board (既定) / fence / alpha-rows / alpha-cols
  slots: on             # 短いほうの両端の銅箔。on / off (既定) か、その色
  color: blue           # 基板の色。green (既定) blue red black white yellow purple bare か "#RRGGBB"
  land: gold            # ランドの色。silver (既定) gold copper tin か "#RRGGBB"
  h: 1.6mm              # 基材の厚さ (既定 1.6mm)。単位 mm が要る
  material: CEM-3       # 基材。FR-4 (既定) CEM-3 CEM-1 FR-1 FR-2 FR-3 (ハイフンの無い FR4 は断る)
```

| 名前 | 穴数 (列x行) | 番地の振り方 (`silk: board` のとき) |
| --- | --- | --- |
| `akizuki-a` (`a`) | 55x40 | `alpha-rows` — 英字が行で**下から** (A が一番下の行) |
| `akizuki-b` (`b`) | 36x27 | 同上 |
| `akizuki-c` (`c`) | 25x15 | 同上 |
| `akizuki-d` (`d`) | 17x14 | 同上 |
| `5x7cm` | 18x24 | `fence` — 英字が行で上から、数字が列で左から |
| `7x9cm` | 26x31 | 同上 |
| `9x15cm` | 33x54 | 同上 |
| `10x15cm` | 36x55 | 同上 |
| `12x18cm` | 44x60 | 同上 |

- 汎用基板は横置きの綴りも書ける (`7x5cm` = 24x18)。横置きは `alpha-cols` — 英字が**列**、数字が行で下から。秋月の基板は寝かせない
- **名前には `cm` が要る** (`5x7` は 5 列 7 行の穴数)。`72x47` も穴数として読み、お知らせで言う
- `grid: 45x62` は名前の汎用基板の穴数を自分で数えた値に替える (`size: 12x18cm` と組で。秋月と穴数の基板には書けない)
- `board:` が無い・読めないときは既定の 25x15 で描いたうえで、エラーで言う

## 番地

| 形 | 意味 |
| --- | --- |
| `b3` | 穴。英字 + 数字。穴数で書いた基板は英字が行 (上から)、数字が列 (左から)。大文字でも可 |
| `aa1` | 26 行を超える行。`z` の次は `aa`、`ab` (表計算と同じ数え方) |
| `a0` `a-1` `-a1` `00` | 基板の外。列は `0` と負、行は `0` と `-a` `-b` …。出られるのは 4 つ先まで (列は `-3`、行は `-c` まで)。**穴は無い** (機器の置き場・注釈・銅箔) |
| `c0` `c26` | `slots: on` の銅箔 (25 列の基板なら 0 列と 26 列)。配線の端に書ける |
| `d3c3` | 交点の間 (`d3` から 0.2 行下・0.3 列右)。**注釈だけ** |
| `VCC` | `points:` で付けた名前 |
| `BAT.+` | 基板の外の機器のピン (配線の端・`unused:`・注釈の `text`) |

## 部品 (`parts:`)

| 形 | 書き方 | 例 |
| --- | --- | --- |
| 2 ピン | `ID: 種類 穴 穴 [値]` | `R1: resistor c3 c7 10k` |
| 3 ピン | `ID: 種類 穴 穴 穴 [値]` | `Q1: transistor f5 f6 f7 2SC1815` |
| 巻き物 | 穴を 4〜6 つ | `T1: transformer h3 h4 h5 h6` |
| USB | 穴をピンの名前の順に | `J1: usb-c/female a8 a9 a10 a11` |
| 端子台 | 穴を 1 つ飛ばしに | `J1: terminal2 a3 a5` |
| タクトスイッチ | `ID: button 穴` (左上のピン) | `SW1: button k3` |
| DIP | `ID: dipN 穴 [向き] [型番]` (胴の左上の穴) | `U1: dip8 e6 NE555` |
| SIP | `ID: sipN 穴 [向き] [型番] [基板の色]` (1 番ピンの穴) | `J1: sip4 c8 r90` |
| 表に無い IC のピンの名前 | マップ形式の `pins:` (下記) | |
| 名前つきの DIP 型 | `ID: 種類 穴 [向き]` (胴の左上の穴) | `K1: relay c3` |
| マイコンボード | `ID: 種類 穴 [r180] [use=…] [onboard=…] [led=…] [blink=…] [rgb=…]` | `MCU: pico2 e5` |
| 基板の外の機器・USB ケーブル | マップ形式 (下記) | |

- ID は英数字と `_` `-` で 32 字まで。同じ ID は 1 つだけ
- **1 つの穴に挿せるピンは 1 本。** 2 つの部品を同じ穴に書くと断る (隣の穴に挿して配線でつなぐ)
- DIP は切り欠きを左にして 1 番が**左下** (アンカーの 3 行下)。アンカーの穴には最後の番号のピンが挿さる (`dip8` なら 8 番)。2 列の間は 3 穴
- マイコンボードのピンの名前は bread と同じ表 (Pico は 2 列の間が 7 穴)
- 書く穴の数を超えた番地は断る (`resistor b3 b7 b9`)。この基板に載らない綴り (`NE555` `C102`) は型番・値として読む

### 種類

```text
2 ピン   resistor capacitor led diode inductor crystal buzzer
         photoresistor thermistor thermistor-ntc thermistor-ptc varistor
         zener schottky photodiode phototransistor varicap diac reed fuse lamp ferrite-bead sma
         speaker mic battery solar switch (a 接点) switch-nc (b 接点)
3 ピン   transistor potentiometer thyristor triac slide-switch regulator ic3
巻き物   transformer (4 ピン) transformer-ct (5 ピン。A1 A2 B1 CT B2 の順) transformer-ct2 (6 ピン。A1 ACT A2 B1 BCT B2)
USB      usb-a (穴は VBUS GND D+ D- の順に 2〜4 つ) usb-c (穴は GND D+ D- VBUS の順に 4 つ)
端子台    terminal2 terminal3 terminal4 (5.08 mm ピッチ。ピンは番号 J1.1 J1.2)
まとまり  button button-nc dipN (4〜40 の偶数) sipN (2〜40)
ボード    pico pico-w pico2 pico2-w tang-nano-9k tang-nano-20k
          arduino-nano esp32-devkitc esp32-s3-devkitc-1 (この 3 つは USB が 1 番と反対の端)
名前つき  relay photocoupler photocoupler6 seg7 seg7x4 dip-switch4 dip-switch8
基板の外  device (マップ形式)
```

### 姿 (`種類/姿`)

書かなければ既定の姿。**直付け**は面実装をこの基板に直に半田付けする姿 (perf だけ)。

| 種類 | 姿 |
| --- | --- |
| `resistor` | `quarter` `half` / 直付け `1608` `2012` `3216` |
| `capacitor` | `ceramic` `film` `electrolytic` `tantalum` `trimmer` / 直付け `1608` `2012` `3216` |
| `led` | `3mm` `5mm` / 直付け `1608` `2012` |
| `phototransistor` | `3mm` `5mm` |
| `diode` `zener` `schottky` | `do35` `do41` / 直付け `sod123` `sod323` `do214ac` |
| `inductor` | `axial` `radial` `toroid` |
| `transformer` `transformer-ct` `transformer-ct2` | `toroid` |
| `crystal` | `hc49` `cylinder` |
| `potentiometer` | `trimmer` `knob` |
| `transistor` | `to92` `to220` / 変換基板 `sot23-dip` `sot346-dip` `sot89-dip` / 直付け `sot23` `sot346` |
| `regulator` | `to92` `to220` / 変換基板 `sot23-dip` `sot89-dip` / 直付け `sot23` |
| `thyristor` `triac` `ic3` | `to92` `to220` |
| `sma` | `male` `female` (縦置き) `male-edge` `female-edge` (基板の縁に横置き) |
| `usb-a` `usb-c` | `male` `female` (既定は `female`) |
| `dipN` | `socket` (IC ソケット) / 変換基板 `sop` `tssop` |
| `relay` | `g5v-2` |
| `photocoupler` | `pc817` |
| `photocoupler6` | `4n35` |
| `seg7` | `5161as` |
| `seg7x4` | `osl40562` |
| `dip-switch4` `dip-switch8` | `slide` |

- 直付けの置き方: チップと SOD は隣の穴、`do214ac` は 2 穴離す、SOT は三角 (`Q1: transistor/sot346 d5 d6 c6` — 1 番・2 番を隣の穴、3 番を次の行)
- `capacitor/trimmer` は間に 1 穴空ける (`TC1: capacitor/trimmer k3 k5 50p`)
- 縁の SMA は中心導体と凹の先端 (`J1: sma/female-edge c1 d0`。先端は片方だけでよい)
- 別名は受けない (`s-mini` → `sot346`、`0805` → `2012`)

### 略記 (読んだ直後に正式名へ畳む)

人が打つための短い綴り。AI に書かせるときは正式名で書く。

```text
r=resistor  c=capacitor  l=inductor  d=diode  q=transistor  tr=transistor
ec=capacitor/electrolytic  ecap=capacitor/electrolytic  pot=potentiometer  reg=regulator
ldr=photoresistor  ntc=thermistor-ntc  ptc=thermistor-ptc  xtal=crystal  scr=thyristor  btn=button
```

### 向き

`r90` `r180` `r270` (時計回り) と `mirror` (左右反転)。**穴のすぐ後ろ**に書く (`U2: dip8 e20 r90 NE555`)。

- 書けるのはアンカー 1 つで置く形だけ。2 ピン・3 ピンの向きは穴の順そのものなので、書くと断る
- `mirror` は `sipN` だけ (`J1: sip4 k10 r90 mirror`)。マイコンボードは `r180` だけ
- アンカーの穴は動かない。回した先のピンが基板の穴から出ると断る

### 値と末尾の語

| 書くもの | 形 | 例 |
| --- | --- | --- |
| 抵抗の値 | 素の数は Ω。許容差 (既定 ±1%)・温度係数を後ろに | `330` `4.7k` `1M` `10k 5%` `10k 1% 50ppm` `0` (`4k7` も同じに読む) |
| C・L の値 | **接頭辞が要る** (`47` は断る) | `100n` `47p` `10u` / `100u` `10m` |
| LED の色 | 値を色として読む | `red` `green` `blue` `yellow` `white` `orange` `ir` |
| トロイダルの値 | 型番 + 巻数 (L の目安が `[情報]` で出る) | `FT37-43 10t:20t` `T37-2 10t` |
| 定格・想定値 | LED に `i=` `vf=`、コンデンサに `v=`。単位が要る | `D1: led b16 b18 red i=3mA vf=2.0V` |
| 基板の色 | 基板のある部品 (キット・モジュール・変換基板・USB) の行末 | `J1: sip8 f16 r90 105404 blue` |
| 使う機能 | Pico シリーズだけ。`use=ピン:機能` | `MCU: pico2 e5 use=GP0:UART0_TX,ADC1` |
| 載った部品 | Tang Nano だけ。描く物を選ぶ (`none` で無し) | `U1: tang-nano-9k e5 onboard=TF` |
| LED の状態 | Tang Nano だけ。点灯・点滅の番号 (`led=none` で全部消灯) | `U2: tang-nano-20k r5 led=0,4 blink=2,3` |
| RGB LED の色 | Tang Nano 20K だけ。色の名前 (`red` `green` `blue` `yellow` `cyan` `magenta` `white` `orange`)・`#rrggbb`・`off`。色あいだけを描き、色は凡例に字で出る | `U2: tang-nano-20k r5 rgb=red` |

基板の色の語彙は `board: color:` と同じ (`bare` は除く)。`#RRGGBB` は行ごと引用する (`J2: "sip5 b3 KY-040 #2c5fa8"`)。

### 型番とピンの名前

- **`dipN` / `sipN` の型番が表にあれば、ピンに名前が付く** (`U1: dip8 e6 NE555` → ネットリストは `U1.TRIG`)。
  表に無い型番は番号だけで描き、お知らせで言う。表は 01-syntax の「DIP のピンの名前」
- **3 ピンは型番が表にあれば、書いた穴の順に表の名前で呼ぶ** (`Q1: transistor f5 f6 f7 2SC1815` → `Q1.E` `Q1.C` `Q1.B`。
  穴は印字面を手前、ピンを下にして左から)。表は 01-syntax の「3 ピンのトランジスタ・FET・レギュレータの穴の順」。
  直付けの `transistor/sot23` は SOT-23 の型番 (`2N7002` `BSS84`) だけ名前が付く (穴は端子の番号の順)。変換基板 (`sot23-dip` など) は番号
- 名前つきの DIP 型のピン (`K1.COM1` など) は 01-syntax の「ピンに名前のある DIP 型」
- 型番の無い部品のピンは番号 (`R1.1` `R1.2`。書いた穴の順)。タクトスイッチは `SW1.1`・`SW1.2` と `SW1.3`・`SW1.4` が押す前からつながっている
- **ピンの名前が出るのはネットリスト・ERC・`unused:`。** 配線の端にも同じ名前で書ける

### 表に無い IC のピンの名前 (マップ形式の `pins:`)

```yaml
parts:
  U1:
    type: dip8         # dipN か sipN だけ
    holes: [c3]        # 1 行の形と同じ穴を 1 つ
    value: XYZ123
    pins: [OUT, IN-, IN+, GND, NC, NC, EN, VCC]   # 1 番から順に、ピンの数ちょうど
```

- 書ける項目は `type` `holes` `value` `pins` `turn` `color`。配線は `U1.EN` でも `U1.7` でも指せる
- `NC` は `dipN` だけ何本でも書ける (番号で呼ぶ)。働きの分からないピンは自分の番号を書く

### 基板の外の機器 (マップ形式)

```yaml
parts:
  BAT:
    type: device       # 必ず書く
    at: top            # top (既定) / bottom の帯に並べるか、基板の外の番地 (-c3、n5)
    label: 電池 3V      # 箱に出る字。既定は ID (model: があれば型番か正式名称)
    pins: + -          # 空白区切り (YAML の並び [W1, GND] でも可)
  M1:
    type: device
    model: NRF24L01+   # 型番の表からピンが出る。pins: を足せば使うピンだけ
```

- 書けるキーは `type` `at` `label` `model` `pins` `size` (`size:` は `model: RPI-DEBUG-PROBE` だけ。`large` / `medium` 既定 / `small`)
- `at:` に番地を書くと箱の左上がそこに来て、ピンは穴の列に並ぶ。基板の上に置くなら `-b` 行より上
- 配線からは `BAT.+`。機器への線も基板の穴まで引く。機器どうしを結ぶ線は図に出ない
- 型番の表は 01-syntax の「型番で書く」。表に無いピンの名前を `pins:` に書くと断る

### USB ケーブル (マップ形式)

```yaml
parts:
  MCU: pico2 e5
  W1:
    type: usb-cable
    from: MCU.USB      # 必須。マイコンボードか、帯に並べた RPI-DEBUG-PROBE の口
    plug: usb-a        # 向こうの端。usb-c (既定) / usb-a / micro-b / mini-b
    size: small        # large / medium (既定) / small。ほかに label:
```

## 配線 (`wires:`)

```yaml
wires:
  - VCC -- c3 red              # 端は穴・points の名前・部品のピン・機器のピン
  - U1.OUT -- R1.1 yellow      # 部品のピンは名前か番号 (そのピンの穴へ引く)
  - c7 -- c9 -- h9 red         # つないで書く (区間ごとの線に開かれる。色は全部に掛かる)
  - c7 -- h7                   # 色を書かなければ基板の色に合わせて選ぶ
  - "h7 -- h1 #ff8800"         # #RRGGBB は行ごと引用する
  - h1 -- BAT.- black
```

色: `red black white gray` (`grey` も可) `orange yellow green blue purple brown pink`、`#RRGGBB` / `#RGB`

- **2 つの穴をまっすぐ結ぶ。** 書いたとおりに描く。途中で交差する線は半円で跨ぐ (導通しない)
- 部品のピンの名前は、ネットリストに出る物と同じ (`U1.TRIG` = `U1.2`)。LED などは `D1.A` `D1.K` でも書ける。
  **ピンで書けば、DIP の穴を数えなくてよく、部品を動かしても線が付いて行く**

## 意図したつながり (`nets:`)

```yaml
nets:                     # 任意。図には出ない
  out: [U1.OUT, R3.1]
  GND: [D1.K, U1.GND]
```

- **つながるはずのピンを書いておくと、図のつながりと違う所をエラーで言う** (つながっていないピン、余分につながっているピン)
- ピンはネットリストに出る名前か番号で書く (LED などは `D1.A` `D1.K` でも)。ネットの名前は呼び名で、何でもよい
- 書かなかったネットは見ない。**間違えると困る所 (電源・GND・出口) だけ書けばよい**。抵抗など向きの無い部品は、両端が逆でも合うと読む
- 同じ `nets:` を、回路図・ブレッドボード・ユニバーサル基板の図に写せる (同じ回路かを 1 枚ずつ確かめられる)

## 穴の名前 (`points:`)

`名前: 番地`。配線の端に書け、ネットの名前になる。**名前を付けた穴は「基板の外へ出る所」**として扱い、
そこで終わる線は行き止まりと言われない。使わないピンを黙らせる目的には使わない (`unused:`)。

**番地の形の名前は付けられない** (`V5` `P1` `OUT-1`)。`+` と `.` も使えない (`+5V`)。`VCC` `GND` `VIN` `5V` `3V3` は可。

## 注釈 (`notes:`)

```yaml
notes:
  - mark c3 red                        # 穴を囲む丸
  - box b2 d8 blue                     # 2 つの番地を対角にした枠
  - arrow f4 c5                        # 1 つ目から 2 つ目への指し棒
  - text f6: ここから電源               # 字は : の後ろ
  - text h2 red large bold right: IN 5V
  - text f6 blue r90: 縦に書く
  - text h8: "R1: 10k"                 # 字にコロンと空白の並びがあれば引用する
  - text i2: 1 行目\n2 行目
  - text PROBE.TX red: 機器のピンのそば  # 帯に並べた機器のピンも指せる
  - source                             # フェンスの中身を図の下に書き出す
  - parts                              # 部品表を図の下に出す
```

| 印 | 番地 | 後ろに書ける語 |
| --- | --- | --- |
| `mark` | 1 つ | 色 |
| `box` `arrow` | 2 つ | 色 |
| `text` | 1 つ | 色、向き `r90` `r180` `r270` `mirror`、`large` `bold`、置き場 `left` `right` `center` (順不同) |
| `source` `parts` | 書かない | 色 |

- 色は配線と同じ語彙。`text` の `mirror` は字を裏返さず、穴の反対側へ移す。置き場は向きと一緒に書けない
- `large` か `bold` の字は透かさず白い縁になる。字は 120 字・8 行まで
- `text` は基板の外 (`-a1`) と交点の間 (`d3c3`) にも置ける
- `source` と `parts` は 1 つずつ (2 つめは描かず、お知らせで言う)

## 見た目 (`style:`)

```yaml
style:
  theme: mono          # light (既定) / dark / mono。名前だけなら style: dark
  width: 720           # 図の幅。120〜4000
  debug: off           # on (既定) / off。お知らせを帯に出すか (読めなかった行は伏せない)
  stamp: on            # on (既定) / off。右下に版を刻むか
  check: off           # on (既定) / off。ERC と当たり判定を掛けるか
  back: on             # on / off (既定)。半田面 (裏返した基板) も描くか
  labels:
    case: lower        # 行と列の名前の英字。upper (既定) / lower
    sides: left top    # 名前を出す辺。left right top bottom を空白で並べる (既定 left top)。all / none
```

基板と配線の色は `style:` ではなく `board:` と `wires:` に書く。`mono` は配線と部品の色を線の型と網に移し、凡例を出す。

## 複数の基板 (`sheets:` / `links:`)

```yaml
title: 図01 LED 回路          # 各枚の題の頭に付く
board: 12x6                 # 枚が書かなかったときの既定 (style: も同じ)
sheets:
  - name: 電源               # 枚の名前 (空白と . は不可)。書かなければ 1枚め 2枚め
    points:
      VCC: a1
      GND: f1
    parts:
      BAT:
        type: device
        pins: + -
    wires:
      - BAT.+ -- VCC red
      - BAT.- -- GND black
  - name: LED                # 枚の中の書き方は 1 枚の図と同じ
    points:
      VCC: a1
      GND: f1
    parts:
      R1: resistor b3 b7 330
      D1: led b9 b11 red
    wires:
      - VCC -- b3 red
      - b7 -- b9
      - b11 -- GND black
# 枚をまたぐ導通。枚の名前.ネットの名前 を 2 つ以上。末尾に色
links:
  - 電源.VCC LED.VCC
  - 電源.GND LED.GND black
```

- 一番外側に書けるのは `title:` `sheets:` `links:` `board:` `style:` `expect:` `lang:` だけ。`parts:` `wires:` などは枚の中
- `links:` の相手は、その枚の `points:` の名前か、ネットの名前 (`N1` など)。配線の届いていない名前は指せない。
  枚の間の線を描くのは `points:` の名前だけ (`N1` は導通だけ併せ、穴が決まらないとお知らせで言う)
- ネットリストの名前は `枚の名前.ネットの名前` (`LED.N1`)。`links:` で併せたネットは、名前がそろっていればその名前 (`VCC`)
- ID は図全体で 1 つ。1 つの図は 3 枚までを勧める (4 枚からお知らせ)

## 検査 (ERC) と `unused:` `shorted:` `expect:`

読めた図には検査が掛かり、**お知らせ**で言う (図は出る)。読めなかった行があるうちは掛けず、そのことを言う。

| お知らせ (文の一部) | 直し方 |
| --- | --- |
| `どこにもつながっていません` | ピンの穴へ配線を引く。わざと使わないピンは `unused:` |
| `全部同じネットに来ています (配線で短絡しています)` | 部品をまたいだ線を外す。わざとなら `shorted:` |
| `部品のピンを 1 つもつないでいません` | どのピンにも届いていない線。番地を直す |
| `で行き止まりです` | 片方の端に何も無い線。穴を数え直す。外へ出す線なら `points:` で名前を付ける |
| `胴が重なっています` / `ピンの間隔が狭すぎます` | 置き場所を変える。軸物 (抵抗など) は隣の穴に入らない |

```yaml
unused: [J1.D+, J1.D-]     # 部品の名前.ピンの名前。機器のピンも可。- J1.D+ と 1 行ずつでもよい
shorted: [J2]              # 部品の名前 (ピンではない)
expect:
  - match: どこにもつながっていません    # お知らせの文の一部 (部分一致)
    why: 見本としてわざと配線を書かなかった  # 必須
```

- `unused:` に書いたピンが無い・実はつながっている、`shorted:` に書いた部品が短絡していない、当たらない `expect:` は、どれも言われる
- `expect:` で承知したお知らせは `[想定どおり: 理由] …` と出る。エラーには効かない
- `style: check: off` は検査そのものを掛けない (一部だけ描いた図に)。わざと壊した見本は `expect:` で承知する

## 落とし穴

- **`#` で始まる色は引用する。** `- a1 -- b2 #ff8800` は `#` から先が YAML のコメントになり、**色が消える** (お知らせで言う)。
  行ごと `"…"` で囲む。`board:` の色は値を囲む (`color: "#2b3038"`。囲まないと断る)
- **秋月の基板は英字が下から。** `akizuki-c` の `a1` は左下の穴。上から数えたければ `silk: fence`
- **`text` の字は `:` の後ろ。** `- text c3 "R1: …"` は「知らない語」と言われる
- **機器のピンの `-` は YAML の並びに裸で書けない** (`pins: [+, -]` は構文エラー)。`pins: + -` と書く
- **値の数には単位を付ける。** 素の数でよいのは抵抗 (`330` = 330Ω) だけ。読めない抵抗値 (`10k 3%`) は断る
- **軸物 (`resistor` `diode` `zener` `schottky` `inductor` `fuse` `ferrite-bead`) は隣の穴に挿せない。**
  `resistor f3 f4` は「ピンの間隔が狭すぎます」と言われる
- **向き (`r180` `r270` `mirror`) を書くと、ピンはアンカーから左や上へ伸びる。** 縁の近くでは基板から出て断る
- 基板の外へ出られるのは 4 つ先まで (12 列の基板なら `a-3`〜`a16`)
- **`sheets:` `links:` `expect:` の行の後ろにコメントを続けない。** `links:   # …` は「次の行から…書きます」と断る。
  コメントは別の行に書く (`parts:` `wires:` `notes:` の行と、並びの 1 行ずつの後ろには書ける)

## 上限

基板 120x120、部品 200 個、配線 500 本、`points:` 100 個、`unused:` 200 個、`shorted:` 50 個、
機器 1 つのピン 64 本 (名前は 24 字)、注釈 200 個、ID 32 字、値・題 60 字。

## 直し方

読めなかった行は、行番号・行の中身・綴りの下の印つきで返る。

```text
perf: 4 行目: 知らない部品の種類です: resistr (resistor / capacitor / led / diode / inductor / crystal / dipN / sipN など)
      R1: resistr b3 b7 10k
          ^^^^^^^
```

`perfboard-fence check <ファイル>` で、図を書かずに検証とネットリストだけ出せる
(読めない行があれば終了コードは 1)。まずネットリストを回路図と突き合わせ、図は最後に見る。
