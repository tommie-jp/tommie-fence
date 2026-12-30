# circuit フェンス 早見表

1 画面ぶんの文法。詳しい説明と図は [01-syntax.md](01-syntax.md)。
LLM に書かせるときは、この 1 枚をそのまま渡せる。

## 全体の形

````text
```circuit
title: 図01 …     # 任意。図の上に載せる 1 行の題
points:            # 任意。番地に名前を付ける
  fb: 4,4
parts:             # ID: 種類 番地 …
  R1: resistor 1,1 3,1 10k
wires:             # - 端点 -- 端点 [-- 端点 …]
  - 3,1 -- fb
unused: [U1.5]     # 任意。意図して使わないピン (図には出ない)
nets:              # 任意。意図したつながり。図と違えば言う (図には出ない)
  out: [Q1.C, R1.2]
notes:             # 任意。図に重ねる印と字
  - circle R1
style:             # 任意。見た目
  pitch: 1.2       # 1 マスの長さ (cm)。既定は 2
spice:             # 任意。計算のための値 (図には出ない)
  analysis: op
```
````

## 番地

- `x,y` = **列,行**。どちらも 1 始まりで `1`〜`99`。`1,1` が左上。`,` の前後に空白を入れない。宣言は要らない
- 交点の間は**小数**で書く (`1.5,1` は列が半分、`1,1.5` は行が半分、`1.5,1.5` は両方)。3 桁 (1/1000) まで。
  同じ場所の綴りは 1 つ (`2.50,1` `02,1` は書かない)
- 旧い綴り (`a1` `a1f5`) は読まない (直した綴りを返す)
- **値の欄に `,` を書かない** (`1,000` は `1k`)。**フロー形式 (`{ }` `[ ]`) では番地を引用符で囲む**
  (`parts: { R1: "resistor 1,1 3,1" }`)
- **部品の番地にはピンも書ける** (`RC: resistor Q1.C 5,1 1k`、`G1: ground Q1.E`、`R2: resistor R1.2 right2 1k`)。そのピンの先に置き、
  つながりも付く (線は要らない)。書けるのは 2 端子と 1 端子の部品。指す部品は下に書いてもよいが、互いを指し合うと断る
- **2 端子の 2 つめの番地は、1 つめからの向きとマスの数でも書ける** (`up1.5` `down2` `left2` `right2`。1 語で)
- `points:` に付けた名前は、**番地を書ける場所ならどこでも**使える

## 部品 (`parts:`)

| 形 | 書き方 | 例 |
| --- | --- | --- |
| 2 端子 | `ID: 種類 番地 番地 [値] [l=字] [i=字] [v=字]` | `R1: resistor 1,1 3,1 10k` |
| 1 端子 | `ID: 種類 番地 [値] [向き]` | `G1: ground 3,3` `VCC: vcc 1,1 5V` |
| 多端子 | `ID: 種類 番地 [向き] [型番]` | `U1: opamp 5,3 +up` |
| 機器 | マップ形式 (下記) | `type: device` |

- **向きのある部品は、先に書いた番地が + 側 (アノード)**。例外なし
- **向き**は回転 `r90` / `r180` / `r270` (時計回り) と左右反転 `mirror`。
  併記できる (`Q1: npn 1,1 r90 mirror`)。順は問わない。2 端子は番地の順が
  向きなので書かない。回せるのは多端子と `ground` (`vcc` `vee` は `r90` `r270` だけ)、反転できるのは多端子。
  例外は 3 つ — `dip4`〜`dip40` と `ground` は反転できず (字が鏡文字・左右対称)、
  `transformer` `transformer-ct` `transformer-ct2` は反転だけ (回すと巻線と鉄心がばらける)
- オペアンプだけ ± の上下 `+up` / `+down` を持つ。回転とは別の鍵なので併記できる
- `i=字` は電流の矢 (先に書いた番地 → 後の番地の向き)、`v=字` は電圧の符号
  (先に書いた番地が +)。字は ID と同じで先頭 1 文字が本体・残りが添字。
  **`v=` は値とも `i=` とも並べられない** (図の同じ側に出る)。
  極性のある部品で矢だけ返したいときは `i<=` `v<=`
- `l=字` は図に出るラベル (ID の代わり。ネット名は ID のまま)。`$…$` で囲むと
  数式の部分集合が使える — 英数字・`\dot{…}`・`\mathrm{…}`・添字 `_` だけ。
  **生の TeX は通らない** (読み直して組み直す)。`$…$` の中に空白は書けない
- **空白のある値は `"…"` で囲む**: `R1: resistor 1,1 3,1 "100k 1%"` (図は 100 kΩ 1%)。`l=` は `l="入力 1"`。
  囲まないと断る。続いた空白は 1 つに詰まる
- 値は種類から単位を補う (抵抗の `10k` → 10 kΩ)。数と接頭辞の組でない値 (`1N4148` `red` `DNP`) は
  書いたとおりに出て、単位は付かない。使える字は英数字と
  半角の記号 (`,` と `=` を除く)、日本語と欧文の字と記号 (漢字、`é` `ü` `·` `©` `€`、`°` `µ` `Ω` `±` `①` `㎑` `→` `※` など。フォントに字形のある字)
  (`l=` `i=` `v=` と `device` の `label:` も同じ)
- **日本語は値・`l=` `i=` `v=`・`device` の `label:`・注釈・題に書ける。ID・`points:` の名前・ピンの名前には書けない**
  (英数字と `_` `-`)。ハングル・絵文字・東欧のラテン文字 (`Ł` など) は書けない。値の `,` `=` は全角 (`，＝`) で書く (注釈と題では半角も書ける)。
  `\` `$` `{` `}` `#` も字として出る。**空白のあとの `#`・頭の `[` `{` `!` `*` `&` `|` `"`・`:` と空白の並びを含む行は引用符で囲む** (YAML の決まり。
  `R1: "resistor 1,1 3,1 #5"`)。字の範囲は文法の「使える字と言語」
- **素の数でよいのは抵抗 (Ω) と電圧源 (V) だけ。** C・L・水晶・電流源は接頭辞が要る
  (`47p` `100n` `10u` / `100u` `10m` / `16M` / `1m`。`47` は断る)。単位まで書いた `47pF` は
  `47p` と同じ。接頭辞は小文字の `k` (`100K` は断る)
- **抵抗値は `4.7k` と書く。** `4k7` `8k2` `2R2` も読み、`4.7k` と同じ 4.7 kΩ で出る。
  抵抗値の字 (数字・`.`・接頭辞) だけでできているのに読めない値 (`8.2kk` `1meg`) は断る。
  型番 (`GL5528`)・記号 (`R` `2R`)・定格 (`1/2W`) は書いたとおりに出る
- **LED の色は値に書く**: `D1: led 3,1 3,3 red`。綴りはブレッドボード・基板の図と同じ
  (`red` `green` `blue` `yellow` `white` `orange`、赤外 LED は `ir`)。回路図では記号の脇に字で出るだけで、
  記号の色は変わらない。型番を書いてもよい (`D1: led 3,1 3,3 OSR5JA3Z74A`)
- ピンは名前で指す (`Q1.B` `U1.out` `U1.1`)
- **機器 (モジュール) はマップ形式**。ピンの名前は `pins:` に並べた順に箱の上から。
  名前でも番号でも指せる (`M1.TRIG` = `M1.2`)。使わないピンは ERC が言わない

```yaml
parts:
  M1:
    type: device
    at: 2,3
    label: HC-SR04              # 任意。箱の中の名前
    pins: [VCC, TRIG, ECHO, GND]
    turn: mirror                # 任意。1 行形式と同じ語
```

- ネットリストの箱のピンは図に刷った名前で出る (`U1.GP0` `J1.VBUS` `M1.ECHO`)
- **型番の表に無い IC も、マップ形式でピンに名前を付けられる** (`dipN` `sipN`。基板のフェンスと同じ決まり)。
  `U1: {type: dip8, at: "6,4", label: XYZ123, pins: [OUT, IN-, IN+, GND, NC, NC, EN, VCC]}`。1 番から順にピンの数だけ書く。`NC` は `dipN` だけ何本でも
- **型番の表にある機器は `model:` で書ける** (`model: NRF24L01+`)。`pins:` を書かなければ表の全部、書けば使うピンだけ (表に無い名前は断る)、`label:` を書かなければ箱の名前は型番。`type: ic3` も `model: A3144` で 3 本が出る。表は文法リファレンスの「型番で書く」

### 種類

- 抵抗系 `resistor` `resistor-var` `potentiometer` `photoresistor`
  `thermistor` `thermistor-ntc` `thermistor-ptc` `varistor`
- 容量・コイル `capacitor` `capacitor-var` `ecap` `varicap` `inductor` `crystal`
  (`capacitor-var` は基板の図では、トリマが `capacitor/trimmer`、ポリバリコンが機器 `device`)
- ダイオード系 `diode` `led` `zener` `schottky` `photodiode` `diac`
  `thyristor` `triac`
- 電源 `vsource` `sine` `square` `triangle` `isource` `battery` `solar`
- 開閉・出力・計器 `switch` `switch-nc` `button` `button-nc` `reed` `fuse` `ferrite-bead` (フェライトビーズ。塗りつぶした箱) `motor` `tline` (伝送線路。値は Z0)
  `lamp` `speaker` (値は Ω) `speaker-piezo` (圧電。値は `20n` か型番) `mic` `short` `ammeter` `voltmeter` `ohmmeter` `wattmeter`
  `galvanometer` `detector`
- 1 端子 `port` `antenna` `ground` `vcc` `vee`
  (`vcc` / `vee` は電圧を書ける: `VCC: vcc 1,1 5V` で図に `+5V`、ネットは `VCC`。
  `port` は向きを書ける: `CLK: port 1,1 in` / `Q: port 9,1 out` / `D0: port 1,5 inout` で、端子に触れた線に矢)
- 能動 `npn` `pnp` `nigbt` `pigbt` `nmos` `pmos` `njfet` `pjfet`
  `nmos-e` `pmos-e` `nmos-d` `pmos-d` `nmos-dg` (デュアルゲート。ピン 4 本: `G1` `G2` `D` `S`) `opamp` `transformer` `transformer-ct` (2 次に中点 `CT`) `transformer-ct2` (両側に中点 `ACT` `BCT`) `phototransistor`
- 論理 `and` `or` `nand` `nor` `xor` `xnor` `not` `buffer` `spdt` `slide-switch`
  (IC のゲートは ID の末尾の大文字が回路 + 型番: `U1A: nand 3,3 74HC00` でピンの番号 1・2 → 3 が添わる。`U1B` は 4・5 → 6)
  `dip4` `dip6` `dip8` `dip14` `dip16` `dip18` `dip20` `dip24` `dip28` `dip40`
- ブザー・イヤホン `buzzer` `earphone` (スピーカーの記号で描く。イヤホンの値は Ω)、クリスタルイヤホン `earphone-crystal` (値は `20n` か型番)
- SMA コネクタ `sma` (ピンは `1` 中心導体 / `2` 外皮)
- 三端子レギュレータ `regulator` (ピンは `in` `gnd` `out`。番号でも可)
- ピンを働きで並べた IC `ic` (型番が要る: `NE555` `TLC555` `CD4511B` `74HC163` `74HC154` `62256` と 74HC の `74HC161` `74HC595` `74HC164` `74HC165` `74HC194` `74HC138` `74HC139` `74HC157` `74HC153` `74HC151` `74HC573` `74HC574` `74HC273` `74HC245` `74HC283` `74HC85` `74HC393` `74HC4040` `74HC4060` `74HC74` `74HC174` `74HC193` `74HC4051` `74HC4052`、4000 系の `CD4040B` `CD4013B`、アナログの `SA612` (ミキサ) `LM386` (パワーアンプ)。電源が上・GND が下・入力が左・出力が右。
  ピンは箱の中心から半マス刻み。向きは書けない。基板には無い)
- KiCad の記号 `kicad` (記号の参照「ライブラリ/記号」が要る: `U1: kicad 5,4 Timer/NE555P`。値はその後ろに書く: `R1: kicad 5,3 Device/R 10k`。**内蔵の記号と、`.tommie-fence/kicad/` へ写した記号** (`part-card vendor-kicad ライブラリ/記号`) が描ける。公式ライブラリの索引 (`part-card kicad-fetch`) がある機械と、ライブラリを置いた MCP サーバーでは、写していない記号も描く (読んだ記号を言う。残すなら写す)。内蔵:
  `Device/R` `Device/C` `Device/C_Polarized` `Device/L` `Device/D` `Device/D_Zener` `Device/D_Schottky` `Device/LED` `Diode/1N4148` `Transistor_BJT/2N3904` `Transistor_BJT/2N3906` `Transistor_BJT/PN2222A` `Transistor_BJT/2SC1815` `Transistor_BJT/2SA1015` `Transistor_FET/2N7000` `Transistor_FET/2N7002` `Transistor_FET/BS170` `Transistor_FET/BSS84` `Transistor_FET/IRF540N` `Transistor_FET/IRF9540N` `Regulator_Linear/L7805` `Regulator_Linear/L7905` `Timer/NE555P` `Amplifier_Operational/LM358` `Amplifier_Operational/LM324` `Amplifier_Operational/LM741` `Amplifier_Operational/NE5532` `Amplifier_Operational/NJM4556A` `Amplifier_Operational/TL071` `Amplifier_Operational/TL072` `Amplifier_Audio/LM386` `Comparator/LM393` `74xx/74HC00` `74xx/74HC02` `74xx/74HC04` `74xx/74HC14` `74xx/74HC74` `74xx/74HC85` `74xx/74HC86` `74xx/74HC123` `74xx/74HC138` `74xx/74HC164` `74xx/74HC165` `74xx/74HC193` `74xx/74HC240` `74xx/74HC244` `74xx/74HC245` `74xx/74HC273` `74xx/74HC595` `74xx/74HC4051` `74xx/74HC4060` `74xx/74LS00` `MCU_Microchip_ATmega/ATmega328P-P` `Analog_ADC/MCP3008` `Driver_Motor/L293D` `Transistor_Array/ULN2003A` `Isolator/ISO7721D` `Sensor/DHT11`
  と、計算できる汎用の `Device/` の `Battery` `Battery_Cell` `R_Potentiometer` `Thermistor_NTC` `R_US`、`Switch/` の `SW_Push` `SW_SPST` `SW_SPDT`、`Jumper/` の `Jumper_2_Open` `SolderJumper_2_Open`、`Simulation_SPICE/` の `D` `NPN` `PNP` `NMOS` `PMOS` `NMOS_Substrate` `PMOS_Substrate` `NJFET` `PJFET` `VDC` `IDC` `VSIN` `VPULSE` `VPWL` `ISIN` `IPULSE` `IPWL` `NPN_Substrate` `PNP_Substrate` `ESOURCE` `GSOURCE` `SWITCH` `TLINE` `VOLTMETER_DIFF` `Potentiometer` `OPAMP`。
  形は KiCad のまま、線と字は自前。**KiCad の 2.54 mm が番地の 0.25** (既定の `pitch`) なので、ピンは 0.25 刻みの番地に乗る。
  ピンは番号 (`U1.3` `U1.A1`。束ねた `[1,15]` はどの番号でも) か名前 (`U1.OUT`。対応する部品カードがあればその名前、無ければ KiCad の名前)。
  **ユニットに分かれた記号は ID の末尾の大文字で選ぶ** (`U2A: kicad 9,7 Amplifier_Operational/LM358` が 1 つ目、`U2C` が電源。電源を描き忘れると `check` が言う)。
  向きは多端子と同じ `r90` / `r180` / `r270` / `mirror` (`U1A: kicad 5,3 r180 mirror …` で `-` 入力が上、出力は右のまま)。基板には無い。記号は KiCad の公式ライブラリの写し (CC-BY-SA 4.0))
- 3 ピンの IC `ic3` (同じ箱。ピンは `1` `2` `3`、マップ形式の `pins:` で名前を付けられる)
- セラミックフィルタ `ceramic-filter` (同じ箱。ピンは `in` `gnd` `out`。番号でも可。基板では `sip3` + `SFU455B`)
- ピンヘッダ (ピンは番号)
  `sip2` `sip3` `sip4` `sip5` `sip6` `sip8` `sip10` `sip20` `sip40`
- USB コネクタ (ピンは `VBUS` `GND` `D+` `D-`、Type-C は `CC1` `CC2` も。番号でも可)
  `usb-a` `usb-c`
- ターミナルブロック (ピンは番号 `1` `2` …。ねじの頭を描いた箱)
  `terminal2` `terminal3` `terminal4`
- マイコンボード (ピンは実物の印字で `U1.GP0`。図には `01 GP0` と番号も出る)
  `pico` `pico-w` `pico2` `pico2-w` `arduino-nano` `esp32-devkitc` `esp32-s3-devkitc-1` `tang-nano-9k` `tang-nano-20k` (FPGA。ピンは `IO38` など)
- ピンに名前のある部品 (名前でも実物のピンの番号でも可。下の表)
  `relay` `photocoupler` `photocoupler6` `seg7` `seg7x4` `dip-switch4` `dip-switch8`

略記 (人が打つための短い綴り。AI に書かせるときは正式名): `r` `c` `l` `d` `i` `v` `dc` `ac` `gnd` `op` `ec` `pot` `ldr` `ntc`
`ptc` `xtal` `cfilter` `scr` `bat` `sw` `btn`

### ピンの名前

| 種類 | ピン |
| --- | --- |
| `npn` / `pnp` | `B` `C` `E` |
| `phototransistor` | `C` `E` |
| `nigbt` / `pigbt` | `G` `C` `E` |
| FET 各種 | `G` `D` `S` |
| `opamp` | `+` `-` `out` |
| `transformer` | `A1` `A2` `B1` `B2` |
| `transformer-ct` | `A1` `A2` `B1` `CT` `B2` |
| `transformer-ct2` | `A1` `ACT` `A2` `B1` `BCT` `B2` |
| 2 入力ゲート | `a` `b` (`1` `2`) / `out` |
| `not` / `buffer` | `in` / `out` |
| `spdt` | `in` (`c`) / `1` `2` |
| `slide-switch` | 同上 (記号も同じ) |
| `dipNN` | `1` 〜 ピンの本数。型番が下の表にあれば印字の名前でも (`U1.TRIG` = `U1.2`)。マップ形式の `pins:` で書いた名前でも (`sipNN` も) |
| `ic` | 型番の印字の名前 (`U1.TRIG`) か番号 (`U1.2`)。`dipNN` と同じ |
| `nmos-dg` | `G1` `G2` `D` `S` (`gate1` `gate2` `drain` `source` でも。`G` だけは断る) |
| `device` | `pins:` に書いた名前 (`1` 〜 本数でも可) |
| `relay` | `A1` `A2` / `COM1` `NC1` `NO1` / `COM2` `NC2` `NO2` |
| `photocoupler` | `A` `K` / `C` `E` |
| `photocoupler6` | `A` `K` / `C` `E` (4N35。DIP の番号は `1` `2` / `5` `4`。NC とベースは描かない) |
| `seg7` | `a` 〜 `g` `dp` `COM1` `COM2` |
| `seg7x4` | `a` 〜 `g` `dp` `DIG1` 〜 `DIG4` (OSL40562-LR。DIP の番号でも可、`DIG1` = `12`) |
| `dip-switch4` / `dip-switch8` | `A1` 〜 / `B1` 〜 (k 番のスイッチは `Ak`–`Bk`。DIP の番号でも可) |
| `potentiometer` | `w` |
| `thyristor` / `triac` | `g` |

**DIP のピンの名前の表** (型番を書くと箱の中に `1 GND` `VCC 8` のように名前と番号が出る。
大文字小文字は問わないが、綴りは完全一致。ネットリストは名前で出る)。
表に無い型番は番号だけで描き、お知らせが出る。2 本以上に刷られた名前 (`NC` `GROUND`) は番号で指す。

**表に無い型番は、部品カードで足せる** — コードを書かずに `.tommie-fence/parts/型番.part.yaml` を置く
(書き方は [part-card](../../part-card/README.ja.md))。図 1 枚だけなら、カードを書かずに `type: dip8` `sip4` のマップ形式の `pins:` で名前を書ける。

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

## 配線 (`wires:`)

| 演算子 | 引き方 |
| --- | --- |
| `--` | 2 点をまっすぐ (斜めもそのまま) |
| `-\|` | 先に横、それから縦 |
| `\|-` | 先に縦、それから横 |

- 端点は番地かピン (`U1.out`)。2 端子の部品の端は `R1.1` `R1.2`、極性のある部品は `D1.A` `D1.K` `V1.+` `V1.-` でも。電源・GND・`port` などの記号は名前だけ (`G1`。同じ名前が 2 つあれば番地で)。**3 つ以上つないで書ける** (`1,2 -- 3,2 |- U1.+`)
- 図の上で 3 つ以上の向きに分かれる所 (T 字など) には、分岐の黒丸が自動で付く
- **ピンへは `|-` か `-|` で引く** (`--` だと斜めに入る)。中心線に出るピン
  (`B` `C` `E` / `G` `D` `S` / `out` / `in`) へ軸を揃えて引くときだけ `--` でよい
- **DIP・ボード・`device`・`sipN`・7 セグのピンは番地に乗る**。刻みは pitch 2 で 0.25 マス、
  pitch 1.2 で 0.4 マス。奇数本は真ん中のピン、偶数本は真ん中の上のピンが箱の行
  (`pico2 6,3` の 18〜20 番は 5・5.25・5.5)。その行の番地へは `--` でもまっすぐ
- ピンへ引いた線の途中には当てられない。当てたい番地を通る配線に分ける
- 線が、つながっていないピンの先を通ると、図ではつながって見える (お知らせで言う)。別の行か列へ回す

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

## 注釈 (`notes:`)

| 書き方 | 何が出るか |
| --- | --- |
| `- circle 部品IDか番地 [色]` | 囲む丸 |
| `- box 番地 番地 [色] [solid]` | 枠 (既定は破線、`solid` で実線) |
| `- arrow 起点 終点 [色]` | 指し棒 |
| `- line 起点 終点 [色]` | 直線 (矢なし。罫線に使える) |
| `- text 番地 [語]: 文字` | 図に重ねる字 |
| `- source 番地 [語]` | フェンスの中身そのもの |

- 語は順不同。色 `red` / `blue` / `green` / `orange`、図の線と同じ色は `ink`、
  大きさ `tiny` / `small` / `normal` / `large` / `huge`、
  寄せ `left` / `center` / `right`、太字 `bold`
- 行送り `tight` / `loose` は `source` にだけ書ける (既定はその中間)
- 字に `:` を含むときは `"…"` で囲む (YAML がマップとして読むため)
- 注釈は回路の一員ではない (ネットリストにも黒丸にも数えない)

## 題 (`title:`)

- `title: 図01 circuit フェンスの書き方` の 1 行。図の左上に載る
- 大きさ・太さ・色は選べない (`large` の太字、図のほかの文字と同じ色)
- 60 文字まで。折り返さない
- **`notes:` の字では置けない** (番地は `1,1` が最上段で、その上が無い)

## 見た目 (`style:`)

| 項目 | 値 | 既定 |
| --- | --- | --- |
| `theme` | `auto` / `light` / `dark` / `mono` | `auto` |
| `grid` | `on` / `off` [大きさ] [色] | `off` |
| `grid-to` | 番地 | 使っている範囲 |
| `pitch` | 0.5〜5 (cm) | `2` |
| `standard` | `american` / `european` / `jis` (現行の JIS C 0617。電験の図) | `american` |
| `wire-width` | 0.2〜4 (pt) | `0.8` |
| `width` | 120〜4000 (ドット) | 読み手の字に合わせる |
| `stamp` | `on` / `off` | `on` |
| `debug` | `on` / `off` (お知らせを出す) | `on` |
| `ink-color` / `paper-color` / `grid-color` | `"#rgb"` / `"#rrggbb"` | テーマの色 |

`grid: on large red` のように、`on` のあとへ行と列の番号の大きさと色を
順不同で書ける (語は注釈と同じ並び。変わるのは字だけで、点は `grid-color`)。

テーマだけなら `style: dark` の 1 行でよい。
**色は `"…"` で囲む** (`#` から先は YAML のコメント)。
処理系の版は既定で右下に刻む。消すなら `stamp: off` (**字は書かない**。処理系が埋める)。
`debug: off` はお知らせ (描けてはいるが思ったとおりには出ない、の類) を伏せる。
**読めなかった行は伏せられない**。`check` は off でも言う。

## よく踏むところ

- `ink-color: #333` → 値が消える。`"#333"` と囲む
- `- text 1,2: R1: resistor 1,1 3,1` → YAML がマップとして読む。字を `"…"` で囲む
- `U1.+ -- 3,3` → 斜めに入る。`U1.+ |- 3,3` と書く
- 部品 ID と `points:` の名前は重ねられない (注釈の指し先が決まらない)
- 番地の形 (`1,1`) は `points:` の名前に使えない

## 確かめる

```bash
circuit-fence check <ファイルかディレクトリ...>   # 描かずに確かめる (ERC つき)
circuit-fence --version
```

`check` は図を描かず、読めなかった行とネットリストだけを出す (速い)。
意図して空けたピンは `unused:` に並べると言われない (`unused: [U1.5, U1.7]`。部品に無いピンは断り、つながっているピンは言う)。
読めなかった行があれば 0 以外で終わる。
`--version` は処理系の版を出す。

図を書き出すのは `render` (`.svg` が出る。`.tex` の書き出しはなくなった)。

## 計算のための値 (`spice:`)

SPICE のネットリストに書き出すための欄 (任意。図には出ない)。回すのは fence-mcp の `fence_simulate` か、`circuit-fence spice` で出した `.cir`。

```text
spice:
  analysis: ac dec 50 10 1M   # 下の表から 1 つ
  in: V1                      # 利得の分母の電源 (波の電源が 1 つなら省ける)
  out: out                    # 見る節点 = port か points: の名前 (out という端子があれば省ける)
  temp: 85                    # 回す温度 (℃)。省けば 27
  V1: freq=1k offset=2.5      # 部品の ID: 鍵=値 …
```

| `analysis:` | 分かること |
| --- | --- |
| `op` / `ac dec 50 10 1M` / `tran 1u 5m` | 動作点 / 利得と位相 / 時間波形 |
| `dc V1 0 5 100m` / `dc V1 0 5 100m I1 0A 50u 10u` | 電源を振った特性 / 2 つめの電源ごとの線の族 |
| `dc temp -40 85 5` | 温度を振った特性 (2 つめにも `temp` を書ける) |
| `fft 1u 20m` | 高調波とひずみ率 (dBV。`freq=` が要る) |
| `noise dec 10 10 100k` | 出口の雑音・入口に直した雑音・部品ごとの割合 |
| `pz` / `tf` / `sens` | 極と零点 / 直流の利得と入出力抵抗 / どの部品が出口の直流に効くか |
| `disto dec 5 100 100k` | 小さい振幅での 2 次・3 次のひずみ |
| `sp dec 20 1M 1G` | S パラメータ (口は 50 Ω。`V1: z0=75` で替える) |

- **SPICE の行は書かない** (`.ac` も `1Meg` も断る)。`1M` は 1 メガ。時間は `1u` `5ms`
- 鍵: 波の電源 `freq=` `offset=` `phase=` `ac=` (`square` は `duty=25%`)、`vsource` `isource` の折れ線 `pwl=0:0,1m:5` (時刻:高さ)、`switch` `button` `state=on/off` (必須)、`spdt` `slide-switch` `state=out1` (共通の端とつながるピン。必須)、
  `potentiometer` `pos=50%`、半導体 `model=2SC1815`、`opamp` `gbw=3M` `vp=5 vn=0` (電源の電圧。書くと出力が振り切れる)、`transformer` `lp=2u ls=8u k=0.99` (必須)、`speaker` など `r=8`、
  容量 `ic=5V`・コイル `ic=10mA` (時間波形の始めの値。書くと動作点を求めずに始める)
- `out:` に電流計の ID を書くと、`dc` でその電流を見る (特性曲線)。`tran` では、置いた電流計の電流も波形になる
- メーカーなどの `.model` は、`fence_simulate` の `models` で渡す (`BAS16` → `.model BAS16 D(IS=2.52n …)`。数は SPICE の読み方)。`.subckt` 〜 `.ends` も渡せる (式も読む)。
  足の名前が図と違えば、`.subckt` の足の順に `Q1: nodes=E,B1,B2` と図のピンの名前を書く (推測しない)。何回路もある IC は組を `;` で並べる
- 波の電源の図の値は振幅 (0-p)。`tran` と `fft` では `freq=` が必須
- `ground` が要る
- **計算できる IC** (代表値の簡単なモデル): `LM358` `LM324` `TL071` `TL072` `TL082` `LM741` `NE5532` `NJM4556A` `MCP6002`、比較器の `LM393` (出力はオープンコレクタなので、引き上げの抵抗が要る)、`NE555` `TLC555` (`dip8` `dip14` `ic` `kicad` で描く。電源の足もつなぐ)。
  `TL074` `TL081` `TL084` `MCP6001` `MCP6004` `LM339` `LM555` は `kicad` だけ (`dip14` などでは断る)、
  `regulator` の `7805` `7812` `78L05` など 78xx・78Lxx と `LM317` (`gnd` の足が ADJ)。
  UJT の `2N2646` `2N2647` は KiCad の記号で描く (`Q1: kicad 5,4 Device/Q_NUJT_BEB 2N2646`。足は `Q1.E` `Q1.B1` `Q1.B2`。`tran` で回し、`CE: ic=0V` を書く)
- KiCad の記号 (`kicad`) も、抵抗・容量・ダイオード・トランジスタ・MOSFET・スイッチ・`Simulation_SPICE/` の `NPN` `OPAMP` `VSIN` などは計算できる。制御電源は利得を後ろに (`E1: kicad 5,3 Simulation_SPICE/ESOURCE 10`)、`SWITCH` は `thr=2.5`、`TLINE` は `td=10n z0=50`、`VPWL` は `pwl=`。値は記号の後ろ (`R1: kicad 5,3 Device/R 1k`)、開閉は `spice:` (`SW1: state=on`)
- ほかの IC・ロジック・マイコン・機器が 1 つでもあれば断る。**外して周りだけを計算するなら `U1: state=off`** (足は開いたまま)。マイコンの出力の代わりは、電源か `square` を描いてつなぐ

## 想定どおりのお知らせ (`expect:`)

わざと壊した見本や、範囲の外を見せる図では、お知らせが出るのが正しい。
`style: check: off` で黙らせると本当に壊れたときにも何も出ないので、**理由を添えて承知する**。

```text
expect:
  - match: 開いています
    why: わざとそう描いた理由
```

- `match` はお知らせの文の一部 (部分一致)。1 つの `match` が何行に当たってもよい。数が入る所は避ける
- **`why` は必須** (理由の無い承知は黙らせるのと変わらない)
- 当たったお知らせは**図の下の帯とマップの帯に出ない**。CLI の `check` では `[想定どおり: 理由] …` の形で出て、ふつうのお知らせとは別に数える。VS Code の Problems では一覧に出ない Hint になる (点に乗せれば理由が読める)。図は変わらない
- **当たらない `expect:` はお知らせで言う** (`expect: の「…」に当たるお知らせが出ていません (直ったなら消します)`)。承知だけが古びて残らない
- **エラーには効かない** (図が出ないものを想定どおりとは言わない)
- ERC のお知らせは `check` のときだけ出るので、`render` では ERC に当てる承知を古びたと言わない
