# copper フェンス 早見表

**1 画面に収めた全形式。** LLM に書かせるときは、これをそのままプロンプトに貼る。
詳しい説明と図は [01-syntax.md](01-syntax.md)。

## かたち

````text
```copper
title: 図01 バイアスティー     # 任意。図の題 (文章から「図01」と指す)
board: 40x20mm               # 幅x高さ + 単位 (mm / cm)。基材と地も書くなら下の「基板」のマップ
f: 2.4G                      # 任意。設計の周波数。書くと線路の字に電気長 (度) が付く
lang: ja                     # 任意。図の中の固定の字 (部品表の見出しなど)。ja (既定) / en
copper:                      # 名前: 形 …。触れ合う形は 1 つの島 (ネット)
  L1: line 0,6 40,6 3.06mm
  VCC: pad 26,15 4x4mm
  G1: pad 35,15 4x4mm
  V1: via 35,16
parts:                       # 名前: 種類[/姿] 置き方 [向き] [値]
  J1: sma left 6 RF
  J2: sma right 6 RF+DC
  C1: capacitor/1608 14,6 100p
  L2: inductor VCC 26,6 100nH
  C2: capacitor VCC G1 100n
  PWR:                       # 基板の外の機器だけ入れ子で書く
    type: device
    at: 30,28
    label: 電源 5V
    pins: + -
wires:                       # - 端 -- 端 [色]。島どうしのジャンパと、機器からの線
  - PWR.+ -- VCC red
  - PWR.- -- G1 black
notes:                       # 任意。図に重ねる印と字
  - dim 0,2 40,2
style: light                 # 任意。テーマ名か、下の「見た目」のマップ
```
````

一番外側に書けるキーは `board:` `f:` `lang:` `title:` `copper:` `parts:` `wires:` `notes:` `style:` `expect:`
(と、複数の基板の `sheets:` `links:`)。`check` はこの図に次のネットリストを返す — **本文の回路と数で合わせてから図を見る**。

```text
L1   : J1.1, C1.1
GND  : J1.2, J2.2, C2.2, PWR.-
L1~2 : J2.1, C1.2, L2.2
VCC  : L2.1, C2.1, PWR.+
```

## 番地と長さ

| 書くもの | 形 | 例 |
| --- | --- | --- |
| 点 (番地) | `x,y` — mm の素の数。原点は基板の左上、x は右、y は下。小数 2 桁・整数 3 桁まで | `20,10` `12.5,3.25` `-12,15` |
| 長さ | **必ず `mm` を付ける** (素の数 `3` は断る) | `3.06mm` `0.3mm` |
| 大きさ | `幅x高さmm` | `4x4mm` `12x1mm` |
| 周波数 (`f:`) | 接頭辞 k・M・G を付ける (後ろに `Hz` を付けてもよい)。素の数は断る。1MHz〜100GHz | `2.4G` `2400M` `1.575GHz` `433M` |
| 名前 | 英数字と `_` `-` で 32 字まで。**島と部品と機器は同じ名前の並び** (重ねられない) | `L1` `VCC` `J1` |

- **素の数のままでよいのは番地だけ** — 点と、SMA の辺に沿った位置 (`sma left 10`)。無次元の比誘電率 (`er: 4.4`) も素の数
- 文字の番地は無い (格子の無い基板)。形は基板の中に収める (縁は含む)。基板の外を指せるのは注釈・部品の端 (20mm まで) と機器の中心 (60mm まで)

## 基板 (`board:`)

```yaml
board:
  size: 30x12mm      # 幅x高さ (mm か cm)。辺は 5〜200mm。既定 40x20mm
  h: 1.6mm           # 基材の厚さ。0.1〜10mm。既定 1.6mm
  er: 4.4            # 比誘電率。1〜20。既定 4.4
  ground: both       # 地の在りか。back (既定) / front / both / none
  cut: 0.3mm         # 表が地の基板で島のまわりに切る溝。0.05〜100mm。既定 0.5mm
title: 図02 表も裏も地の板 (CPWG)
copper:
  L1: line 0,6 30,6 1.6mm
```

| `ground:` | 地 | 図 | 線路の Z0 |
| --- | --- | --- | --- |
| `back` | 裏がベタ (表は線路だけ残す) | 基材の上に銅 | マイクロストリップ |
| `front` | 表の残り (裏は使わない) | 銅の上に溝 | CPW |
| `both` | 表の残りと裏 | 銅の上に溝 | CPWG |
| `none` | 無い | 基材の上に銅 | 出さない |

- **`board:` を書かなければ 40x20mm・h 1.6mm・εr 4.4・back で描き、お知らせで言う。** マップに `size:` が無いときも同じ
- 図の下の 1 行に基板の実寸・基材・地と、**この基板で 50Ω になる幅** (既定の基板で 3.06mm) が出る。`f:` を書けば λg/4 も

## 銅の形 (`copper:`)

| 形 | 書き方 | 意味 |
| --- | --- | --- |
| `line` | `line 点 点 … 幅 [gap 溝]` | 線路。**縦横だけ**の折れ線 (点は 2〜20) と幅。`gap 0.3mm` は表が地の基板の溝 (既定は `cut`) |
| `pad` | `pad 中心 [幅x高さ]` | 矩形の島。大きさの既定は 4x4mm |
| `via` | `via 中心 [穴の径]` | 島を裏の地へ落とす穴。径の既定は 0.8mm |
| `slot` | `slot 中心 幅x高さ` | 地の切り欠き (銅ではない)。大きさは必須 |

```yaml
board: 40x20mm
title: 図03 線路・島・via・切り欠き
f: 2.4G
copper:
  L1: line 0,8 20,8 20,14 40,14 3.06mm   # 折れ線。字は「L1 3.06mm 50.0Ω」+ 電気長
  S1: line 30,14 30,4 1.5mm              # 幅を変えるなら線路を分け、端を触れ合わせる (1 つの島)
  P1: pad 8,15 3x3mm
  V1: via 8,15.5                         # P1 に触れている → P1 を裏の地へ落とす
  X1: slot 10,3 12x1mm
```

- 斜めの区間は断る (残りの区間は描く)。平行に向かい合う線路の隙間は測って図に出る
- `via` が効くのは裏に地のある基板 (`back` `both`)。`front` `none` ではお知らせ。表が地の基板でどの銅にも触れない via は地の一部
- 線路の幅・溝・隙間が 0.3mm 未満だと「…細すぎます」とお知らせ (エッチングなら正しい図なので止めない)

## 部品 (`parts:`)

置き方は種類と姿で決まる。**面実装の姿 (`/1608` など) を書けば中心の点、書かなければ端 (島の名前か点)。**

| 種類 | 書き方 | ピン | 例 |
| --- | --- | --- | --- |
| 端面 SMA | `sma 辺 位置 [値]` | `1` 中心導体、`2` 外皮 (地へ) | `J1: sma left 10 CH0` |
| 面実装 2 ピン | `種類/姿 中心 [向き] [値]` | `1` `2` (極性のある物は `1` がアノード) | `C1: capacitor/1608 20,10 10p` |
| 面実装 SOT | `種類/姿 中心 [向き] [値]` | `1` `2` `3` (SOT-89 のタブは `2`) | `U1: ic3/sot89 20,11.75 SPF5189Z` |
| 箱 | `box 中心 幅x高さ ピンの数 [向き] [値]` | 左の辺を上から、右の辺を下から。1〜64 本 | `U1: box 30,15 4x3mm 4 SAW` |
| ピンのある 2 ピン | `種類[/姿] 端 端 [値]` | `1` `2` (極性のある物は先に書いた端がアノード) | `R1: resistor P1 P2 51` |
| 多ピン (3〜4 本) | `種類[/姿] 端 端 端 [端] [向き] [値]` | 種類ごとの名前 (下の「多ピン」の括弧)。端はその順 | `Q1: transistor B1 C1 E1 2SC1815` |
| 基板の外の機器 | 入れ子 (`type: device`) | `pins:` に書いた名前 | 下の「基板の外の機器と配線」 |

- 辺は `left` `right` `top` `bottom`。SMA の位置は辺に沿った mm (素の数) で、角から 3.175mm 以上離す。中心導体は縁から 1mm で銅に乗る
- 向きは `r90` `r180` `r270` (時計回り) と `mirror` (左右を裏返す)。値は残りの語 (60 字まで)

### 種類と姿 (`種類/姿`)

```text
端面 SMA    sma  (姿: female-edge (既定)  male-edge)
チップ      resistor capacitor inductor bead led         姿: 1608 2012 3216
ダイオード   diode zener schottky varicap                 姿: sod123 sod323 do214ac
SOT        transistor ic3 regulator                     姿: sot23 sot346 sot89
多ピン      transistor (B C E)  mosfet (G D S)  regulator (IN GND OUT)   姿: to92 (既定) to220
            mmic (IN GND OUT GND2。GND2 は SOT-89 のタブ)             姿: sot89
箱          box  (姿は無い)
ピンのある   resistor capacitor inductor led diode zener schottky varicap crystal buzzer
            photoresistor thermistor thermistor-ntc thermistor-ptc varistor photodiode
            phototransistor diac reed fuse lamp
ピンの姿     capacitor/ceramic film electrolytic tantalum   resistor/quarter half
            diode・zener・schottky/do35 do41   inductor/axial radial
            led・phototransistor/3mm 5mm   crystal/hc49 cylinder
略記        r=resistor c=capacitor l=inductor d=diode q=tr=transistor reg=regulator
            xtal=crystal ec=ecap=capacitor/electrolytic
```

- `bead` `ic3` は面実装だけ (姿が要る)。`mosfet` `mmic` は多ピンだけ (`mmic` は姿が `sot89` でも端 4 つで置く)。別名 (`0603` `s-mini`) は受けず「`0603` は `1608` と書きます」と言う

### 面実装 — 線路の上のチップは線路を切る

```yaml
board: 40x20mm
title: 図04 直列・シャント・SOT-89
copper:
  L1: line 0,10 16,10 3.06mm
  N1: line 16,10 18.5,10 0.8mm
  N2: line 21.5,10 24,10 0.8mm
  L2: line 24,10 40,10 3.06mm
  G1: pad 20,11.6 1.6x4.4mm
  V1: via 20,12.8
  G2: pad 32,13.5 3x2mm
  V2: via 32,14
parts:
  J1: sma left 10 IN
  J2: sma right 10 OUT
  C1: capacitor/1608 8,10 100p       # 線路の上 → L1 を切って直列 (後ろ半分のネットは L1~2)
  U1: ic3/sot89 20,11.75 SPF5189Z    # SOT と箱は切らない。線路は自分で分けて書く
  C2: capacitor/1608 32,12 r90 1p    # 線路と直角 (r90) → 切らずに G2 (via で地) へ落とすシャント
```

### ピンのある部品 — 島から島へ渡す (Manhattan)

```yaml
board: 50x24mm
title: 図05 Manhattan の島に載せたエミッタ接地
copper:
  VIN: pad 5,4 4x4mm
  IN: pad 5,14 4x4mm
  B1: pad 16,14 4x4mm
  VCC: pad 16,4 4x4mm
  C1: pad 28,6 4x4mm
  E1: pad 28,20 4x4mm
  V1: via 28,21                     # E1 を裏の地へ
  OUT: pad 42,6 4x4mm
parts:
  C3: capacitor IN B1 100n          # 端は島の名前か点 (26,6 のように線路の上の点も書ける)
  R1: resistor VCC B1 470k
  R2: resistor VCC C1 4.7k
  Q1: transistor B1 C1 E1 2SC1815   # B C E の順。ネットリストは Q1.B Q1.C Q1.E
  C4: capacitor C1 OUT 100n
wires:
  - VIN -- VCC red                  # 島どうしのジャンパ (2 つの島が 1 つのネットになる)
```

- 多ピンの胴は端の重心に置かれる。端が一直線に並ぶと胴が線に重なるので 1 つをずらす。向きは書かなければピンがいちばん短くなる向き

## 基板の外の機器と配線 (`wires:`)

```yaml
board: 40x20mm
title: 図06 基板の外の機器
copper:
  L1: line 10,10 40,10 3.06mm
  G1: pad 4,16 4x4mm
  V1: via 4,17
parts:
  J2: sma right 10 OUT
  GEN:
    type: device           # 必ず書く (入れ子で書けるのは機器だけ)
    at: -14,10             # 必須。箱の中心 x,y (基板の外。60mm まで)
    label: 信号源           # 任意。既定は名前そのまま
    pins: OUT GND          # 必須。空白区切りか YAML の並び。空白と , は不可、12 字・32 本まで
    face: right            # 任意。ピンを出す辺 left / right / top / bottom。既定は基板のいる側
wires:
  - GEN.OUT -- L1 yellow   # 機器のピンは 名前.ピン。機器からの線だけは線路の名前を端にできる
  - GEN.GND -- G1 black
```

- 配線は `- 端 -- 端 [色]` を **1 行に 2 端だけ** (`A -- B -- C` とつないで書けない)。端は島 (`pad` `via`) の名前・点・機器のピン
- **線路は配線ではなく `copper:` に書く** (幅が要る)。ふつうのジャンパは線路の名前を端にできない — 点 (`26,6`) で書く
- 色: `red black white gray` (`grey` も可) `orange yellow green blue purple brown pink`。書かなければ既定の線色
- 配線は銅を作らない。機器のピンは配線を書かないとどこにもつながらない (ERC が言う)。裏から見た図には機器も配線も出ない

## 注釈 (`notes:`) と見た目 (`style:`)

```yaml
board: 40x20mm
title: 図07 注釈と見た目
copper:
  L1: line 0,12 40,12 3.06mm
notes:
  - mark 20,12                  # 点を囲む丸
  - box 14,9 26,15 blue         # 2 点を対角にした枠
  - arrow 30,3 30,10 red        # 1 つ目から 2 つ目への矢
  - dim 0,4 40,4                # 寸法線。長さ (mm) は 2 点から測って出る (書かない)
  - text 22,17: 周りの銅を剥がす
  - text 2,18 red r90: 縦の字     # 向きの語 (r90 r180 r270) は text だけ
  - text 20,-3: 1 行目\n2 行目    # \n で改行 (120 字・8 行まで)。基板の外にも書ける
  - parts                       # 部品表を図の下に (1 つだけ)
  - source                      # フェンスの中身を図の下に (1 つだけ)
style:                          # 名前 1 つなら style: dark とも書ける
  theme: dark                   # light (既定) / dark / mono
  width: 800                    # 図の横幅 (px)。120〜4000。既定は実寸なり (2.54mm = 20px)
  grid: on                      # 1mm の方眼
  back: on                      # 裏から見た図を下に出す
  stamp: on                     # 右下に処理系の版を刻む
  check: on                     # ERC を掛ける
  debug: on                     # お知らせを図の下に出す
```

注釈の語は色だけ (配線と同じ色の名前)。`text` だけは字を `:` の後ろに書く。
`style:` の `on` / `off` の既定は全部 `on`。`debug: off` でも読めなかった行は出る。

## 複数の基板 (`sheets:` と `links:`)

```yaml
title: 図08 アンプとフィルタ        # 外側の title: は各枚の題の頭に付く
board: 30x20mm                   # 外側の board: style: f: lang: は、枚が書かなかったときの既定
f: 433M
sheets:
  - name: アンプ                  # 枚の名前 (空白と . は不可)。書かなければ 1枚め 2枚め …
    copper:                      # 枚の中は 1 枚の図と同じ書き方
      L1: line 0,10 30,10 3.06mm
    parts:
      J1: sma left 10 IN
      J2: sma right 10
  - name: フィルタ
    board: 40x20mm
    copper:
      L2: line 0,10 40,10 3.06mm
    parts:
      J3: sma left 10
      J4: sma right 10 OUT
links:
  - アンプ.L1 フィルタ.L2 yellow    # 枚の名前.ネットの名前 を 2 つ以上 (J2 と J3 を同軸でつなぐ)。色は任意
```

- 一番外側に書けるのは `title:` `sheets:` `links:` `board:` `style:` `expect:` `f:` `lang:` だけ。`copper:` `parts:` `wires:` `notes:` は枚の中
- `links:` のネットの名前は島の名前 (`L1`) か `GND`。併せたネットは 1 つになり、ネットリストの名前は `枚の名前.ネットの名前` (`アンプ.L1`)
- 部品の名前は図全体で 1 つ (2 つの枚に同じ `R1` はエラー)。**3 枚まで**を勧める (4 枚以上はお知らせ)

## 確かめ方と、言われること

`copper-fence check <ファイル>` は図を書かずに**ネットリスト**と言うことだけを出す (読めない行があれば終了コードは 1)。
読めなかった行は行番号・行の中身・綴りの下の印つきで返る。**基板は必ず描く** (読めた所まで)。

- ネットは 3 種類 — **島** (最初に書いた形の名前。チップで切れた後ろ半分は `L1~2`)、**地** (`GND`)、どこにも乗っていないピン (`N1` …)
- SMA の外皮は基板の地へ (地の無い基板では自分だけのネット)。ピンが 1 本も乗っていない島はネットリストに出ない
- **ERC** (読めた上で、組むと動かない所。止めずに描く): ピンの下に銅が無い / SMA の中心導体が表の地に触れる /
  同じ部品の 2 本が同じ銅 / 配線の端の下に銅が無い / 機器のピンがどこにもつながっていない / 手で切れない細さ (0.3mm 未満)。
  読めなかった行があるうちは掛けない (そう言う)

| 言われること | 直し方 |
| --- | --- |
| 単位を付けます (40x20mm) / 単位 mm を付けます (3mm) | 大きさ・幅・溝・穴の径に `mm` |
| f: の周波数に接頭辞がありません | `2.4G` `433M` (素の数は断る) |
| L2 の 0,2 → 10,6 が斜めです | 縦横の区間に折る |
| 名前が重なっています / 名前に使えません | 島・部品・機器で別の名前。英数字と `_` `-` |
| 0603 は 1608 と書きます | 姿は表の綴りで |
| transistor は端を 3 つ書きます | 多ピンは端をピンの数だけ。面実装なら `transistor/sot23 中心` |
| 中心として読めません: P1 | 面実装の姿を付けたら中心の点。端で置くなら姿を外す |
| 線路の名前は端にできません | 線路の上の点を `x,y` で |
| (ERC) C2 の 1 番のピン (4.36,16) の下に銅がありません | ピンの下に島か線路を置く |

## 落とし穴

- **`board: 40x20` は断る。** perfboard では同じ綴りが穴の数になるので、黙って mm と読まない
- **線路の上の 2 ピンのチップは線路を切る** (切れ目は胴の長さの半分。1608 で 0.8mm)。切りたくないシャントは `r90` で直角に置く
- **`capacitor 20,10 10p` は面実装ではない** — 姿が無いのでピンのある部品として読まれ、`10p` が 2 つ目の端になって断られる
- **`text` の字は `:` の後ろ。** 字にコロンと空白の並びがあるなら後ろを囲む: `- text 20,18: "R1: 51"`
- 記号のピンの名前 (`+` `-`) は `pins: + -` と空白区切りで書く (YAML の並び `[+, -]` では読めない)
- SOT と箱のピンの落とし先は自分で島を置く (ピンの下に銅が無ければ ERC)
- 接頭辞は k・M・G だけ (`2.4m` は読まない)。`f:` は 1MHz 以上
- 数の上限: `copper:` の形 200・部品 100・基板の外の機器 30・配線 200・注釈 200

## 想定どおりのお知らせ (`expect:`)

わざと壊した見本や、範囲の外を見せる図では、お知らせが出るのが正しい。
`style: check: off` で黙らせると本当に壊れたときにも何も出ないので、**理由を添えて承知する**。

```text
expect:
  - match: 手で残すには細すぎます
    why: エッチングで作る幅なので細くてよい
```

- `match` はお知らせの文の一部 (部分一致)。1 つの `match` が何行に当たってもよい。数が入る所は避ける
- **`why` は必須** (理由の無い承知は黙らせるのと変わらない)
- 当たったお知らせは**図の下の帯とマップの帯に出ない**。CLI の `check` では `[想定どおり: 理由] …` の形で出て、ふつうのお知らせとは別に数える
- **当たらない `expect:` はお知らせで言う** (`expect: の「…」に当たるお知らせが出ていません (直ったなら消します)`)
- **エラーには効かない** (図が出ないものを想定どおりとは言わない)
