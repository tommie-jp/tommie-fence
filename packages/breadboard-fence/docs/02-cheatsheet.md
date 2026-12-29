# bread フェンス 早見表

**1 画面に収めた全形式。** LLM に書かせるときは、これをそのままプロンプトに貼る。
詳しい説明と図は [01-syntax.md](01-syntax.md)。

## かたち

````text
```bread
title: 図01 …          # 任意。図の左上に載る 1 行
points:                # 任意。番地に名前を付ける
  vin: a5
board: half            # mini (17 列) / half (30 列、既定) / full (63 列)。継ぐなら size: と stack: 2 のマップ
style: dark            # テーマ名か、下の表のマップ
parts-list: below      # below (既定) / none
view: U1.LED c12       # 任意。並べた物 (部品 U1・載った部品 U1.LED・ピン U1.IO15・穴 c12) を囲む矩形だけを 2 倍で描く。check は全体のまま
lang: ja               # 図の中の固定の字 (部品リストの見出しなど)。ja (既定) / en
parts:                 # ID: 種類 番地 … [値 か l=ラベル] [cap=側[:横,縦]] [shift=向き]
  R1: resistor a5 a10 10k
wires:                 # - 端点 -- 端点 [-- 端点 …] [色] [迂回ヒント]
  - +t5 -- a5 red
notes:                 # 任意。図に重ねる印と字
  - circle R1
```
````

## 番地

| 形 | 意味 |
| --- | --- |
| `a5` … `j30` | 穴。行 `a`〜`e` が上ブロック、`f`〜`j` が下ブロック。大小どちらでも可 |
| `2:a5` `2:+t5` | 継いだ基板 (`board: stack: 2`) の 2 枚めの穴とレール。頭の無い番地は 1 枚め。導通は枚ごとに別 |
| `+t5` `-t5` `-b5` `+b5` | レール。極性 + 上下 + 列 |
| `U1.7` `AD2.V+` | ピン参照 (配線の端点にだけ書ける) |
| `vin` | `points:` で付けた名前 |

**同じ列の穴は導通している** (a5〜e5 が 1 つのネット、f5〜j5 が別のネット)。

## 部品

| 形 | 書き方 | 例 |
| --- | --- | --- |
| 2 ピン | `ID: 種類 穴 穴 [値]` | `R1: resistor a5 a10 10k` |
| 3 ピン | `ID: 種類 穴 穴 穴 [値]` | `Q1: transistor h9(B) h10(C) h11(E) 2SC1815` |
| タクトスイッチ | `ID: button 穴` | `SW1: button e5` |
| DIP / ヘッダ | `ID: dipN 穴 [r180] [型番]` | `U1: dip8 e5 NE555` |
| 幅広 DIP (0.6 インチ) | `ID: dipN/wide 穴 [r180] [型番]` | `U1: dip28/wide d10 62256` |
| マイコンボード | `ID: 種類 穴 [r180] [use=…] [onboard=…] [led=…] [blink=…] [rgb=…]` | `MCU: pico2 h5`、`U1: tang-nano-9k b5 onboard=TF` (載った部品のどれを描くか。書かなければ表の物だけ)、`U1: tang-nano-20k b5 led=0,4 blink=2,3` (点灯・点滅する LED の番号。信号の 0 / 1 ではない。ほかは消灯、全部消灯は `led=none`)、`U1: tang-nano-20k b5 rgb=red` (20K の RGB LED の色。名前は `red` `green` `blue` `yellow` `cyan` `magenta` `white` `orange`、ほかは `rgb=#ff8000`、消灯は `rgb=off`。色あいだけを描き、色は凡例に字で出る) |
| 名前つきの DIP 型 | `ID: 種類 穴 [r180]` | `K1: relay f10` |
| ボード外の機器 | マップ形式 (下記) | |

穴にピン名を付けるときは `a5(A)`。付けなければ左から `1` `2` `3`。

**LED の色は値に書く** (`D1: led b12(A) b13(K) red`)。玉の色になる。綴りは `red` `green` `blue` `yellow` `white` `orange`、
赤外 LED は `ir` (透明な胴)。下の「基板の色」とは別の物で、LED に書いても断られない。

**基板のある部品 (キット・モジュール・変換基板・USB) は末尾に基板の色**を書ける
(`J1: sip8 a10 105404 blue`)。語彙は `board: color:` と同じ (`green` `blue` `red` `black` `white` `yellow` `purple`、`#RRGGBB` は引用で)。
基板の無い部品に書いたら断る (LED の値の色は別。上の段落)。詳しくは 01-syntax の「部品の基板の色」。

**穴の前の `@` (`U1: dip8 @ e5 NE555`) は古い綴り。** 今も読むが、書かなくてよい (回路図・ユニバーサル基板と同じ形)。

**向きの語 `r180` はアンカー 1 つで置く形だけ**に書ける (1 番ピンが反対の端へ移る)。
ピンを並べて書く部品の向きは穴の順そのもの。`r90` / `r270` は溝をまたぐので書けず、
DIP・マイコンボードは実物を上から見た並び (切り欠きを左にして 1 番が左下)。
アンカーは胴の左端の列で、溝の上下どちらの行に書いても同じ。裏返し (`mirror`) は無い。

**幅広 DIP (`dipN/wide`、24・28・32・40 ピン) はピンの行が 6 ピッチ (0.6 インチ) 離れる。**
行の組は b↔f・c↔g・d↔h・e↔i (おすすめは d↔h)。胴はピンの行のあいだを覆い、
d↔h なら e・f・g 行が胴の下。空くのは d の上の a〜c と h の下の i・j。
`dip16/wide` のようにほかの大きさは書けない。

### 種類

```text
2 ピン   resistor capacitor led diode buzzer crystal inductor
         photoresistor thermistor thermistor-ntc thermistor-ptc varistor
         zener schottky photodiode phototransistor varicap diac reed fuse lamp ferrite-bead sma
         speaker mic battery solar switch switch-nc
3 ピン   transistor potentiometer slide-switch thyristor triac regulator ic3
巻き物   transformer (4 ピン) transformer-ct (5 ピン。A1 A2 B1 CT B2 の順に穴を書く) transformer-ct2 (6 ピン。A1 ACT A2 B1 BCT B2)
USB      usb-a (穴は VBUS GND D+ D- の順に 2 つから) usb-c (穴は GND D+ D- VBUS の順に 4 つ)
端子台    terminal2 terminal3 terminal4 (ねじ止め。5.08 mm ピッチなので穴は 1 つ飛ばし: J1: terminal2 a10 a12)
まとまり  button button-nc dipN (4〜40 の偶数) sipN (2〜40)
ボード    pico pico-w pico2 pico2-w tang-nano-9k (FPGA。列の間が 9 ピッチ: a↔h b↔i c↔j)
          tang-nano-20k (FPGA。列の間が 8 ピッチ: b↔h など。スピーカーのパッドは線の端だけ: U1.SPEAKER_P U1.SPEAKER_N)
          arduino-nano (6 ピッチ: d↔h など) esp32-s3-devkitc-1 (9 ピッチ: b↔i など) esp32-devkitc (10 ピッチ: a↔i b↔j)。この 3 つは USB が 1 番と反対の端
          Pico の SWD のパッドは線の端だけ: - PROBE.SC -- MCU.SWCLK (SWCLK SWGND SWDIO)
ケーブル  usb-cable (from: MCU.USB、plug: usb-c / usb-a / micro-b / mini-b) hdmi-cable (from: U1.HDMI。Tang Nano 9K・20K の HDMI の口)
名前つき  relay photocoupler photocoupler6 seg7 seg7x4 dip-switch4 dip-switch8 (DIP 型。ピンは名前でも番号でも。K1.COM1 = K1.4)
ボード外  device
```

### 姿 (`種類/姿`)

```text
capacitor/ceramic  capacitor/film  capacitor/electrolytic  capacitor/tantalum
capacitor/trimmer  (トリマコンデンサ。値は最大容量。同じ行で間に 1 列空けて 2 列離す: TC1: capacitor/trimmer a5 a7 50p)
led/3mm  led/5mm  phototransistor/3mm  phototransistor/5mm
transistor/to92  transistor/to220  thyristor/…  triac/…  regulator/…  ic3/…
transistor/sot23-dip  transistor/sot346-dip (S-Mini)  transistor/sot89-dip  (regulator/…)
dip8/sop  dip8/tssop  (dipN の姿。DIP 化した変換基板)
dip24/wide  dip28/wide  dip32/wide  dip40/wide  (600 mil 幅。ピンの行は d↔h など 6 ピッチ離れた組。下記)
relay/g5v-2  photocoupler/pc817  photocoupler6/4n35  seg7/5161as  seg7x4/osl40562  (品名。書かなければこれ)
sma/male  sma/female  usb-a/male  usb-a/female  usb-c/male  usb-c/female
crystal/hc49  crystal/cylinder
resistor/quarter  resistor/half        diode/do35  diode/do41  (zener/…  schottky/…)
inductor/axial  inductor/radial  inductor/toroid        potentiometer/trimmer  potentiometer/knob
transformer/toroid  transformer-ct/toroid  transformer-ct2/toroid  (トロイダルコア。値は型番 FT37-43 FT37-61 T37-2 T50-2 + 巻数: `FT37-43 10t` `FT37-43 10t:20t`。L の目安がお知らせで出る)
```

### 略記 (読んだ直後に正式名へ畳む)

人が打つための短い綴り。AI に書かせるときは正式名で書く。

```text
r=resistor  c=capacitor  l=inductor  d=diode  ec=ecap=capacitor/electrolytic
pot=potentiometer  ldr=photoresistor  ntc=thermistor-ntc  ptc=thermistor-ptc
xtal=crystal  scr=thyristor  btn=pushbutton=button
```

### ボード外の機器 (マップ形式)

```yaml
parts:
  AD2:
    type: device
    at: top            # top (既定) / bottom / left / right (左右は箱の機器だけ)
    label: Analog Discovery 2
    pins: [W1, GND]
```

`label` は機種名 (`Analog Discovery 2` / `Analog Discovery 3` など)。AD3 の例は
`examples/10-bh-ad3.md` (`pins: [V+, V-, GND, W1, 1+, 1-, 2+, 2-]`、AD2 の `10-bh-ad2.md` と同じ回路)。

**表に無い IC のピンの名前は、マップ形式の `pins:` で書く** (`type: dip8` `holes: [e5]` `pins: [OUT, IN-, IN+, GND, NC, NC, EN, VCC]`。
1 番から順に、ピンの数ちょうど。`sipN` も同じ)。

マップ形式で書けるキーは `type` `at` `label` `value` `model` `pins` `holes` `turn` `color` の 9 つ。
**機器は `model:` に型番を書くとピンの名前が表から出る** (`model: NRF24L01+`。`pins:` を書けば使うピンだけ、表に無い名前は断る)。表は文法リファレンスの「型番で書く」。

### DIP のピンの名前

型番 (`U1: dip8 e5 NE555`) が下の表にあれば、胴に番号 (縁) と名前 (胴の外、ピンの向こう側) が出る。
型番の綴りは完全一致 (大文字小文字は問わない)。配線は名前でも番号でも指せ (`U1.TRIG` = `U1.2`)、
ネットリストは名前。2 本以上に刷られた名前 (`NC` `GROUND`) は番号で呼ぶ。表に無い型番は番号だけで、お知らせが出る。

**表に無い型番は、部品カードで足せる** — コードを書かずに `.tommie-fence/parts/型番.part.yaml` を置く
(書き方は [part-card](../../part-card/README.ja.md))。図 1 枚だけなら、カードを書かずに、マップ形式の `pins:` で名前を書ける (`type: dip8` `sip4` と機器の `type: device`)。

<!-- part-rows:chips begin `npm run rows` が書き出す。手で直さない (52 の docs/160) -->

| 型番 (別名) | 種類 | ピンの名前 (1 番から) |
| --- | --- | --- |
| `3SK291` | `dip4` | `G1` `G2` `D` `S` (SMQ の 1〜4 番。基板が番号を変えていれば `pins:` で名前を書く。1 列の変換基板なら `sip4`。面実装しか無いので、実体配線図は緑の変換基板に実寸の胴 (2.9 mm 角、印字 `U.F`) を載せた姿で描く。回路図の記号は `nmos-dg` で、`dip4` には書かない) |
| `6116` (`IDT6116SA` `IDT6116LA` `HM6116` …) | `dip24/wide` | `A7` `A6` `A5` `A4` `A3` `A2` `A1` `A0` `IO0` `IO1` `IO2` `GND` `IO3` `IO4` `IO5` `IO6` `IO7` `CS` `A10` `OE` `WE` `A9` `A8` `VCC` (`CS` `OE` `WE` は上に線。印字の `I/O` は `IO`) |
| `62256` (`AS6C62256` `AS6C62256-55PCN` `AS6C62256-55PIN` …) | `dip28/wide` | `A14` `A12` `A7` `A6` `A5` `A4` `A3` `A2` `A1` `A0` `DQ0` `DQ1` `DQ2` `VSS` `DQ3` `DQ4` `DQ5` `DQ6` `DQ7` `CE` `A10` `OE` `A11` `A9` `A8` `A13` `WE` `VCC` (`CE` `OE` `WE` は上に線) |
| `74HC00` (`SN74HC00` `SN74HC00N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` |
| `74HC02` (`SN74HC02` `SN74HC02N`) | `dip14` | `1Y` `1A` `1B` `2Y` `2A` `2B` `GND` `3A` `3B` `3Y` `4A` `4B` `4Y` `VCC` (NOR は Y が A・B より前) |
| `74HC04` (`SN74HC04` `SN74HC04N`) | `dip14` | `1A` `1Y` `2A` `2Y` `3A` `3Y` `GND` `4Y` `4A` `5Y` `5A` `6Y` `6A` `VCC` |
| `74HC08` (`SN74HC08` `SN74HC08N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` |
| `74HC10` (`SN74HC10` `SN74HC10N`) | `dip14` | `1A` `1B` `2A` `2B` `2C` `2Y` `GND` `3Y` `3A` `3B` `3C` `1Y` `1C` `VCC` (1 回路目の `1C` `1Y` は 13・12 番に離れて出る) |
| `74HC11` (`SN74HC11` `SN74HC11N`) | `dip14` | `1A` `1B` `2A` `2B` `2C` `2Y` `GND` `3Y` `3A` `3B` `3C` `1Y` `1C` `VCC` (並びは 74HC10 と同じ) |
| `74HC112` (`SN74HC112` `SN74HC112N`) | `dip16` | `1CLK` `1K` `1J` `1PRE` `1Q` `/1Q` `/2Q` `GND` `2Q` `2PRE` `2J` `2K` `2CLK` `2CLR` `1CLR` `VCC` (`CLK` `PRE` `CLR` は上に線 (CLK は立ち下がりで動く)。`/Q` は Q の上に線) |
| `74HC123` (`CD74HC123` `CD74HC123E`) | `dip16` | `1A` `1B` `1R` `/1Q` `2Q` `2CX` `2RXCX` `GND` `2A` `2B` `2R` `/2Q` `1Q` `1CX` `1RXCX` `VCC` (`A` `R` は上に線。`/Q` は Q の上に線。`R` はリセット、`CX` `RXCX` は外付けの C と R) |
| `74HC125` (`SN74HC125` `SN74HC125N`) | `dip14` | `1OE` `1A` `1Y` `2OE` `2A` `2Y` `GND` `3Y` `3A` `3OE` `4Y` `4A` `4OE` `VCC` (`OE` は上に線) |
| `74HC126` (`SN74HC126` `SN74HC126N`) | `dip14` | `1OE` `1A` `1Y` `2OE` `2A` `2Y` `GND` `3Y` `3A` `3OE` `4Y` `4A` `4OE` `VCC` (並びは 74HC125 と同じ。`OE` の極性だけ違う) |
| `74HC132` (`SN74HC132` `SN74HC132N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` (並びは 74HC08 と同じ) |
| `74HC138` (`SN74HC138` `SN74HC138N`) | `dip16` | `A` `B` `C` `G2A` `G2B` `G1` `Y7` `GND` `Y6` `Y5` `Y4` `Y3` `Y2` `Y1` `Y0` `VCC` (`G2A` `G2B` `Y0`〜`Y7` は上に線) |
| `74HC139` (`SN74HC139` `SN74HC139N`) | `dip16` | `1G` `1A` `1B` `1Y0` `1Y1` `1Y2` `1Y3` `GND` `2Y3` `2Y2` `2Y1` `2Y0` `2B` `2A` `2G` `VCC` (`G` と `Y` は上に線) |
| `74HC14` (`SN74HC14` `SN74HC14N`) | `dip14` | `1A` `1Y` `2A` `2Y` `3A` `3Y` `GND` `4Y` `4A` `5Y` `5A` `6Y` `6A` `VCC` |
| `74HC151` (`SN74HC151` `SN74HC151N`) | `dip16` | `D3` `D2` `D1` `D0` `Y` `W` `G` `GND` `C` `B` `A` `D7` `D6` `D5` `D4` `VCC` (`W` は `Y` の反転。`A` `B` `C` が選択。`G` は上に線) |
| `74HC153` (`SN74HC153` `SN74HC153N`) | `dip16` | `1G` `B` `1C3` `1C2` `1C1` `1C0` `1Y` `GND` `2Y` `2C0` `2C1` `2C2` `2C3` `A` `2G` `VCC` (`A` `B` が選択。`G` は上に線) |
| `74HC154` (`SN74HC154` `SN74HC154N` `74HC154N` …) | `dip24` | `Y0` `Y1` `Y2` `Y3` `Y4` `Y5` `Y6` `Y7` `Y8` `Y9` `Y10` `GND` `Y11` `Y12` `Y13` `Y14` `Y15` `E1` `E2` `A3` `A2` `A1` `A0` `VCC` (`E1` `E2` は上に線) |
| `74HC157` (`SN74HC157` `SN74HC157N`) | `dip16` | `A/B` `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3B` `3A` `4Y` `4B` `4A` `G` `VCC` (`A/B` が選択 (L で A)。`G` は上に線) |
| `74HC161` (`SN74HC161` `SN74HC161N`) | `dip16` | `CLR` `CLK` `A` `B` `C` `D` `ENP` `GND` `LOAD` `ENT` `QD` `QC` `QB` `QA` `RCO` `VCC` (`CLR` `LOAD` は上に線。クリアは非同期。並びは 74HC163 と同じ) |
| `74HC163` (`SN74HC163` `SN74HC163N` `74HC163N` …) | `dip16` | `CLR` `CLK` `A` `B` `C` `D` `ENP` `GND` `LOAD` `ENT` `QD` `QC` `QB` `QA` `RCO` `VCC` (`CLR` `LOAD` は上に線。クリアは同期) |
| `74HC164` (`SN74HC164` `SN74HC164N`) | `dip14` | `A` `B` `QA` `QB` `QC` `QD` `GND` `CLK` `CLR` `QE` `QF` `QG` `QH` `VCC` (`CLR` は上に線) |
| `74HC165` (`SN74HC165` `SN74HC165N`) | `dip16` | `SH/LD` `CLK` `E` `F` `G` `H` `/QH` `GND` `QH` `SER` `A` `B` `C` `D` `CLKINH` `VCC` (`SH/LD` は LD の上に線。`/QH` は `QH` の上に線。`CLKINH` は印字の `CLK INH`) |
| `74HC174` (`SN74HC174` `SN74HC174N`) | `dip16` | `CLR` `1Q` `1D` `2D` `2Q` `3D` `3Q` `GND` `CLK` `4Q` `4D` `5Q` `5D` `6D` `6Q` `VCC` (`CLR` は上に線) |
| `74HC175` (`SN74HC175` `SN74HC175N`) | `dip16` | `CLR` `1Q` `/1Q` `1D` `2D` `/2Q` `2Q` `GND` `CLK` `3Q` `/3Q` `3D` `4D` `/4Q` `4Q` `VCC` (`CLR` は上に線。`/Q` は Q の上に線) |
| `74HC193` (`SN74HC193` `SN74HC193N`) | `dip16` | `B` `QB` `QA` `DOWN` `UP` `QC` `QD` `GND` `D` `C` `LOAD` `CO` `BO` `CLR` `A` `VCC` (`LOAD` `CO` `BO` は上に線。`CLR` は H でクリア) |
| `74HC194` (`CD74HC194` `CD74HC194E`) | `dip16` | `MR` `DSR` `D0` `D1` `D2` `D3` `DSL` `GND` `S0` `S1` `CP` `Q3` `Q2` `Q1` `Q0` `VCC` (`MR` は上に線) |
| `74HC20` (`SN74HC20` `SN74HC20N`) | `dip14` | `1A` `1B` `NC` `1C` `1D` `1Y` `GND` `2Y` `2A` `2B` `NC` `2C` `2D` `VCC` (`NC` は 3・11 番。名前では指せず番号で呼ぶ) |
| `74HC240` (`SN74HC240` `SN74HC240N`) | `dip20` | `1OE` `1A1` `2Y4` `1A2` `2Y3` `1A3` `2Y2` `1A4` `2Y1` `GND` `2A1` `1Y4` `2A2` `1Y3` `2A3` `1Y2` `2A4` `1Y1` `2OE` `VCC` (並びは 74HC244 と同じ。`OE` は上に線) |
| `74HC244` (`SN74HC244` `SN74HC244N`) | `dip20` | `1OE` `1A1` `2Y4` `1A2` `2Y3` `1A3` `2Y2` `1A4` `2Y1` `GND` `2A1` `1Y4` `2A2` `1Y3` `2A3` `1Y2` `2A4` `1Y1` `2OE` `VCC` (`OE` は上に線) |
| `74HC245` (`SN74HC245` `SN74HC245N` `74HC245N` …) | `dip20` | `DIR` `A1` `A2` `A3` `A4` `A5` `A6` `A7` `A8` `GND` `B8` `B7` `B6` `B5` `B4` `B3` `B2` `B1` `OE` `VCC` |
| `74HC27` (`SN74HC27` `SN74HC27N`) | `dip14` | `1A` `1B` `2A` `2B` `2C` `2Y` `GND` `3Y` `3A` `3B` `3C` `1Y` `1C` `VCC` (並びは 74HC10 と同じ) |
| `74HC273` (`SN74HC273` `SN74HC273N` `74HC273N` …) | `dip20` | `CLR` `1Q` `1D` `2D` `2Q` `3Q` `3D` `4D` `4Q` `GND` `CLK` `5Q` `5D` `6D` `6Q` `7Q` `7D` `8D` `8Q` `VCC` (`CLR` は上に線) |
| `74HC30` (`CD74HC30` `CD74HC30E`) | `dip14` | `A` `B` `C` `D` `E` `F` `GND` `Y` `NC` `NC` `G` `H` `NC` `VCC` (`NC` は 9・10・13 番。番号で呼ぶ) |
| `74HC32` (`SN74HC32` `SN74HC32N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` |
| `74HC390` (`CD74HC390` `CD74HC390E`) | `dip16` | `1CLKA` `1CLR` `1QA` `1CLKB` `1QB` `1QC` `1QD` `GND` `2QD` `2QC` `2QB` `2CLKB` `2QA` `2CLR` `2CLKA` `VCC` (`CLKA` `CLKB` `CLR` は上に線) |
| `74HC393` (`SN74HC393` `SN74HC393N`) | `dip14` | `1CLK` `1CLR` `1QA` `1QB` `1QC` `1QD` `GND` `2QD` `2QC` `2QB` `2QA` `2CLR` `2CLK` `VCC` (`CLR` は H でクリア) |
| `74HC4040` (`SN74HC4040` `SN74HC4040N`) | `dip16` | `QL` `QF` `QE` `QG` `QD` `QC` `QB` `GND` `QA` `CLK` `CLR` `QI` `QH` `QJ` `QK` `VCC` (`QA` が 2 分周 (CD4040B の `Q1`)、`QL` が 4096 分周 (`Q12`)。`CLR` は H でクリア) |
| `74HC4051` (`CD74HC4051` `CD74HC4051E`) | `dip16` | `A4` `A6` `A` `A7` `A5` `E` `VEE` `GND` `S2` `S1` `S0` `A3` `A0` `A1` `A2` `VCC` (`A` が共通、`A0`〜`A7` がチャネル、`S0`〜`S2` が選択。`E` は上に線。電源は `VCC` `VEE` `GND`) |
| `74HC4052` (`CD74HC4052` `CD74HC4052E`) | `dip16` | `B0` `B2` `BN` `B3` `B1` `E` `VEE` `GND` `S1` `S0` `A3` `A0` `AN` `A1` `A2` `VCC` (`AN` `BN` が共通、`A0`〜`A3` `B0`〜`B3` がチャネル。`E` は上に線) |
| `74HC4053` (`CD74HC4053` `CD74HC4053E`) | `dip16` | `B1` `B0` `C1` `CN` `C0` `E` `VEE` `GND` `S2` `S1` `S0` `A0` `A1` `AN` `BN` `VCC` (`AN` `BN` `CN` が共通、`A0` `A1` …がチャネル。`E` は上に線) |
| `74HC4060` (`SN74HC4060` `SN74HC4060N`) | `dip16` | `QL` `QM` `QN` `QF` `QE` `QG` `QD` `GND` `CLKO` `/CLKO` `CLKI` `CLR` `QI` `QH` `QJ` `VCC` (`QD` が 16 分周 … `QN` が 16384 分周 (`Q14`)。`/CLKO` は `CLKO` の上に線) |
| `74HC4066` (`CD74HC4066` `CD74HC4066E`) | `dip14` | `1Y` `1Z` `2Z` `2Y` `2E` `3E` `GND` `3Y` `3Z` `4Z` `4Y` `4E` `1E` `VCC` (`Y` `Z` は双方向。`E` が制御 (H で導通)。端子図は D・PW の 14 ピンから (PDIP も同じ番号)) |
| `74HC541` (`SN74HC541` `SN74HC541N`) | `dip20` | `OE1` `A1` `A2` `A3` `A4` `A5` `A6` `A7` `A8` `GND` `Y8` `Y7` `Y6` `Y5` `Y4` `Y3` `Y2` `Y1` `OE2` `VCC` (`OE1` `OE2` は上に線) |
| `74HC573` (`CD74HC573` `CD74HC573E`) | `dip20` | `OE` `1D` `2D` `3D` `4D` `5D` `6D` `7D` `8D` `GND` `LE` `8Q` `7Q` `6Q` `5Q` `4Q` `3Q` `2Q` `1Q` `VCC` (`OE` は上に線。`LE` が H の間つながる) |
| `74HC574` (`SN74HC574` `SN74HC574N`) | `dip20` | `OE` `1D` `2D` `3D` `4D` `5D` `6D` `7D` `8D` `GND` `CLK` `8Q` `7Q` `6Q` `5Q` `4Q` `3Q` `2Q` `1Q` `VCC` (`OE` は上に線。並びは 74HC573 と同じ (`LE` が `CLK`)) |
| `74HC595` (`SN74HC595` `SN74HC595N`) | `dip16` | `QB` `QC` `QD` `QE` `QF` `QG` `QH` `GND` `QH'` `SRCLR` `SRCLK` `RCLK` `OE` `SER` `QA` `VCC` (`OE` `SRCLR` は上に線) |
| `74HC74` (`SN74HC74` `SN74HC74N`) | `dip14` | `1CLR` `1D` `1CLK` `1PRE` `1Q` `/1Q` `GND` `/2Q` `2Q` `2PRE` `2CLK` `2D` `2CLR` `VCC` (`CLR` `PRE` は上に線) |
| `74HC85` (`CD74HC85` `CD74HC85E`) | `dip16` | `B3` `LTIN` `EQIN` `GTIN` `GTOUT` `EQOUT` `LTOUT` `GND` `B0` `A0` `B1` `A1` `A2` `B2` `A3` `VCC` (`LTIN` `EQIN` `GTIN` は印字の `(A < B) IN` `(A = B) IN` `(A > B) IN`、`GTOUT` `EQOUT` `LTOUT` は `(A > B) OUT` …) |
| `74HC86` (`SN74HC86` `SN74HC86N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` |
| `74LS00` (`SN74LS00` `SN74LS00N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` (TTL。並びは `74HC00` と同じだが、電源は 5 V だけ・静止電流は mA で別の品) |
| `74LS02` (`SN74LS02` `SN74LS02N`) | `dip14` | `1Y` `1A` `1B` `2Y` `2A` `2B` `GND` `3A` `3B` `3Y` `4A` `4B` `4Y` `VCC` (TTL。並びは `74HC02` と同じ (Y が A・B より前) だが、電源は 5 V だけ・静止電流は mA で別の品) |
| `74LS04` (`SN74LS04` `SN74LS04N`) | `dip14` | `1A` `1Y` `2A` `2Y` `3A` `3Y` `GND` `4Y` `4A` `5Y` `5A` `6Y` `6A` `VCC` (TTL。並びは `74HC04` と同じだが、電源は 5 V だけ・静止電流は mA で別の品) |
| `74LS08` (`SN74LS08` `SN74LS08N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` (TTL。並びは `74HC08` と同じだが、電源は 5 V だけ・静止電流は mA で別の品) |
| `74LS32` (`SN74LS32` `SN74LS32N`) | `dip14` | `1A` `1B` `1Y` `2A` `2B` `2Y` `GND` `3Y` `3A` `3B` `4Y` `4A` `4B` `VCC` (TTL。並びは `74HC32` と同じだが、電源は 5 V だけ・静止電流は mA で別の品) |
| `74LS74` (`SN74LS74` `SN74LS74N` `74LS74A` …) | `dip14` | `1CLR` `1D` `1CLK` `1PRE` `1Q` `/1Q` `GND` `/2Q` `2Q` `2PRE` `2CLK` `2D` `2CLR` `VCC` (TTL。並びは `74HC74` と同じだが、電源は 5 V だけ・静止電流は mA で別の品。`CLR` `PRE` は上に線) |
| `A1324` (`A1324LUA-T` `A1325` `A1326`) | `sip3` | `VCC` `GND` `VOUT` (リニアホールセンサ。**出力は 3 番**。磁界が無いと `VCC` の半分を出す) |
| `A3144` (`A3144E` `A3144EUA` `OH3144`) | `sip3` | `VCC` `GND` `OUT` (ホールスイッチ。黒い胴 (実物は TO-92 より小さい UA)。`OUT` は開放コレクタで、プルアップが要る) |
| `ADAFRUIT-1782` (`MCP9808-BREAKOUT`) | `sip8` | `VDD` `GND` `SCL` `SDA` `ALERT` `A0` `A1` `A2` (Adafruit の MCP9808 ブレークアウト。濃い青の帯で描く。SCL・SDA は基板に 10 kΩ のプルアップ。既定のアドレスは 0x18) |
| `ADAFRUIT-2045` (`SI5351A-BREAKOUT` `CJMCU-5351`) | `sip7` | `CLK0` `CLK1` `CLK2` `SCL` `SDA` `GND` `VIN` (`sip7` を濃い青の帯で描く (基板のピンヘッダだけ)。出力の印字は `0` `1` `2` (番号と割れないよう `CLK0`〜`CLK2` で呼ぶ)。VIN は 3〜5 V (基板に 3.3 V のレギュレータ)、SCL・SDA は基板でレベル変換 (10 kΩ のプルアップつき)。出力は 3 Vpp の方形波、アドレスは 0x60。紫の互換基板 (`CJMCU-5351`) も同じ印字) |
| `AE-DC-POWER-JACK-DIP` (`AE-DC-POWER-JACK-DIP-KIT` `105148` `114610`) | `sip4` | `GND` `NC` `NC` `VIN` (秋月の 2.1 mm DC ジャック DIP 化キット。1 列だけにヘッダを立てる。1 番 `GND` (シルク −)・4 番 `VIN` (シルク +、中心ピン)。2・3 番は使わない (番号で呼ぶ)。銀の帯で描き、キットの基板とジャックを帯の脇へ描く (胴の寸法は目安)。**実物で確かめる: 秋月の図は線画だけで、2・3 番がどちらにつながるかは読み取れない。シルクのある 1 番 (−) と 4 番 (+) だけを使い、実物はテスタで確かめる**) |
| `AE-PHONE-JACK-DIP` (`AE-PHONE-JACK-DIP-KIT` `105363` `105707`) | `sip4` | `R` `GND` `GND` `L` (秋月の 3.5 mm ステレオミニジャック DIP 化キット。シルクの `G` (スリーブ) は `GND` で、2 本あるので番号で呼ぶ。切替の端子は出ていない。銀の帯で描き、キットの基板とジャックを帯の脇へ描く (胴の寸法は目安)) |
| `AE-PULSE-DIP-CN1` (`AE-PULSE-DIP_K-CN1` `109374-CN1`) | `sip6` | `GREEN-C` `GREEN-A` `TD-` `TD+` `RD-` `RD+` (秋月のパルストランス内蔵モジュラージャックDIP化キット (109374) の CN1。中は TAIMAG RJLD-260YC1 (絶縁 2,250 V DC)。名前はチップの側から見た名前で、`TD+` `TD-` で送り `RD+` `RD-` で受ける (MDI)。`GREEN-A` `GREEN-C` は緑の LED。CN2 (`AE-PULSE-DIP-CN2`) は CN1 から 8 穴離した平行な列に、1 番を同じ端にそろえて挿す。実体配線図はヘッダを銀の帯で描き、キットの基板とジャックの外形を、1 番から 6 番へ進む向きの右側 (CN2 の側) へ添える (口は 1 番の端。列の間と胴の位置は写真からの目安)) |
| `AE-PULSE-DIP-CN2` (`AE-PULSE-DIP_K-CN2` `109374-CN2`) | `sip6` | `YELLOW-C` `YELLOW-A` `GND` `GND2` `TD-TCT` `RD-TCT` (秋月のパルストランス内蔵モジュラージャックDIP化キット (109374) の CN2。`TD-TCT` `RD-TCT` はトランスのチップの側の中点、`GND` `GND2` はジャックのシールド (基板の中でつながる)、`YELLOW-A` `YELLOW-C` は黄の LED。CN1 (`AE-PULSE-DIP-CN1`) から 8 穴離した平行な列に、1 番を同じ端にそろえて挿す。キットの外形は CN1 が描く) |
| `AE-RJ-45-LAN-DIP-A` (`AE-RJ-45-LAN-DIP-A-KIT` `105404`) | `sip8` | `P1` `P2` `P3` `P4` `P5` `P6` `P7` `P8` (秋月の LAN コネクターDIP化キット。`Pn` は RJ45 の n 番。回路図では `dip8` の箱に名前を刷る。実体配線図はヘッダを銀の帯で描き、キットの基板とジャックの外形を添える (ブレッドボードは溝の側 (穴の上) に半透明で、ユニバーサル基板は帯の脇の基板の縁に近い側へ。胴の寸法は目安)。パルストランスは無い。10BASE-T の端末 (MDI) は `P1` `P2` で送り `P3` `P6` で受ける。ヘッダとジャックの対応は資料に無いので導通で確かめる) |
| `AE-SI5351A-B` (`AE-SI5351A` `110679`) | `dip8` | `VDDO` `SCL` `SDA` `GND` `CLK0` `CLK1` `CLK2` `VDD` (秋月の 10 mm 角の基板 (`dip8` で置く)。**電源は 3.3 V** — `VDD` (コア) は 2.5〜3.3 V、`VDDO` (出力) は 1.8〜3.3 V で、5 V は掛けられない。レベル変換もプルアップも無いので SCL・SDA は 3.3 V に吊る。アドレスは 0x60) |
| `ATmega328P` (`ATmega328P-PU` `ATmega328` `ATmega168` …) | `dip28` | `PC6` `PD0` `PD1` `PD2` `PD3` `PD4` `VCC` `GND` `PB6` `PB7` `PD5` `PD6` `PD7` `PB0` `PB1` `PB2` `PB3` `PB4` `PB5` `AVCC` `AREF` `GND` `PC0` `PC1` `PC2` `PC3` `PC4` `PC5` (1 番 `PC6` は RESET 兼用。8 番と 22 番は GND (番号で指す)。PB6・PB7 は水晶 (XTAL1・XTAL2)) |
| `ATtiny85` (`ATtiny85-20PU` `ATtiny45` `ATtiny25`) | `dip8` | `PB5` `PB3` `PB4` `GND` `PB0` `PB1` `PB2` `VCC` (1 番 `PB5` は RESET 兼用。PB0=MOSI/SDA、PB1=MISO、PB2=SCK/SCL、PB3=XTAL1、PB4=XTAL2) |
| `CD4001B` (`CD4001` `CD4001BE`) | `dip14` | `A` `B` `J` `K` `C` `D` `VSS` `E` `F` `L` `M` `G` `H` `VDD` |
| `CD40106B` (`CD40106` `CD40106BE`) | `dip14` | `A` `G` `B` `H` `C` `I` `VSS` `J` `D` `K` `E` `L` `F` `VDD` |
| `CD4011B` (`CD4011` `CD4011BE`) | `dip14` | `A` `B` `J` `K` `C` `D` `VSS` `E` `F` `L` `M` `G` `H` `VDD` |
| `CD4013B` (`CD4013` `CD4013BE`) | `dip14` | `Q1` `/Q1` `CLOCK1` `RESET1` `D1` `SET1` `VSS` `SET2` `D2` `RESET2` `CLOCK2` `/Q2` `Q2` `VDD` (`/Q` は Q の上に線) |
| `CD4017B` (`CD4017` `CD4017BE`) | `dip16` | `Q5` `Q1` `Q0` `Q2` `Q6` `Q7` `Q3` `VSS` `Q8` `Q4` `Q9` `CO` `INH` `CLOCK` `RESET` `VDD` |
| `CD4040B` (`CD4040` `CD4040BE`) | `dip16` | `Q12` `Q6` `Q5` `Q7` `Q4` `Q3` `Q2` `VSS` `Q1` `CLOCK` `R` `Q9` `Q8` `Q10` `Q11` `VDD` |
| `CD4069UB` (`CD4069` `CD4069UBE`) | `dip14` | `A` `G` `B` `H` `C` `I` `VSS` `J` `D` `K` `E` `L` `F` `VDD` |
| `CD4070B` (`CD4070` `CD4070BE`) | `dip14` | `A` `B` `J` `K` `C` `D` `VSS` `E` `F` `L` `M` `G` `H` `VDD` |
| `CD4071B` (`CD4071` `CD4071BE`) | `dip14` | `A` `B` `J` `K` `C` `D` `VSS` `E` `F` `L` `M` `G` `H` `VDD` |
| `CD4081B` (`CD4081` `CD4081BE`) | `dip14` | `A` `B` `J` `K` `C` `D` `VSS` `E` `F` `L` `M` `G` `H` `VDD` |
| `CD4511B` (`CD4511` `CD4511BE`) | `dip16` | `INB` `INC` `LT` `BL` `LE/STROBE` `IND` `INA` `VSS` `Oe` `Od` `Oc` `Ob` `Oa` `Og` `Of` `VDD` (印字の入力 `A`〜`D` と出力 `a`〜`g` は大文字小文字だけが違うので `IN` と `O` を付けた) |
| `CD74HC283` (`CD74HC283E` `74HC283`) | `dip16` | `S1` `B1` `A1` `S0` `A0` `B0` `CIN` `GND` `COUT` `S3` `B3` `A3` `S2` `A2` `B2` `VCC` |
| `CFULA455` (`CFULA455KE4A` `CFULA455KE4A-B0`) | `sip3` | `IN` `GND` `OUT` (村田のセラミックフィルタ 455 kHz。**実物の足は三角の配置で、一直線の図は目安**。入出力 1.5 kΩ) |
| `DHT11` | `sip4` | `VCC` `DATA` `NC` `GND` (温湿度センサ。青の胴で描く。3 番は `NC` で、番号で呼ぶ。`DATA` は 4.7 kΩ〜10 kΩ で `VCC` へ。4 本足の単体の並びで、3 本足の基板 (秋月 AE-DHT11-BO など) は並びが違う) |
| `DS18B20` (`DS18B20+`) | `sip3` | `GND` `DQ` `VDD` (温度センサ。黒い TO-92 の胴。`DQ` は開放ドレインで、4.7 kΩ で `VDD` へ吊る。逆に挿すと熱くなり、壊れることがある) |
| `GY-9833` (`GY9833`) | `sip7` | `VCC` `DGND` `SDATA` `SCLK` `FSYNC` `AGND` `OUT` (AD9833 の DDS モジュール。紫の帯で描く。印字に `DGND` `AGND` がある版。**実物で確かめる: 製造元の図が無く、並びは個人の KiCad データ 5 つの一致による。CJMCU-9833 の名の基板は REF VCC GND DAT CLK FNC OUT の別の並びが多い。実物は基板の印字で確かめる**) |
| `HC-SR04` (`HCSR04`) | `sip4` | `VCC` `TRIG` `ECHO` `GND` (超音波距離センサのモジュール。青の帯で描く。センサの筒の面から見て左から並ぶ (裏から見ると逆)。`ECHO` は 5 V 出力) |
| `HC-SR501` (`HCSR501`) | `sip3` | `VCC` `OUT` `GND` (人感 (焦電) センサのモジュール。緑の帯で描く (基板のピンヘッダだけ)。電源は 4.5〜20 V、`OUT` は 3.3 V の H。見る向きで左右が逆になるので、基板の印字で確かめる) |
| `ISO7721` (`ISO7721D` `ISO7721DR` `ISO7721DWV` …) | `dip8` | `VCC1` `OUTA` `INB` `GND1` `GND2` `OUTB` `INA` `VCC2` (デジタルアイソレータ。1〜4 番と 5〜8 番が絶縁された別の側で、`GND1` と `GND2` はつながない。`INA` → `OUTA`、`INB` → `OUTB`。面実装 (SOIC-8) なので DIP8 の変換基板に載せる。入力の側の電源が切れると出力は H (末尾 F の品は L)) |
| `KY-040` (`KY040`) | `sip5` | `CLK` `DT` `SW` `VCC` `GND` (ロータリーエンコーダのモジュール。基板のピンヘッダだけを緑の帯で描く。印字の `+` は `VCC`。CLK=A 相、DT=B 相、SW=押しボタン。部品面を上にしてピンを手前に向けると、左から `GND` `VCC` `SW` `DT` `CLK`) |
| `L293D` (`L293DNE` `L293` `L293NE`) | `dip16` | `12EN` `1A` `1Y` `GROUND` `GROUND` `2Y` `2A` `VCC2` `34EN` `3A` `3Y` `GROUND` `GROUND` `4Y` `4A` `VCC1` |
| `LM324` (`LM324N` `LM324AN` `LM2902` …) | `dip14` | `1OUT` `1IN-` `1IN+` `VCC+` `2IN+` `2IN-` `2OUT` `3OUT` `3IN-` `3IN+` `VCC-` `4IN+` `4IN-` `4OUT` |
| `LM35` (`LM35DZ` `LM35CZ` `LM35CAZ`) | `sip3` | `VS` `VOUT` `GND` (温度センサ 10 mV/℃。黒い TO-92 の胴。印字の `+VS` は `VS`。TO-220 と SO8 は並びが違う) |
| `LM358` (`LM358P` `LM358N` `LM358A` …) | `dip8` | `OUT1` `IN1-` `IN1+` `V-` `IN2+` `IN2-` `OUT2` `V+` |
| `LM386` (`LM386N` `LM386N-1` `LM386N-3` …) | `dip8` | `GAIN1` `-INPUT` `+INPUT` `GND` `VOUT` `VS` `BYPASS` `GAIN8` (印字は 1・8 番とも `GAIN` (番号を付けて分けた)。`BYPASS` は C で GND へ) |
| `LM393` (`LM393P` `LM393N` `LM393A` …) | `dip8` | `1OUT` `1IN-` `1IN+` `GND` `2IN+` `2IN-` `2OUT` `VCC` |
| `LM741` (`LM741CN` `LM741N` `UA741` …) | `dip8` | `OFFSET1` `IN-` `IN+` `V-` `OFFSET2` `OUT` `V+` `NC` (1・5 番はオフセット調整。8 番は NC) |
| `LM75` (`LM75B` `LM75C` `LM75A`) | `dip8` | `SDA` `SCL` `OS` `GND` `A2` `A1` `A0` `VS` (I2C 温度センサ。印字の `+VS` は `VS`、`O.S.` は `OS`) |
| `MCP3008` | `dip16` | `CH0` `CH1` `CH2` `CH3` `CH4` `CH5` `CH6` `CH7` `DGND` `CS/SHDN` `DIN` `DOUT` `CLK` `AGND` `VREF` `VDD` |
| `MCP6002` (`MCP6002-I/P` `MCP6002-E/P` `MCP6002-I/SN` …) | `dip8` | `VOUTA` `VINA-` `VINA+` `VSS` `VINB+` `VINB-` `VOUTB` `VDD` |
| `MCP9808` | `dip8` | `SDA` `SCL` `ALERT` `GND` `A2` `A1` `A0` `VDD` (I2C 温度センサ。チップの並び。ブレークアウト基板のヘッダは基板ごとに違うので `pins:` で書く) |
| `NE5532` (`NE5532P` `NE5532AP` `SA5532` …) | `dip8` | `1OUT` `1IN-` `1IN+` `VCC-` `2IN+` `2IN-` `2OUT` `VCC+` |
| `NE555` (`NE555P` `SA555` `SA555P` …) | `dip8` | `GND` `TRIG` `OUT` `RESET` `CONT` `THRES` `DISCH` `VCC` |
| `NJM4556A` (`NJM4556AD`) | `dip8` | `AOUT` `AIN-` `AIN+` `V-` `BIN+` `BIN-` `BOUT` `V+` |
| `OSTA5131A` (`OSTA5131A-R/PG/B` `102476`) | `sip4` | `G` `B` `K` `R` (フルカラー LED 5 mm、カソードコモン。`G` `B` `R` が各色のアノード、3 番 `K` が共通カソード (いちばん長い足)。足は格子に乗らないので広げて隣の 4 穴に挿す。乳白の胴で描く) |
| `OSTAMA5B31A` (`112167`) | `sip4` | `G` `B` `A` `R` (フルカラー LED 5 mm、アノードコモン。並びは `OSTA5131A` と同じで極性が逆。3 番 `A` が共通アノード (いちばん長い足)。乳白の胴で描く) |
| `PIC12F1822` (`PIC12F1822-I/P` `PIC12LF1822`) | `dip8` | `VDD` `RA5` `RA4` `RA3` `RA2` `RA1` `RA0` `VSS` (PIC マイコン。4 番 `RA3` は MCLR 兼用の入力専用。RA5=OSC1、RA4=OSC2、RA0=ICSPDAT、RA1=ICSPCLK) |
| `PIC12F683` (`PIC12F683-I/P` `PIC12F675` `PIC12F675-I/P` …) | `dip8` | `VDD` `GP5` `GP4` `GP3` `GP2` `GP1` `GP0` `VSS` (PIC マイコン。4 番 `GP3` は MCLR 兼用の入力専用。GP5=OSC1、GP4=OSC2、GP0=ICSPDAT、GP1=ICSPCLK) |
| `PIC16F57` (`PIC16F57-I/P` `PIC16F57-I/SP`) | `dip28` | `T0CKI` `VDD` `NC` `VSS` `NC` `RA0` `RA1` `RA2` `RA3` `RB0` `RB1` `RB2` `RB3` `RB4` `RB5` `RB6` `RB7` `RC0` `RC1` `RC2` `RC3` `RC4` `RC5` `RC6` `RC7` `OSC2` `OSC1` `MCLR` (PIC マイコン。**電源は 2 番 `VDD`・4 番 `VSS`** (ほかの 28 ピンと違う)。3・5 番は `NC`。`T0CKI` は使わなくても `VSS` か `VDD` へ。600 mil (-I/P) と 300 mil (-I/SP) がある) |
| `PIC16F628A` (`PIC16F628A-I/P` `PIC16F627A` `PIC16F648A` …) | `dip18` | `RA2` `RA3` `RA4` `RA5` `VSS` `RB0` `RB1` `RB2` `RB3` `RB4` `RB5` `RB6` `RB7` `VDD` `RA6` `RA7` `RA0` `RA1` (PIC マイコン。628A・88・1827 は同じ並び。4 番 `RA5` は MCLR 兼用。RA7=OSC1、RA6=OSC2、RB6=ICSPCLK、RB7=ICSPDAT) |
| `PIC16F84A` (`PIC16F84A-04/P` `PIC16F84A-20/P`) | `dip18` | `RA2` `RA3` `RA4` `MCLR` `VSS` `RB0` `RB1` `RB2` `RB3` `RB4` `RB5` `RB6` `RB7` `VDD` `OSC2` `OSC1` `RA0` `RA1` (PIC マイコン。4 番 `MCLR`、15 番 `OSC2`・16 番 `OSC1` は専用ピン。`RA4` はオープンドレイン) |
| `PIC16F886` (`PIC16F886-I/SP` `PIC16F883` `PIC16F882` …) | `dip28` | `RE3` `RA0` `RA1` `RA2` `RA3` `RA4` `RA5` `VSS` `RA7` `RA6` `RC0` `RC1` `RC2` `RC3` `RC4` `RC5` `RC6` `RC7` `VSS` `VDD` `RB0` `RB1` `RB2` `RB3` `RB4` `RB5` `RB6` `RB7` (PIC マイコン。886・1938・18857 は同じ並び。1 番 `RE3` は MCLR 兼用の入力専用。8 番と 19 番は `VSS` (番号で指す)。RA7=OSC1、RA6=OSC2、RB6=ICSPCLK、RB7=ICSPDAT) |
| `SA612` (`SA612A` `SA612AD` `NE612` …) | `dip8` | `IN_A` `IN_B` `GND` `OUT_A` `OUT_B` `OSC_B` `OSC_E` `VCC` (`IN_A` `IN_B` が RF の入力、`OSC_B` が発振のベース (外の LO の入口)、`OSC_E` が発振のエミッタ) |
| `SFELF10M7` (`SFELF10M7FA00` `SFELF10M7GA00` `SFELF10M7HA00` …) | `sip3` | `IN` `GND` `OUT` (村田のセラミックフィルタ 10.7 MHz。足は一直線に 2.5 mm 間隔。入出力 330 Ω) |
| `SFU455B` (`SFU455A` `SFU455`) | `sip3` | `IN` `GND` `OUT` (村田の 455 kHz セラミックフィルタ。実体配線図は橙の胴で描く。回路図の記号は `ceramic-filter`) |
| `SG90` (`SG92R` `MG90S`) | `sip3` | `GND` `VCC` `SIG` (RC サーボ。青の胴で描く。コネクタの線は茶 (GND)・赤 (VCC)・橙 (SIG)) |
| `TA7642` (`7642` `UTC7642`) | `sip3` | `GND` `IN` `OUT` (AM ラジオ IC。黒い TO-92 の胴。`OUT` は抵抗を通して電源へ。東芝の原本の資料は無く、互換品 (UTC 7642) の資料による) |
| `TL071` (`TL071CP` `TL071ACP` `TL071BCP` …) | `dip8` | `NC` `IN-` `IN+` `VCC-` `NC` `OUT` `VCC+` `NC` |
| `TL072` (`TL072CP` `TL072ACP` `TL072BCP` …) | `dip8` | `1OUT` `1IN-` `1IN+` `VCC-` `2IN+` `2IN-` `2OUT` `VCC+` |
| `TLC555` (`TLC555CP` `TLC555IP`) | `dip8` | `GND` `TRIG` `OUT` `RESET` `CONT` `THRES` `DISCH` `VDD` |
| `ULN2003A` (`ULN2003` `ULN2003APG` `ULN2003AN`) | `dip16` | `1B` `2B` `3B` `4B` `5B` `6B` `7B` `GND` `COM` `7C` `6C` `5C` `4C` `3C` `2C` `1C` (7 回路のダーリントン (シンクドライバ)。B が入力、C が出力、`GND` はデータシートの `E`。`COM` は負荷の電源側へ) |

<!-- part-rows:chips end -->

### 3 ピンのトランジスタ・FET・レギュレータの穴の順

`Q1: transistor f5 f6 f7 2SC1815` のように**穴の名前を書かず、型番が下の表にあれば、書いた穴の順に表の名前で呼ぶ**
(ネットリストは `Q1.E` `Q1.C` `Q1.B`)。順は**印字面 (平らな面) を手前、ピンを下にして左から右**。
TO-92 の胴の平らな面もこの順の向きに描く (左から右へ書けば下、右から左へ書けば上)。
同じ TO-92 でも型番で並びが違う (2SC1815 は E C B、2N3904 は E B C、2N7000 は S G D、BS170 は D G S) ので、
**型番を書けば取り違えない**。ピンの名前を穴に書いたとき (`f5(B)`) は書いたとおりで、表は引かない
(裏向きに挿すなど、書き手が決めた並びを壊さない)。面実装の変換基板 (`sot23-dip` など) も引かない。
`regulator` も同じ (`U1: regulator f5 f6 f7 7805`)。回路図は記号 (`npn` `pnp` `njfet` …) でピンの名前が決まっており、
**型番の極性が記号と食い違うとお知らせ**が出る (`Q1: npn … 2SA1015` は PNP)。

<!-- part-rows:discretes begin `npm run rows` が書き出す。手で直さない (52 の docs/160) -->

| 型番 | 種類 | 穴の順 (印字面を手前、ピンを下にして左から) | パッケージ |
| --- | --- | --- | --- |
| `2N2222A` (`2N2222` `PN2222A` `PN2222`) | `transistor` | `E` `B` `C` | TO-92 / TO-18。NPN 40 V 600 mA。**onsemi の `P2N2222A` は C B E (STYLE 17) で逆**。金属缶 TO-18 は番号 (1=E 2=B 3=C) を穴の順に書く |
| `2N3866` (`2N3866A`) | `transistor` | `E` `B` `C` | TO-39。NPN 高周波 小電力の送信 30 V 400 mA (fT 500 MHz)。金属缶。番号 (1=E 2=B 3=C、出っ張りの隣が 1) を穴の順に書く。**缶がどの足とつながるかは資料に書かれていないので、テスタで確かめる**。2N3866A は fT 800 MHz |
| `2N3904` | `transistor` | `E` `B` `C` | TO-92。NPN 汎用 40 V 200 mA |
| `2N3906` | `transistor` | `E` `B` `C` | TO-92。PNP 汎用 -40 V -200 mA |
| `2N5109` | `transistor` | `E` `B` `C` | TO-39。NPN 高周波 広帯域増幅 20 V 400 mA (fT 1.2 GHz)。金属缶。番号 (1=E 2=B 3=C、出っ張りの隣が 1) を穴の順に書く。**缶がどの足とつながるかは資料に書かれていないので、テスタで確かめる** |
| `2N7000` | `transistor` | `S` `G` `D` | TO-92。N チャネル MOSFET 60 V 200 mA。**BS170 は D G S で逆**。**実物で確かめる: onsemi の 2007 年版の図は S G D、2022 年版の表は D G S で食い違う。このフェンスのピンの名前は 2007 年版 (S G D) に従う。実物はテスタで確かめる** |
| `2N7002` (`2N7002K` `2N7002A`) | `transistor` | `G` `S` `D` | SOT-23。N チャネル MOSFET 60 V 300 mA (面実装)。**面実装 (SOT-23)**。穴の順は端子の番号 1 G・2 S・3 D とみなす (SOT-23 を挿せる変換基板の穴の並びは基板ごとに違うので、買った基板で確かめる)。ブレッドボードには `transistor/sot23-dip` |
| `2SA1015` (`2SA1015Y` `2SA1015GR` `2SA1015-Y` …) | `transistor` | `E` `C` `B` | TO-92。PNP 汎用 -50 V -150 mA |
| `2SA1020` (`2SA1020Y` `2SA1020O` `2SA1020-Y` …) | `transistor` | `E` `C` `B` | TO-92MOD。PNP -50 V -2 A。太い TO-92 (2-5J1A) |
| `2SA950` (`2SA950Y` `2SA950O` `2SA950-Y` …) | `transistor` | `E` `C` `B` | TO-92。PNP -30 V -800 mA |
| `2SB772` | `transistor` | `E` `C` `B` | TO-126。PNP -30 V -3 A |
| `2SC1008` | `transistor` | `E` `B` `C` | TO-92。NPN 60 V 700 mA。同世代の 2SC1815 (E C B) と違い E B C。**原典の資料は見つからず JCET 製の資料による** |
| `2SC1815` (`2SC1815Y` `2SC1815GR` `2SC1815BL` …) | `transistor` | `E` `C` `B` | TO-92。NPN 汎用 50 V 150 mA |
| `2SC2120` (`2SC2120Y` `2SC2120O` `2SC2120-Y` …) | `transistor` | `E` `C` `B` | TO-92。NPN 30 V 800 mA |
| `2SC2655` (`2SC2655Y` `2SC2655O` `2SC2655-Y` …) | `transistor` | `E` `C` `B` | TO-92MOD。NPN 50 V 2 A。太い TO-92 (2-5J1A) |
| `2SC3355` (`2SC3355L` `2SC3355G` `2SC3355L-T92` …) | `transistor` | `B` `E` `C` | TO-92。NPN 高周波 低雑音 (fT 6.5 GHz)。**B E C** (ベースが左)。2SC1815 (E C B) とも 2N3904 (E B C) とも違う |
| `2SD882` | `transistor` | `E` `C` `B` | TO-126。NPN 30 V 3 A。**実物で確かめる: ST の資料だけ図が B C E で、他は E C B。表は E C B。実物はテスタで確かめる** |
| `2SJ74` (`2SJ74-BL` `2SJ74-GR` `2SJ74-V` …) | `transistor` | `D` `G` `S` | TO-92。P チャネル JFET (低雑音)。2SK170 の相補品。並びも同じ |
| `2SK117` (`2SK117-BL` `2SK117-GR` `2SK117-Y`) | `transistor` | `D` `G` `S` | TO-92。N チャネル JFET (低雑音) |
| `2SK170` (`2SK170-BL` `2SK170-GR` `2SK170-V` …) | `transistor` | `D` `G` `S` | TO-92。N チャネル JFET (低雑音)。2SK30A は S G D で S と D が逆 |
| `2SK2231` | `transistor` | `G` `D` `S` | PW-Mold (面実装)。N チャネル MOSFET 60 V 5 A。**TO-220 ではなく面実装 (DPAK 相当)**。タブは D。基板に挿すには変換基板が要る |
| `2SK30A` (`2SK30ATM` `2SK30A-Y` `2SK30A-GR` …) | `transistor` | `S` `G` `D` | TO-92。N チャネル JFET (低雑音・汎用)。2SK170・2SK117 は D G S で S と D が逆 |
| `7805` (`L7805` `L7805CV` `LM7805` …) | `regulator` | `IN` `GND` `OUT` | TO-220。三端子レギュレータ (正電圧)。78L05 (TO-92) は逆の並び |
| `78L05` (`L78L05` `UA78L05` `MC78L05` …) | `regulator` | `OUT` `GND` `IN` | TO-92。三端子レギュレータ (正電圧、100 mA)。7805 (TO-220) は逆の並び |
| `7905` (`L7905` `L7905CV` `LM7905` …) | `regulator` | `GND` `IN` `OUT` | TO-220。三端子レギュレータ (負電圧)。**7805 と並びが違う** (1 番が GND、2 番が IN)。**タブは IN (7805 の GND ではない)**。入力・出力とも負の電圧 |
| `79L05` (`L79L05` `LM79L05` `MC79L05` …) | `regulator` | `GND` `IN` `OUT` | TO-92。三端子レギュレータ (負電圧、100 mA)。**78L05 (OUT GND IN) と並びが違う**。TI の図は底面 (Bottom View、平らな面が上) で、左から GND・-VIN・-VOUT。平らな面を手前にしても左右は同じ |
| `BS170` | `transistor` | `D` `G` `S` | TO-92。N チャネル MOSFET 60 V 500 mA。**2N7000 は S G D で逆** |
| `BSS84` (`BSS84-7-F` `BSS84-13-F`) | `transistor` | `G` `S` `D` | SOT-23。P チャネル MOSFET -50 V 130 mA (面実装)。**面実装 (SOT-23)**。並びは 2N7002 と同じ 1 G・2 S・3 D とみなす (SOT-23 を挿せる変換基板の穴の並びは基板ごとに違うので、買った基板で確かめる)。ブレッドボードには `transistor/sot23-dip` |
| `IRF520` (`IRF520N` `IRF540` `IRF540N` …) | `transistor` | `G` `D` `S` | TO-220。N チャネルパワー MOSFET。タブは D。IRLZ44N は Vgs 最大 ±16 V |
| `IRF9540` (`IRF9540N` `IRF9Z34N`) | `transistor` | `G` `D` `S` | TO-220。P チャネルパワー MOSFET。並びは N チャネルと同じ G D S。タブは D |
| `J310` (`J309`) | `transistor` | `D` `S` `G` | TO-92。N チャネル JFET (VHF・UHF の増幅)。**ゲートは端 (3 番)**。InterFET 品は S D G で D と S が逆 (D と S は入れ替えて使える)。Fairchild 品は図に番号が無い |
| `LM317` (`LM317T` `LM317MP`) | `regulator` | `ADJ` `OUT` `IN` | TO-220。可変三端子レギュレータ。`GND` ではなく `ADJ`。タブは OUT |
| `P2N2222A` | `transistor` | `C` `B` `E` | TO-92。NPN 40 V 600 mA。onsemi の STYLE 17。`PN2222A` (E B C) と C と E が逆 |

<!-- part-rows:discretes end -->

## 配線

```yaml
wires:
  - +t5 -- a5 red                # 端点 2 つ
  - b10 -- b14 -- b21 orange     # つないで書く (区間ごとに開かれる)
  - j20 -- -b20 black [v-20]     # 迂回ヒント。20 が穴 1 つぶん
```

色: `red black white gray` (`grey` も可) `orange yellow green blue purple brown pink`

端点が部品のピンと同じ穴なら、部品のほうが同じ列の空いた行へ寄って描かれる
(実物では同じ穴に挿せないため。ピン参照 `U1.7` では寄らない)。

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

## 注釈

```yaml
notes:
  - circle R1                    # 指し先を囲む楕円
  - box a5 e12 blue solid        # 枠 (既定は破線)
  - arrow d22 R1                 # 指し棒
  - line +t20 -t20 green         # 直線
  - text d24 large bold: 電流を決めるのはここ
  - text e5 red large bold: IN 5V  # 目立たせる字 (透かさず白い縁)
  - source tiny                  # フェンスそのものを書き出す (板の下の帯へ)
  - text: 仮組み。あとで直す       # 番地を書かなければ板の下
```

語 (順不同): 色 `red blue green orange ink` / 大きさ `tiny small normal large huge` /
寄せ `left center right` / `bold` / `solid` (box) / 行送り `tight loose` (source)

`large` (1.4 倍) か `huge` か `bold` を書いた字は、基板に重ねても**透かさず**、縁を白にする。

**`text` と `source` は番地を書かなければ基板の下の帯に置く** (`below` が既定)。
`- source below tiny` と書き出しても同じ。場所を書けるのはこの 2 つだけ。

## 見た目

```yaml
style:
  theme: dark          # classic dark high-contrast mono presentation (既定)
  text-size: 13        # 6〜24
  text-color: "#e2e8f0"
  text-background: "#2b3038"
  wire-width: 5        # 1〜8
  board-color: "#2b3038"
  hole-size: 6         # 2〜14
  hole-color: "#0d1014"
  width: 1200          # 120〜4000
  debug: on            # on (既定) / off。お知らせを出すか
  stamp: off           # on (既定) / off。右下に版を刻むか
```

## 落とし穴

- **色は `"…"` で囲む。** `text-color: #333` は `#` から先が YAML のコメントになり、
  値が空で届く。
- **`text` の字は `:` の後ろ。** `- text a5 "R1: …"` は「知らない語」と言われる。
  字にコロンと空白の並びを含むなら後ろを囲む: `- text a5: "R1: …"`
- **部品の値に番地の形の語は使えない** (`J5` など)。番地として読まれる。
  `330` `10k` のような値は番地の形にならないので安全。ただし
  **`points:` に付けた名前も穴として読まれる**ので、`10k` `red` `2N3904` のような
  値に使う語を点の名前にしない (黙って別の穴に置かれることがある)。
- **極性・向きのある 2 端子は、先に書いた穴が + 側 (アノード)。**
  書かなくても向きは決まる。
- **タクトスイッチは同じ側の 2 本が押す前からつながっている。**
  `e5` と `e7` を回路の両端に使うと最初から短絡している。
- **`board: full` は 63 列。** half (30 列) のつもりで 40 列に置くとはみ出す。
- **`board: mini` (17 列) にはレールが無い。** `+t5` のようなレール番地はエラーになる。
  付けたいときは `rails: "+--+"` と書く (逆に `rails: none` でどのサイズからも外せる)。
- **継いだ基板の継ぎ目は電気を渡さない。** 2 枚めの GND は線でつなぐ。継ぎ目をまたげるのは線と 2 ピンの部品だけ。
- 迂回ヒントを書く行は端点を 2 つだけにする。
- **値と `l=` の両方は書けない** (図に出るのは値)。
- **名札は線を避けない。** 線が名札に掛かったら `cap=` で置き場所を書く
  (`cap=below:1,0` で 1 穴右へ、`cap=left` で左。縦に立てた部品の左右は縦書き)。
  穴を 1 つだけ書く部品で書けるのは 1 列の部品 (`sipN`) だけ (`FL1: sip3 f35 SFU455B cap=right`)。
- **ピンの間の穴に線を挿すなら `shift=` で胴を半穴ずらす** (`R1: resistor b3 b9 68k shift=down` で
  `b5` が空く)。寝かせた部品は `up` / `down`、立てた部品は `left` / `right`。
- **値の数には単位を付ける。** 素の数でよいのは抵抗 (`330` = 330Ω) だけ。
  コンデンサ・インダクタは接頭辞が要る (`100n` `47p` `10u` / `100u` `10m`)。`47` は断る
- **読めない抵抗値は断る** (`whatever`、`10k 1% 2%`、色の無い `10k 3%`)。
  書けるのは `330` `4.7k` `1M` `10k 5%` `10k 1% 50ppm`、0Ω のジャンパは `0`。`4k7` も `4.7k` と同じに読む
- 点の名前に**番地の形・レール名 (`-t`)・ハイフンだけの語・`below`** は使えない。

## 直し方

読めなかった行は、行番号・行の中身・綴りの下の印つきで返る。

```text
bread: 2 行目: 知らない部品の種類です: resistr (resistor のことですか?)
      R1: resistr a5 a10 10k
          ^^^^^^^
```

`breadboard-fence check <ファイル>` で、図を書かずに検証とネットリストだけ出せる
(読めない行があれば終了コードは 1)。

## 想定どおりのお知らせ (`expect:`)

わざと壊した見本や、範囲の外を見せる図では、お知らせが出るのが正しい。
`style: check: off` で黙らせると本当に壊れたときにも何も出ないので、**理由を添えて承知する**。

```text
expect:
  - match: どこにもつながっていません
    why: わざとそう描いた理由
```

- `match` はお知らせの文の一部 (部分一致)。1 つの `match` が何行に当たってもよい。数が入る所は避ける
- **`why` は必須** (理由の無い承知は黙らせるのと変わらない)
- 当たったお知らせは**図の下の帯とマップの帯に出ない**。CLI の `check` では `[想定どおり: 理由] …` の形で出て、ふつうのお知らせとは別に数える。VS Code の Problems では一覧に出ない Hint になる (点に乗せれば理由が読める)。図は変わらない
- **当たらない `expect:` はお知らせで言う** (`expect: の「…」に当たるお知らせが出ていません (直ったなら消します)`)。承知だけが古びて残らない
- **エラーには効かない** (図が出ないものを想定どおりとは言わない)
- 計算した値の知らせ (トロイダルの L の目安) は指摘ではないので `[情報] …` の形で出る。`expect:` は要らない
