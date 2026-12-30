# circuit フェンスの書き方

Markdown の ` ```circuit ` フェンスに YAML を書くと、Markdown プレビュー
(`Ctrl+Shift+V`) で回路図になる。

1 画面に収めた早見表は [02-cheatsheet.md](02-cheatsheet.md)
(LLM に書かせるときはこの 1 枚を渡す)。

各フェンスの直後には、そのフェンスを描いた図 ([out/](out/)) を貼ってある。
GitHub のようにフェンスが描画されない場所で、ソースと図を対で読むためのもの。
プレビューではフェンス自体が図になるので、同じ図が 2 回見える。
作り直しは `npm run docs`。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図01 circuit フェンスの書き方
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
notes:
  - source 4,1 blue
style:
  grid: on
```

![図01 circuit フェンスの書き方](out/01-syntax-1.png)

書けるのは `title:` と `points:` と `parts:` と `wires:` と `unused:` と `notes:` と `style:` と、
図に出ない `spice:` (計算のための値) と `expect:` (想定どおりのお知らせ)。
ここに出てくる項目は 1 つずつ図にしてある ([../examples/README.md](../examples/README.md))。

## 番地

置く場所は**番地**で書く。座標も `\coordinate` も書かない。

- 番地は `x,y` = **列,行**。どちらも 1 始まりの数 (`1,1` が左上)
- 列は `1`〜`99` (左から右)、行は `1`〜`99` (上から下)
- **`,` の前後に空白を入れない** (部品の 1 行は空白で語を切るので、`1, 1` は 2 語に割れる)

グリッドの宣言は要らない。使った番地から図の大きさが決まる。
1 マスは 2cm 相当で、隣り合うマスの間に 2 端子部品が 1 個収まる。

番地は**数字で始まり `,` を含む**ので、部品 ID (`C1`)・ピン (`U1.5`)・値 (`4.7k`) と
字の形で分かれる。そのかわり、次の 2 つを守る。

- **値の欄に `,` を書かない。** `1,000` ではなく `1k` と書く (`,` を含む語は番地の形なので、断られる)
- **YAML のフロー形式 (`{ }` `[ ]`) では `,` が区切りになる。** 番地を書いた字は引用符で囲む
  (`parts: { R1: "resistor 1,1 3,1" }`、`wires: ["1,1 -- 3,1"]`)。囲み忘れると、
  割れた形を見つけて囲み方を返す。1 行ずつ書く形 (ブロック形式) なら囲まなくてよい

### 交点の間に置く

交点と交点の間に置きたいときは、**小数で書く**。小数は 4 桁 (1/10000) まで。

```text
1.5,1     列が 1 と 2 の間 (行はずれ無し)
1,1.5     行が 1 と 2 の間 (列はずれ無し)
1.5,1.5   行も列も間
2,1.25    2,1 から行だけ 1/4 (0.25) 下
3,2.7     3,2 から行だけ 0.7 下
```

**同じ場所の綴りは 1 つ。** `2.50,1` や `02,1` は通さず、`2.5,1` と書くよう返す。
同じ場所の綴りが 2 つあると、ネットの名前も図どうしの突き合わせもその分だけ揺れる。

**旧い綴り (`a1` `a1f5`) は読まない。** 0.34.0 までは行を英字で書いていた。旧い綴りを書くと
`a1f5 は旧い綴りです。1.5,1.5 と書きます` と直した綴りを返す。まとめて書き直すには
`scripts/migrate-address.mjs` (または core の `migrateCircuitFences`) を使う。

グリッド (`grid: on`) の点は**交点の上にだけ**打つ。間に置いた部品は、
点と点の間に乗る。

間を使うのは、**後から割り込ませたいとき**が主。`1,1` `2,1` `3,1` と並べた図の
`1,1` と `2,1` の間に部品を足したくなっても、後ろを全部振り直さずに `1.5,1` で
割り込める。ただし**間隔が詰まると記号も詰まる** — 2 端子部品は 1 マス
(既定で 2cm) に 1 個収まる大きさなので、`1,1` と `1.5,1` の間に置いた部品は
半分の幅に押し込まれる。狭いと感じたら `style: pitch` でマスのほうを広げる。

### 番地の代わりにピンを書く

部品の番地には、**ほかの部品のピン**も書ける。記号のピンは番地の目盛りに乗らないので、
その先に部品を置くときは、端数を数えずにピンの名前で書く。

```yaml
parts:
  Q1: npn 6,5 2SC1815
  RC: resistor Q1.C up1.5 2.2k
  VCC: vcc RC.2 5V
  RE: resistor Q1.E down1.5 470
  G1: ground RE.2
  C2: capacitor Q1.C right2 1u
  OUT: port C2.2
  IN: port 4,5
wires:
  - 4,5 -- Q1.B
```

- 書けるのは **2 端子と 1 端子の部品**。多端子の番地は記号の中心なので、ピンでは書けない
- 書いた端は、**そのピンにつながる** (配線は要らない)。番地だけが重なっても、ピンにはつながらない
- 2 端子の部品の端は `R1.1` (先に書いた番地) と `R1.2`。極性のある部品は `D1.A` `D1.K` `C1.+` `C1.-` でも書ける
- 指す部品は、下に書いてあってもよい。互いを指し合うと、場所が決まらないので断る
- 指された部品を動かすと、付いて行く

2 端子の**2 つめの番地**は、1 つめからの向きとマスの数でも書ける (`up1.5` `down2` `left2` `right0.5`)。
**離さずに 1 語で書く。** 1 つめを番地で書いた部品にも使える (`R1: resistor 1,1 right2 10k`)。

## 番地に名前を付ける (`points:`)

`名前: 番地` を書くと、**番地を書ける場所ならどこでも**その名前で書ける。
書かなくてもよい (番地をそのまま書けば今までどおり)。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図02 番地に名前を付ける
points:
  vin: 1,1
  fb:  2,2
parts:
  IN: port vin
  R1: resistor vin 2,1
  C1: capacitor 2,1 fb
  G1: ground fb
notes:
  - source 3,1 blue
style:
  grid: on
```

![図02 番地に名前を付ける](out/01-syntax-2.png)

同じ節点を何か所からも指すとき、**動かすときに直すのは `points:` の 1 行だけ**
になる。番地を何か所にも書いていると、1 か所だけ直し忘れても図は描けてしまい、
つながり方が変わったことに気づけない。

`points:` は `parts:` より下に書いてもよい (YAML のマップに順はない)。

### 名前の決まり

- 使える字は部品 ID と同じ (英数字と `_` `-`)
- **番地の形は使えない** (`"1,1": 5,3`)。どちらの意味で書いたのかを読む順で
  決めることになり、書いた人には見えない。`A1` `P1` `C1` は番地ではないので使える
- **部品 ID と同じ名前も使えない**。注釈の指し先は部品 ID でも番地でも
  書けるので、同じ名前があるとどちらを指したのか決められない

知らない名前を書いたときは、その名前を使った行を行番号つきで返す。

### ネットリストに出る名前

名前の乗った節点は、ネットリストにその名前で出る。
ポートやグラウンドが乗っているネットは**そちらが勝つ** — 図に見えている
名前のほうが、図と突き合わせるときに探しやすい。

順は グラウンド (`GND`) → ポート・電源レール → `points:` の名前 → `N1` から連番。

**箱のピンは、図に刷ってある名前で出る** (`U1.GP0` `J1.VBUS` `M1.ECHO`。名前を
刷らない DIP・ピンヘッダ・SMA は番号で `U1.5` `J1.2`)。書き手が番号で指しても
名前で出るので、図と突き合わせられる。トランジスタ (`Q1.B`) やオペアンプ
(`U1.out`) のように箱でない記号のピンは、書いたピンの名前のまま出る。

## 部品 (`parts:`)

`ID: 種類 番地 …` の 1 行で書く。ID は図に出るラベルであり、
ネットリストで端子を指す名前でもある。

**名前は全部の種類で図に出る。** 2 端子は記号の下、多端子は**ピンの無い辺**
(トランジスタなら右、ゲートや IC なら上) に添える。そこがほかの字や部品に掛かるときは、記号のまわりの空いている所へ動かして描く。出ないのは 2 つだけで、
どちらも回路図の決まりごと — 素の線 (`short`) は名札を掛ける記号が無く、
グラウンド (`ground`) には番号を振らない。

ピンの数で 3 通りに分かれる。**1 端子 → 2 端子 → 多端子**の順に並べてあり、
表の**部品番号は 112 種類の通し番号** (1 端子が 01〜04、2 端子が 05〜48、
多端子が 49〜100。あとから足した部品は 101 から順に振り、可変コンデンサが 108、アンテナが 109、イヤホンが 110、`ic` が 111、デュアルゲート MOSFET が 112)。番号は表と図を突き合わせるためのもので、
**フェンスには書かない** (書くのは種類の名前)。

### 1 端子の記号 — `ID: 種類 番地`

| 部品番号 | 種類 | 部品名 | 例 |
| --- | --- | --- | --- |
| 01 | `port` | 端子 (白丸 + 名前) | `IN: port 1,1` |
| 02 | `ground` | グラウンド | `G1: ground 3,3` |
| 03 | `vcc` | 電源レール (上向きの矢印 + 名前) | `VCC: vcc 1,1` |
| 04 | `vee` | 電源レール (下向きの矢印 + 名前) | `VEE: vee 4,3` |
| 109 | `antenna` | アンテナ | `ANT: antenna 1,1` |

`vcc` / `vee` は `r90` `r270` で横に倒せる。
`port` と `antenna`、`vcc` / `vee` は **ID がそのまま図に出て、乗っているネットの名前にもなる**
(`ground` は名前を出さず、ネットは `GND` になる)。

**`ground` だけは向きも書ける** (`G1: ground 3,3 r90`)。横から来た線に付けるときに
倒す。ほかの 4 つは上下がその記号の意味なので書けない
([回す・裏返す](#回す裏返す--r90-r180-r270-mirror))。

**この 4 つだけは同じ名前を何度でも書ける。** `VCC` を何か所にも描くのは回路図の
書き方そのもので、**同じ名前どうしは離して描いても同じ節点**として数える。
ほかの部品の ID は配線から指すための名前なので、重なると指せなくなる
(`R1` を 2 つ書けば今までどおり「二重に定義されています」と言う)。

```yaml
parts:
  VCC: vcc 1,1     # 図には VCC が 2 つ出て、
  VCC: vcc 1,5     # ネットは 1 つ (VCC)
  R1:  resistor 1,1 3,1
  R2:  resistor 1,5 3,5
```

**名前が違えば結ばない。** `5V` と `3V3` を書き分けたなら別のネットのままで、
つなぐなら配線を引く。グラウンドだけは名前を出さないので、**種類が同じなら**
離して描いても 1 つの節点として数える。

**電源レールには電圧を書ける** (`VCC: vcc 1,1 5V`)。図には ID の代わりに符号付きの電圧
(`vcc` は `+5V`、`vee` は `−5V`) が出て、**ネットの名前は ID のまま** (`VCC`)。
**同じ電圧を書いた `vcc` どうし (`vee` どうし) は、ID が違っても 1 つのネット**になる (図には同じ `+5V` が出る)。
電圧は単位の `V` まで、符号を付けずに書く (`5V` `3.3V`。素の `5` と `+5V` は断る)。書けるのは `vcc` と `vee` だけ。

```yaml
parts:
  VCC: vcc 1,1 5V  # 図には +5V、ネットは VCC
  VEE: vee 1,5 5V  # 図には −5V、ネットは VEE
```

**端子には信号の向きを書ける** (`CLK: port 1,1 in`)。語は 3 つで、図では**端子に触れた線**に
矢を描く (端子から 0.45 cm の所)。書かなければ今までどおり白丸だけ。

| 語 | 意味 | 矢 |
| --- | --- | --- |
| `in` | 入力 (外から回路へ入る信号) | 端子から回路へ向く |
| `out` | 出力 (回路から外へ出る信号) | 回路から端子へ向く |
| `inout` | 双方向 (バス、3 ステートの線) | 両向き (◄ ►) |

```yaml
parts:
  CLK: port 1,1 in     # 入力
  Q:   port 9,1 out    # 出力
  D0:  port 1,5 inout  # 双方向
  VM:  port 5,5        # 向きなし (分圧の中点・測定点など、向きを言えない節点)
```

- **矢の向きは線の向きで決まる。** 線が右へ出ていれば入力の矢は右向き、上へ出ていれば上向き。
  `|-` / `-|` で折れる線も、線に沿って測るので正しく向く。向きの語 (`r90`) は書かない
- 矢を描くのは**端子に触れた最初の線**だけ。線の無い端子には描かない (ERC が「どこにもつながっていない」と言う)
- **向きはネットリストに影響しない。** ネットの名前は ID のまま。同じ名前の端子を、片方は `out`、
  もう片方は `in` で描いてよい (図の左で出した信号を、右で受け直す書き方)
- 語は `in` `out` `inout` の 3 つだけ。`input` `io` のような別名は通さない。書けるのは `port` だけ

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図03 1 端子の記号
parts:
  IN:  port 3,2
  G1:  ground 6,2
  VCC: vcc 9,2
  VEE: vee 12,2
notes:
  - line 1.5,1.1 13.5,1.1 ink
  - line 1.5,3.1 13.5,3.1 ink
  - line 1.5,1.1 1.5,3.1 ink
  - line 4.5,1.1 4.5,3.1 ink
  - line 7.5,1.1 7.5,3.1 ink
  - line 10.5,1.1 10.5,3.1 ink
  - line 13.5,1.1 13.5,3.1 ink
  - text 3,1.4 blue center: 01 端子
  - text 3,2.7 blue center: "IN: port 3,2"
  - text 6,1.4 blue center: 02 グラウンド
  - text 6,2.7 blue center: "G1: ground 6,2"
  - text 9,1.4 blue center: 03 電源レール (+)
  - text 9,2.7 blue center: "VCC: vcc 9,2"
  - text 12,1.4 blue center: 04 電源レール (-)
  - text 12,2.7 blue center: "VEE: vee 12,2"
style:
  grid: off
```

![図03 1 端子の記号](out/01-syntax-3.png)

### 2 端子部品 — `ID: 種類 番地 番地 [値] [l=字] [i=字] [v=字]`

| 部品番号 | 種類 | 部品名 | 値の単位 | 例 |
| --- | --- | --- | --- | --- |
| 05 | `resistor` | 抵抗 | Ω | `R1: resistor 1,1 3,1 10k` |
| 06 | `resistor-var` | 可変抵抗 (2 端子) | Ω | `R2: resistor-var 1,1 3,1 10k` |
| 07 | `potentiometer` | ポテンショメータ (3 端子) | Ω | `P1: potentiometer 1,2 5,2 10k` |
| 08 | `capacitor` | コンデンサ | F | `C1: capacitor 3,1 3,3 100n` |
| 09 | `ecap` | 電解コンデンサ | F | `C2: ecap 5,1 5,3 100u` |
| 10 | `varicap` | バリキャップ | F | `D4: varicap 5,1 7,1 33p` |
| 11 | `inductor` | コイル | H | `L1: inductor 5,1 7,1 10m` |
| 12 | `photoresistor` | CdS セル | Ω | `R3: photoresistor 13,1 15,1` |
| 13 | `thermistor` | サーミスタ | Ω | `R4: thermistor 1,3 3,3 10k` |
| 14 | `thermistor-ntc` | NTC サーミスタ | Ω | `R5: thermistor-ntc 5,3 7,3 10k` |
| 15 | `thermistor-ptc` | PTC サーミスタ | Ω | `R6: thermistor-ptc 9,3 11,3` |
| 16 | `varistor` | バリスタ | (型番) | `R7: varistor 13,3 15,3 470V` |
| 17 | `crystal` | 水晶振動子 | Hz | `X1: crystal 9,1 11,1 16M` |
| 18 | `diode` | ダイオード | (型番) | `D1: diode 1,3 3,3 1N4148` |
| 19 | `led` | LED | 色か型番 | `D2: led 5,3 7,3 red` |
| 20 | `zener` | ツェナー | (型番) | `D3: zener 9,3 11,3 5V1` |
| 21 | `schottky` | ショットキー | (型番) | `D5: schottky 1,5 3,5 1N5819` |
| 22 | `photodiode` | フォトダイオード | (型番) | `D6: photodiode 5,5 7,5` |
| 23 | `diac` | ダイアック | (型番) | `D7: diac 9,5 11,5` |
| 24 | `thyristor` | サイリスタ (SCR) | (型番) | `T1: thyristor 1,4 5,4` |
| 25 | `triac` | トライアック | (型番) | `T2: triac 1,6 5,6` |
| 26 | `vsource` | 直流電源 | V | `V1: vsource 1,5 3,5 5` |
| 27 | `sine` | 交流電源 (正弦波) | V | `V2: sine 5,5 7,5 1` |
| 28 | `square` | 方形波電源 | V | `V3: square 13,5 15,5 5` |
| 29 | `triangle` | 三角波電源 | V | `V4: triangle 1,7 3,7 1` |
| 30 | `isource` | 定電流源 | A | `I1: isource 9,5 11,5 20m` |
| 31 | `battery` | 電池 | V | `B1: battery 1,7 3,7 9` |
| 32 | `solar` | 太陽電池 | V | `PV1: solar 5,7 7,7 0.6` |
| 33 | `switch` | スイッチ (a 接点) | (なし) | `S1: switch 5,7 7,7` |
| 34 | `switch-nc` | スイッチ (b 接点) | (なし) | `S2: switch-nc 9,7 11,7` |
| 35 | `button` | 押しボタン (a 接点) | (なし) | `S3: button 13,7 15,7` |
| 36 | `button-nc` | 押しボタン (b 接点) | (なし) | `S4: button-nc 1,9 3,9` |
| 37 | `reed` | リードスイッチ | (なし) | `S5: reed 5,9 7,9` |
| 38 | `fuse` | ヒューズ | (定格) | `F1: fuse 9,7 11,7 3A` |
| 39 | `lamp` | ランプ | (なし) | `P1: lamp 1,9 3,9` |
| 40 | `speaker` | スピーカー | 公称のインピーダンス (Ω) | `LS1: speaker 9,9 11,9 8` |
| 126 | `speaker-piezo` | 圧電スピーカー | F (静電容量) か型番 | `LS2: speaker-piezo 9,9 11,9 20n` |
| 41 | `mic` | マイク | (なし) | `MK1: mic 13,9 15,9` |
| 42 | `ammeter` | 電流計 | (なし) | `A1: ammeter 1,11 3,11` |
| 43 | `voltmeter` | 電圧計 | (なし) | `V5: voltmeter 5,11 7,11` |
| 44 | `ohmmeter` | 抵抗計 | (なし) | `M1: ohmmeter 9,11 11,11` |
| 45 | `wattmeter` | 電力計 | (なし) | `W1: wattmeter 13,11 15,11` |
| 46 | `galvanometer` | 検流計 | (なし) | `G1: galvanometer 1,13 3,13` |
| 47 | `detector` | 検出器 (交流ブリッジ) | (なし) | `D8: detector 5,13 7,13` |
| 48 | `short` | 素の線 (記号なし) | (なし) | `SH1: short 1,1 3,1 i=I` |
| 101 | `motor` | モータ | (なし) | `M1: motor 1,1 3,1` |
| 107 | `tline` | 伝送線路 | 特性インピーダンス (Ω) | `TL1: tline 1,1 5,1 50` |
| 108 | `capacitor-var` | 可変コンデンサ (バリコン) | F | `VC1: capacitor-var 3,1 3,3` |
| 110 | `earphone` | イヤホン | 公称のインピーダンス (Ω) | `EAR: earphone 9,1 9,3 32 l=$\mathrm{EAR}$` |
| 127 | `earphone-crystal` | クリスタルイヤホン | F (静電容量) か型番 | `EAR: earphone-crystal 9,1 9,3 20n l=$\mathrm{EAR}$` |
| 114 | `ferrite-bead` | フェライトビーズ | (型番) | `FB1: ferrite-bead 1,1 3,1 BL02RN2` |

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図04 2 端子部品
parts:
  R1:  resistor 2,2 4,2 10k
  R2:  resistor-var 5,2 7,2 10k
  P2:  potentiometer 8,2 10,2 10k
  C1:  capacitor 11,2 13,2 100n
  C2:  ecap 2,4 4,4 100u
  D4:  varicap 5,4 7,4 33p
  L1:  inductor 8,4 10,4 10m
  R3:  photoresistor 11,4 13,4
  R4:  thermistor 2,6 4,6 10k
  R5:  thermistor-ntc 5,6 7,6 10k
  R6:  thermistor-ptc 8,6 10,6
  R7:  varistor 11,6 13,6 470V
  X1:  crystal 2,8 4,8 16M
  D1:  diode 5,8 7,8 1N4148
  D2:  led 8,8 10,8
  D3:  zener 11,8 13,8 5V1
  D5:  schottky 2,10 4,10 1N5819
  D6:  photodiode 5,10 7,10
  D7:  diac 8,10 10,10
  T1:  thyristor 11,10 13,10
  T2:  triac 2,12 4,12
  V1:  vsource 5,12 7,12 5
  V2:  sine 8,12 10,12 1
  V3:  square 11,12 13,12 5
  V4:  triangle 2,14 4,14 1
  I1:  isource 5,14 7,14 20m
  B1:  battery 8,14 10,14 9
  PV1: solar 11,14 13,14 0.6
  S1:  switch 2,16 4,16
  S2:  switch-nc 5,16 7,16
  S3:  button 8,16 10,16
  S4:  button-nc 11,16 13,16
  S5:  reed 2,18 4,18
  F1:  fuse 5,18 7,18 3A
  P1:  lamp 8,18 10,18
  LS1: speaker 11,18 13,18
  MK1: mic 2,20 4,20
  A1:  ammeter 5,20 7,20
  V5:  voltmeter 8,20 10,20
  M1:  ohmmeter 11,20 13,20
  W1:  wattmeter 2,22 4,22
  G1:  galvanometer 5,22 7,22
  D8:  detector 8,22 10,22
notes:
  - line 1.5,1.1 13.5,1.1 ink
  - line 1.5,3.1 13.5,3.1 ink
  - line 1.5,5.1 13.5,5.1 ink
  - line 1.5,7.1 13.5,7.1 ink
  - line 1.5,9.1 13.5,9.1 ink
  - line 1.5,11.1 13.5,11.1 ink
  - line 1.5,13.1 13.5,13.1 ink
  - line 1.5,15.1 13.5,15.1 ink
  - line 1.5,17.1 13.5,17.1 ink
  - line 1.5,19.1 13.5,19.1 ink
  - line 1.5,21.1 13.5,21.1 ink
  - line 1.5,23.1 13.5,23.1 ink
  - line 1.5,1.1 1.5,23.1 ink
  - line 4.5,1.1 4.5,23.1 ink
  - line 7.5,1.1 7.5,23.1 ink
  - line 10.5,1.1 10.5,23.1 ink
  - line 13.5,1.1 13.5,23.1 ink
  - text 3,1.4 blue center: 05 抵抗
  - text 3,2.7 blue center small: "R1: resistor 2,2 4,2 10k"
  - text 6,1.4 blue center: 06 可変抵抗
  - text 6,2.7 blue center small: "R2: resistor-var 5,2 7,2 10k"
  - text 9,1.4 blue center: 07 ポテンショメータ
  - text 9,2.7 blue center small: "P2: potentiometer 8,2 10,2 10k"
  - text 12,1.4 blue center: 08 コンデンサ
  - text 12,2.7 blue center small: "C1: capacitor 11,2 13,2 100n"
  - text 3,3.4 blue center: 09 電解コンデンサ
  - text 3,4.7 blue center small: "C2: ecap 2,4 4,4 100u"
  - text 6,3.4 blue center: 10 バリキャップ
  - text 6,4.7 blue center small: "D4: varicap 5,4 7,4 33p"
  - text 9,3.4 blue center: 11 コイル
  - text 9,4.7 blue center small: "L1: inductor 8,4 10,4 10m"
  - text 12,3.4 blue center: 12 CdS セル
  - text 12,4.7 blue center small: "R3: photoresistor 11,4 13,4"
  - text 3,5.4 blue center: 13 サーミスタ
  - text 3,6.7 blue center small: "R4: thermistor 2,6 4,6 10k"
  - text 6,5.4 blue center: 14 NTC サーミスタ
  - text 6,6.7 blue center small: "R5: thermistor-ntc 5,6 7,6 10k"
  - text 9,5.4 blue center: 15 PTC サーミスタ
  - text 9,6.7 blue center small: "R6: thermistor-ptc 8,6 10,6"
  - text 12,5.4 blue center: 16 バリスタ
  - text 12,6.7 blue center small: "R7: varistor 11,6 13,6 470V"
  - text 3,7.4 blue center: 17 水晶振動子
  - text 3,8.7 blue center small: "X1: crystal 2,8 4,8 16M"
  - text 6,7.4 blue center: 18 ダイオード
  - text 6,8.7 blue center small: "D1: diode 5,8 7,8 1N4148"
  - text 9,7.4 blue center: 19 LED
  - text 9,8.7 blue center small: "D2: led 8,8 10,8"
  - text 12,7.4 blue center: 20 ツェナー
  - text 12,8.7 blue center small: "D3: zener 11,8 13,8 5V1"
  - text 3,9.4 blue center: 21 ショットキー
  - text 3,10.7 blue center small: "D5: schottky 2,10 4,10 1N5819"
  - text 6,9.4 blue center: 22 フォトダイオード
  - text 6,10.7 blue center small: "D6: photodiode 5,10 7,10"
  - text 9,9.4 blue center: 23 ダイアック
  - text 9,10.7 blue center small: "D7: diac 8,10 10,10"
  - text 12,9.4 blue center: 24 サイリスタ
  - text 12,10.7 blue center small: "T1: thyristor 11,10 13,10"
  - text 3,11.4 blue center: 25 トライアック
  - text 3,12.7 blue center small: "T2: triac 2,12 4,12"
  - text 6,11.4 blue center: 26 直流電源
  - text 6,12.7 blue center small: "V1: vsource 5,12 7,12 5"
  - text 9,11.4 blue center: 27 交流電源
  - text 9,12.7 blue center small: "V2: sine 8,12 10,12 1"
  - text 12,11.4 blue center: 28 方形波電源
  - text 12,12.7 blue center small: "V3: square 11,12 13,12 5"
  - text 3,13.4 blue center: 29 三角波電源
  - text 3,14.7 blue center small: "V4: triangle 2,14 4,14 1"
  - text 6,13.4 blue center: 30 定電流源
  - text 6,14.7 blue center small: "I1: isource 5,14 7,14 20m"
  - text 9,13.4 blue center: 31 電池
  - text 9,14.7 blue center small: "B1: battery 8,14 10,14 9"
  - text 12,13.4 blue center: 32 太陽電池
  - text 12,14.7 blue center small: "PV1: solar 11,14 13,14 0.6"
  - text 3,15.4 blue center: 33 スイッチ
  - text 3,16.7 blue center small: "S1: switch 2,16 4,16"
  - text 6,15.4 blue center: 34 b 接点スイッチ
  - text 6,16.7 blue center small: "S2: switch-nc 5,16 7,16"
  - text 9,15.4 blue center: 35 押しボタン
  - text 9,16.7 blue center small: "S3: button 8,16 10,16"
  - text 12,15.4 blue center: 36 b 接点ボタン
  - text 12,16.7 blue center small: "S4: button-nc 11,16 13,16"
  - text 3,17.4 blue center: 37 リードスイッチ
  - text 3,18.7 blue center small: "S5: reed 2,18 4,18"
  - text 6,17.4 blue center: 38 ヒューズ
  - text 6,18.7 blue center small: "F1: fuse 5,18 7,18 3A"
  - text 9,17.4 blue center: 39 ランプ
  - text 9,18.7 blue center small: "P1: lamp 8,18 10,18"
  - text 12,17.4 blue center: 40 スピーカー
  - text 12,18.7 blue center small: "LS1: speaker 11,18 13,18"
  - text 3,19.4 blue center: 41 マイク
  - text 3,20.7 blue center small: "MK1: mic 2,20 4,20"
  - text 6,19.4 blue center: 42 電流計
  - text 6,20.7 blue center small: "A1: ammeter 5,20 7,20"
  - text 9,19.4 blue center: 43 電圧計
  - text 9,20.7 blue center small: "V5: voltmeter 8,20 10,20"
  - text 12,19.4 blue center: 44 抵抗計
  - text 12,20.7 blue center small: "M1: ohmmeter 11,20 13,20"
  - text 3,21.4 blue center: 45 電力計
  - text 3,22.7 blue center small: "W1: wattmeter 2,22 4,22"
  - text 6,21.4 blue center: 46 検流計
  - text 6,22.7 blue center small: "G1: galvanometer 5,22 7,22"
  - text 9,21.4 blue center: 47 検出器
  - text 9,22.7 blue center small: "D8: detector 8,22 10,22"
style:
  grid: off
```

![図04 2 端子部品](out/01-syntax-4.png)

記号の上が部品番号と部品名、下が**その記号を出すために書いた 1 行そのもの**
([注釈](#注釈-notes) で重ねてある)。番号は上の表と同じ順で、
表と図を突き合わせるためのもの (フェンスには書かない)。

### 向きのある部品は、先に書いた番地が + 側

極性や向きのある 2 端子部品は、**先に書いた番地が + 側 (アノード)**。
覚えることはこれ 1 つで、記号ごとの例外はない。

| 種類 | 先に書いた番地が |
| --- | --- |
| `ecap` | + 側 (記号の平らな基板のほう) |
| `vsource` / `battery` / `solar` | + 側 |
| `diode` / `led` / `zener` / `schottky` / `photodiode` / `varicap` | アノード (三角形の底のほう) |
| `thyristor` | アノード |
| `isource` | 電流の**出どころ** (矢はここから後に書いた番地へ向く) |

`C2: ecap 5,1 5,3` なら 5,1 が +、`D1: diode 1,3 3,3` なら 1,3 がアノード。
逆に付けたいときは番地を入れ替えて書く。

`diac` と `triac` は向きのない部品なので、どちらに書いても同じ図になる。
交流電源 (`sine` / `square` / `triangle`) も同じ。

太陽電池 (`solar`) だけは circuitikz が電池と逆向きに描くので、
**こちらで向きを揃えている** (+ は先の番地)。

circuitikz の記号をそのまま使わず、**回路図の慣習の形に寄せている**ものが 4 つある。

- **丸い電源** (`vsource` / `sine` / `square` / `triangle`) — circuitikz は
  丸の中身を**縦置き前提で 90 度回して**描くので、横に引くと − が縦棒になり、
  波形も縦に寝る。丸だけの記号にして、+ と − や波形は自分で描いている。
  **波形は図に対していつも水平**なので、縦にも斜めにも置ける
- **計器 6 つ** (`ammeter` / `voltmeter` / `ohmmeter` / `wattmeter` / `galvanometer` / `detector`) — **丸に字だけ**で描く。
  circuitikz の電流計・電圧計は丸に指針の矢が入り、抵抗計は Ω が太字の数式で
  フォントが無くて**プロセスごと落ちる**。矢の無い記号に字を渡して 6 つ揃えた
- **伝送線路** (`tline`) — 円筒の記号 (circuitikz の `TL`)。値は特性インピーダンスで、
  抵抗と同じく Ω を補う。マイクロストリップや同軸を 1 本の線路として描く
  (copper フェンスの例の等価回路)。ブレッドボードとユニバーサル基板には無い — 線路は銅の形で、部品ではない
- **モータ** (`motor`) — 計器と同じ**丸に M**。circuitikz 1.0 のモータの記号
  (`elmech`) は書いても素の線しか描かないので使わない。図は下の図04 に無い
  (あとから足した)。[例の図](../examples/02-parts.md#モータ) を見る
- **可変抵抗** (`resistor-var`)・**可変コンデンサ** (`capacitor-var`) — 矢は
  **どう置いても右上を向く**。circuitikz は矢を記号と一緒に回すので、置いた向き
  (左右・上下。斜めは近いほう) ごとに返している。返し方はプレビューと書き出しで
  違うが、出る図は同じ。可変コンデンサはポリバリコン・トリマの記号で、
  バリキャップ (`varicap`、可変容量ダイオード) とは別物。基板の図では、トリマは
  `capacitor/trimmer` (ブレッドボード・ユニバーサル基板)、ポリバリコンは機器 (`device`) で書く。図は下の図04 に無い
  (あとから足した)。[例の図](../examples/02-parts.md#可変コンデンサ) を見る
- **NTC / PTC サーミスタ** — 記号の中の θ が小さすぎて字形が無く `#` で出る。
  素のサーミスタの記号にして、**区別は ID の下に字で書く**

`transformer` は**鉄芯つき**の記号で描く (circuitikz の既定は空芯)。
ピンの指し方は変わらない。

**中点タップ付きの `transformer-ct` (2 次だけ) と `transformer-ct2` (両側) は自前の形**で描く — circuitikz 1.0 には
タップ付きのトランスが無い。左に 1 次、右に 2 次で、巻線の真ん中から中点の線が外へ出る。実体配線図の 2 つ
(breadboard・perfboard) も同じ綴りで、穴を書く順が `A1 A2 B1 CT B2` / `A1 ACT A2 B1 BCT B2`。

### 2 端子でもピンを持つもの

ポテンショメータのワイパーと、サイリスタ・トライアックのゲートは、
**両端を番地で置いたうえで 3 本目を名前で指す**。書き方は 2 端子部品のままで、
ピンだけ `P1.w` `T1.g` のように呼ぶ。

| 種類 | ピン |
| --- | --- |
| `potentiometer` | `w` (`wiper`) |
| `thyristor` / `triac` | `g` (`gate`) |

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図05 3 本目の足を持つ 2 端子部品
parts:
  P1: potentiometer 2,3 4,3 10k
  T1: thyristor 5,3 7,3
  T2: triac 8,3 10,3
wires:
  - P1.w -- 3,2
  - T1.g |- 6,2
  - T2.g |- 9,2
notes:
  - line 1.5,1.1 10.5,1.1 ink
  - line 1.5,5.1 10.5,5.1 ink
  - line 1.5,1.1 1.5,5.1 ink
  - line 4.5,1.1 4.5,5.1 ink
  - line 7.5,1.1 7.5,5.1 ink
  - line 10.5,1.1 10.5,5.1 ink
  - text 3,1.4 blue center: 07 ポテンショメータ
  - text 3,4.7 blue center: "P1: potentiometer 2,3 4,3 10k"
  - text 6,1.4 blue center: 24 サイリスタ
  - text 6,4.7 blue center: "T1: thyristor 5,3 7,3"
  - text 9,1.4 blue center: 25 トライアック
  - text 9,4.7 blue center: "T2: triac 8,3 10,3"
style:
  grid: off
```

![図05 3 本目の足を持つ 2 端子部品](out/01-syntax-5.png)

ワイパーは記号の**真上**に出るので、そのまま `--` で上の番地へ引ける。
ゲートは横にずれた位置にあるので、ほかのピンと同じく `|-` で直角に入れる。

### 多端子部品 — `ID: 種類 番地 [向き] [型番]`

1 つの番地に記号を置き、ピンは名前で指す (`Q1.B` `U1.out`)。

| 部品番号 | 種類 | 部品名 | ピンの名前 |
| --- | --- | --- | --- |
| 49 | `npn` | バイポーラトランジスタ (NPN) | `B` `C` `E` (`base` `collector` `emitter`) |
| 50 | `pnp` | バイポーラトランジスタ (PNP) | `B` `C` `E` |
| 51 | `nigbt` | IGBT (N チャネル) | `G` `C` `E` (制御端子はゲート) |
| 52 | `pigbt` | IGBT (P チャネル) | `G` `C` `E` |
| 53 | `nmos` | MOSFET (N・簡易記号) | `G` `D` `S` (`gate` `drain` `source`) |
| 54 | `pmos` | MOSFET (P・簡易記号) | `G` `D` `S` |
| 55 | `njfet` | 接合型 FET (N) | `G` `D` `S` |
| 56 | `pjfet` | 接合型 FET (P) | `G` `D` `S` |
| 57 | `nmos-e` | MOSFET (N・エンハンスメント型) | `G` `D` `S` |
| 58 | `pmos-e` | MOSFET (P・エンハンスメント型) | `G` `D` `S` |
| 59 | `nmos-d` | MOSFET (N・デプレッション型) | `G` `D` `S` |
| 60 | `pmos-d` | MOSFET (P・デプレッション型) | `G` `D` `S` |
| 61 | `opamp` | オペアンプ | `+` `-` `out` |
| 62 | `transformer` | トランス | `A1` `A2` (1 次) / `B1` `B2` (2 次) |
| 63 | `and` | AND ゲート | `a` `b` (`1` `2`) / `out` |
| 64 | `or` | OR ゲート | `a` `b` / `out` |
| 65 | `nand` | NAND ゲート | `a` `b` / `out` |
| 66 | `nor` | NOR ゲート | `a` `b` / `out` |
| 67 | `xor` | XOR ゲート | `a` `b` / `out` |
| 68 | `xnor` | XNOR ゲート | `a` `b` / `out` |
| 69 | `not` | NOT ゲート | `in` / `out` |
| 70 | `buffer` | バッファ | `in` / `out` |
| 71 | `spdt` | 切り替えスイッチ | `in` (`c`) / `1` `2` |
| 72 | `slide-switch` | スライドスイッチ | 同上 (記号も同じ) |
| 73 | `dip4` | DIP の IC (4 ピン) | `1` 〜 `4` |
| 74 | `dip6` | DIP の IC (6 ピン) | `1` 〜 `6` |
| 75 | `dip8` | DIP の IC (8 ピン) | `1` 〜 `8` |
| 76 | `dip14` | DIP の IC (14 ピン) | `1` 〜 `14` |
| 77 | `dip16` | DIP の IC (16 ピン) | `1` 〜 `16` |
| 78 | `dip18` | DIP の IC (18 ピン) | `1` 〜 `18` |
| 79 | `dip20` | DIP の IC (20 ピン) | `1` 〜 `20` |
| 80 | `dip24` | DIP の IC (24 ピン) | `1` 〜 `24` |
| 81 | `dip28` | DIP の IC (28 ピン) | `1` 〜 `28` |
| 82 | `dip40` | DIP の IC (40 ピン) | `1` 〜 `40` |
| 83 | `buzzer` | ブザー | (2 端子) |
| 84 | `sma` | SMA コネクタ | `1` (`core`) / `2` (`gnd`) |
| 85 | `regulator` | 三端子レギュレータ | `in` (`1`) / `gnd` (`2`) / `out` (`3`) |
| 86 | `sip2` | ピンヘッダ (2 ピン) | `1` 〜 `2` |
| 87 | `sip3` | ピンヘッダ (3 ピン) | `1` 〜 `3` |
| 88 | `sip4` | ピンヘッダ (4 ピン) | `1` 〜 `4` |
| 89 | `sip5` | ピンヘッダ (5 ピン) | `1` 〜 `5` |
| 90 | `sip6` | ピンヘッダ (6 ピン) | `1` 〜 `6` |
| 91 | `sip8` | ピンヘッダ (8 ピン) | `1` 〜 `8` |
| 92 | `sip10` | ピンヘッダ (10 ピン) | `1` 〜 `10` |
| 93 | `sip20` | ピンヘッダ (20 ピン) | `1` 〜 `20` |
| 94 | `sip40` | ピンヘッダ (40 ピン) | `1` 〜 `40` |
| 95 | `usb-a` | USB Type-A コネクタ | `VBUS` `GND` `D+` `D-` (`1` 〜 `4`) |
| 96 | `usb-c` | USB Type-C コネクタ | `VBUS` `GND` `D+` `D-` `CC1` `CC2` (`1` 〜 `6`) |
| 121 | `terminal2` | ターミナルブロック 2P | `1` `2` |
| 122 | `terminal3` | ターミナルブロック 3P | `1` 〜 `3` |
| 123 | `terminal4` | ターミナルブロック 4P | `1` 〜 `4` |
| 97 | `pico` | Pico | `GP0` 〜 `VBUS` (実物の印字) |
| 98 | `pico-w` | Pico W | 同上 |
| 99 | `pico2` | Pico 2 | 同上 |
| 100 | `pico2-w` | Pico 2 W | 同上 |
| 117 | `tang-nano-9k` | Tang Nano 9K | `IO38` 〜 `IO63` と `3V3` `GND` `5V` (Sipeed のピン配置図の FPGA のピン番号に `IO`。`IO79`〜`IO86` は 1.8 V) |
| 124 | `tang-nano-20k` | Tang Nano 20K | `IO73` 〜 `IO76` と `3V3_19` `3V3_25` `GND20` `GND26` `GND39` `5V` (FPGA のピン番号に `IO`。スピーカーのパッドは箱の足にしない) |
| 128 | `arduino-nano` | Arduino Nano | `TX1` 〜 `VIN` (実物の印字。30 本。`GND4` `GND29` `RST3` `RST28` は番号で分ける) |
| 129 | `esp32-devkitc` | ESP32-DevKitC | `3V3` 〜 `GND38` (38 本。GPIO は `IO21`。`GND14` `GND32` `GND38` は番号で分ける) |
| 130 | `esp32-s3-devkitc-1` | ESP32-S3-DevKitC-1 | `3V3_1` 〜 `GND44` (44 本。GPIO は印字の数字に `IO` を付けて `IO4`) |
| 102 | `relay` | リレー | `A1` `A2` / `COM1` `NC1` `NO1` / `COM2` `NC2` `NO2` (DIP の番号でも可) |
| 103 | `photocoupler` | フォトカプラ | `A` `K` / `C` `E` (`1` 〜 `4`) |
| 118 | `photocoupler6` | フォトカプラ | 4N35 (DIP6)。`A` `K` / `C` `E` (DIP の番号は `1` `2` / `5` `4`。NC (3) とベース (6) は描かない) |
| 104 | `seg7` | 7 セグメント LED | `a` 〜 `g` `dp` `COM1` `COM2` (`1` 〜 `10`) |
| 119 | `seg7x4` | 4 桁 7 セグメント LED | `a` 〜 `g` `dp` `DIG1` 〜 `DIG4` (`1` 〜 `12`。`DIGk` は k 桁めの共通) |
| 105 | `phototransistor` | フォトトランジスタ | `C` / `E` (B は無い) |
| 106 | `ic3` | 3 ピンの IC | `1` (左) / `2` (下) / `3` (右)。マップ形式の `pins:` で名前を付けられる |
| 111 | `ic` | IC (ピンを働きで並べた箱) | 型番の印字の名前 (`TRIG` `THRES` …) か番号 (`1` 〜 本数)。`dipNN` と同じ |
| 125 | `kicad` | KiCad の記号 | 番号 (`1` 〜) か名前。名前は対応する部品カードの物 (無ければ KiCad の名前)。値に記号の参照が要る (`Timer/NE555P`) |
| 112 | `nmos-dg` | デュアルゲート MOSFET (N) | `G1` `G2` `D` `S` (`gate1` `gate2` `drain` `source` でも。`G` だけは断る) |
| 113 | `ceramic-filter` | セラミックフィルタ | `IN` (左) / `GND` (下) / `OUT` (右)。番号の `1` `2` `3` でも。略記 `cfilter` |
| 115 | `dip-switch4` | DIP スイッチ | `A1` 〜 `A4` / `B1` 〜 `B4` (`1` 〜 `8` でも可) |
| 116 | `dip-switch8` | DIP スイッチ | `A1` 〜 `A8` / `B1` 〜 `B8` (`1` 〜 `16` でも可) |
| 119 | `transformer-ct` | 中点タップ付きトランス (2 次) | `A1` `A2` (1 次) / `B1` `CT` `B2` (2 次。`CT` が中点) |
| 120 | `transformer-ct2` | 中点タップ付きトランス (両側) | `A1` `ACT` `A2` (1 次) / `B1` `BCT` `B2` (2 次。`ACT` `BCT` が中点)。ダイオードリングのミキサー (DBM) のトランス |

FET は**ピンの名前がどれも同じ**なので、記号だけ後から差し替えられる。
`nmos` / `pmos` はチャネルを 1 本で描いた簡易記号で、記事でよく使うのは
こちら。書き分けたいときだけ `-e` (エンハンスメント型。チャネルが切れる) と
`-d` (デプレッション型。チャネルがつながる) を使う。

どの FET にも矢が入るので、n 形か p 形かは矢の向きで読める。ただし
**矢の意味は 2 通りあり、n 形でも向きが揃わない**。接合型のゲートの矢と
`-e` / `-d` の基板の矢は **pn 接合の向き** (P から N へ) なので n が内を向き、
簡易記号 `nmos` / `pmos` のソースの矢は**電流の向き** (バイポーラのエミッタと
同じ読み方) なので n が外を向く。簡易記号は p にゲートの丸も付く。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図06 FET の記号
parts:
  J1: njfet 3,3
  J2: pjfet 6,3
  M1: nmos-e 9,3
  M2: pmos-e 3,7
  M3: nmos-d 6,7
  M4: pmos-d 9,7
wires:
  - 3,2 -| J1.D
  - 3,4 -| J1.S
  - 2,3 -| J1.G
  - 6,2 -| J2.S
  - 6,4 -| J2.D
  - 5,3 -| J2.G
  - 9,2 -| M1.D
  - 9,4 -| M1.S
  - 8,3 -| M1.G
  - 3,6 -| M2.S
  - 3,8 -| M2.D
  - 2,7 -| M2.G
  - 6,6 -| M3.D
  - 6,8 -| M3.S
  - 5,7 -| M3.G
  - 9,6 -| M4.S
  - 9,8 -| M4.D
  - 8,7 -| M4.G
notes:
  - line 1.5,1.1 10.5,1.1 ink
  - line 1.5,5.1 10.5,5.1 ink
  - line 1.5,9.1 10.5,9.1 ink
  - line 1.5,1.1 1.5,9.1 ink
  - line 4.5,1.1 4.5,9.1 ink
  - line 7.5,1.1 7.5,9.1 ink
  - line 10.5,1.1 10.5,9.1 ink
  - text 3,1.4 blue center: 55 接合型 FET (N)
  - text 3,4.7 blue center: "J1: njfet 3,3"
  - text 6,1.4 blue center: 56 接合型 FET (P)
  - text 6,4.7 blue center: "J2: pjfet 6,3"
  - text 9,1.4 blue center: 57 MOSFET (N・E 型)
  - text 9,4.7 blue center: "M1: nmos-e 9,3"
  - text 3,5.4 blue center: 58 MOSFET (P・E 型)
  - text 3,8.7 blue center: "M2: pmos-e 3,7"
  - text 6,5.4 blue center: 59 MOSFET (N・D 型)
  - text 6,8.7 blue center: "M3: nmos-d 6,7"
  - text 9,5.4 blue center: 60 MOSFET (P・D 型)
  - text 9,8.7 blue center: "M4: pmos-d 9,7"
style:
  grid: off
```

![図06 FET の記号](out/01-syntax-6.png)

ロジックゲートの入力は `a` `b` でも番号 (`1` `2`) でも呼べる。
`not` と `buffer` は入力が 1 本なので `in`。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図07 ロジックゲートの記号
parts:
  U1: and 3,2 7408
  U2: or 6,2 7432
  U3: nand 9,2 7400
  U4: nor 12,2 7402
  U5: xor 3,4 7486
  U6: xnor 6,4 74266
  U7: not 9,4 7404
  U8: buffer 12,4 7407
notes:
  - line 1.5,1.1 13.5,1.1 ink
  - line 1.5,3.1 13.5,3.1 ink
  - line 1.5,5.1 13.5,5.1 ink
  - line 1.5,1.1 1.5,5.1 ink
  - line 4.5,1.1 4.5,5.1 ink
  - line 7.5,1.1 7.5,5.1 ink
  - line 10.5,1.1 10.5,5.1 ink
  - line 13.5,1.1 13.5,5.1 ink
  - text 3,1.4 blue center: 63 AND
  - text 3,2.7 blue center: "U1: and 3,2 7408"
  - text 6,1.4 blue center: 64 OR
  - text 6,2.7 blue center: "U2: or 6,2 7432"
  - text 9,1.4 blue center: 65 NAND
  - text 9,2.7 blue center: "U3: nand 9,2 7400"
  - text 12,1.4 blue center: 66 NOR
  - text 12,2.7 blue center: "U4: nor 12,2 7402"
  - text 3,3.4 blue center: 67 XOR
  - text 3,4.7 blue center: "U5: xor 3,4 7486"
  - text 6,3.4 blue center: 68 XNOR
  - text 6,4.7 blue center: "U6: xnor 6,4 74266"
  - text 9,3.4 blue center: 69 NOT
  - text 9,4.7 blue center: "U7: not 9,4 7404"
  - text 12,3.4 blue center: 70 バッファ
  - text 12,4.7 blue center: "U8: buffer 12,4 7407"
style:
  grid: off
```

![図07 ロジックゲートの記号](out/01-syntax-7.png)

**IC の 1 回路を記号 1 つで描くときは、ピンの番号を添えられる** (`U1A: nand 3,3 74HC00`)。
**ID の末尾の大文字が IC の何番目の回路か** (`U1A` は 1 つ目、`U1B` は 2 つ目 …)。型番が
ピンの名前の表にあれば、記号のピンに **IC のピンの番号**が小さく添わる (`U1A` の入力が 1・2、出力が 3。
`U1B` は 4・5 → 6)。番号は表の印字 (`1A` `1B` `1Y`) から導くので、表に足せば使える型番が増える。
図の例は [examples/11-logic.md](../examples/11-logic.md) の図04。

- 番号が出るのは、型番が**ゲートの表** (74HC00・02・04・08・10・11・14・20・27・30・32・86・125・126・132 と、CD4000 系の 4001・4011・4069・4070・4071・4081・40106) にあり、
  ID が「数字 + 大文字 1 字」で終わるとき。型番が無い・表に無い・ID に回路の字が無いときは、今までどおり番号は出ない
- 回路の字が IC の回路の数を超えるとき (`U1E` の 74HC00 は A〜D まで)、記号の入力の数が回路と合わないとき
  (3 入力の 74HC10 を `nand` で描く) は、番号を添えずにお知らせを出す
- 向きを回しても、左右のピンの番号は線の上、上下のピンの番号は線の脇に出る
- `check` のネットリストの名前は変わらない (ピンは `U1A.in 1` のまま)。番号は図の飾り

DIP の IC は**ピンの本数が種類の名前に入っている** (`dip4` から `dip40` まで)。
**数は実体配線図のフェンス (breadboard / perfboard) と同じ表**にしてある —
同じ回路を回路図でも実体配線図でも書けるように。

**ブザーとイヤホンはスピーカーの記号で描いている。** circuitikz 1.0 にブザーの記号
(`buzzer` / `bell` / `piezo` / `sounder`) もイヤホンの記号も無いことを実機で確かめた。
2 端子の記号を自分で宣言する道は 1.0 では通らないので、同じ音を出す仲間の
記号を借りている。イヤホンの ID `EAR` は先頭 1 文字が本体・残りが添字の決まりで
E の添字 AR に組まれるので、`l=$\mathrm{EAR}$` で字を差し替える。

**スピーカーとイヤホンは 2 種類ずつを描き分ける。** `speaker` はコイルで動かすダイナミックスピーカーで、値は公称の
インピーダンス (`8` → 8 Ω)。`speaker-piezo` は圧電スピーカー (圧電サウンダ) で、箱の中に水晶の印が入る。
圧電はほぼコンデンサーで、インピーダンスが周波数で大きく変わる (20 nF なら 1 kHz で約 8 kΩ) ので、
値は静電容量か型番で書く。`speaker-piezo … 8` は取り違えと見て断る。
イヤホンも同じ分け方で、`earphone` は低インピーダンスのもの (`32` → 32 Ω)、`earphone-crystal` は
クリスタルイヤホン。ゲルマラジオのような電流の取れない回路では、どちらをつなぐかで結果が大きく変わる。
クリスタルは直流を通さないので、検波の後ろでは並列の抵抗 (100 kΩ など) も部品として書く。

**似た部品の選び方。** マップのパレットでマウスを載せたときと、MCP の `fence_parts` でも同じ文が出る。図には出ない。

| 種類 | 選び方 |
| --- | --- |
| `speaker` | コイルで鳴らすダイナミック型。値は公称のインピーダンス (8 → 8 Ω)。圧電なら speaker-piezo |
| `speaker-piezo` | 圧電型。ほぼコンデンサーなので、値は静電容量 (20n) か型番。直流では鳴り続けず、信号で鳴らす |
| `buzzer` | 発振回路入りなら、直流をつなぐだけで鳴る。信号で鳴らす圧電の素子は speaker-piezo |
| `earphone` | コイル型で低インピーダンス。値は 32 のように書く (32 Ω)。ゲルマラジオには earphone-crystal を使う |
| `earphone-crystal` | 圧電型で高インピーダンス。ゲルマラジオ向き。直流を通さないので、検波の後ろでは並列に抵抗を入れる |

**SMA コネクタの記号は宣言している。** 丸の中に中心導体、外周が外皮という
慣習どおりの形。ピンは **1 が中心導体 (左)、2 が外皮 (下)** で、実体配線図の
2 つと同じ決め方 (実物の外皮は 4 ピンだが、図とネットリストで意味を持つのは
中心と外皮の 2 つだけ)。**外皮の丸は中心導体が入る側を開けてある** —
閉じた丸にすると中心導体の線が縁を横切り、外皮 (アース) と中心が繋がって
見えるため。

三端子レギュレータ (`regulator`) とピンヘッダ (`sipN`) の記号も、
circuitikz に無いので**この拡張が宣言している**。レギュレータのピンは
名前でも番号でも書ける (`U1.in` も `U1.1` も同じ。実体配線図が番号で
書くため)。

ピンヘッダ (`sipN`) は**数は実体配線図の 2 つと同じ表**。回路図では箱の片側に
ピンが並ぶ形で、circuitikz に無いので**この拡張が記号を宣言している**
(ピンの数ごとに 1 つ、図に出てくるぶんだけ)。

**USB コネクタ (`usb-a` / `usb-c`) の記号も宣言している。** 箱の右にピンが並び、
左に**正面から見た差し込み口**を描く — Type-C は長丸、Type-A は角で、口の形で
種類が分かる。ピンの名前と順は**実体配線図の 2 つと同じ表**で、名前でも番号でも
書ける (`J1.VBUS` も `J1.1` も同じ。大文字でも小文字でもよい)。ピンは表の全部
(Type-A は 4 本、Type-C は 6 本) を出すが、**使わないピンは ERC が言わない** —
電源だけの回路で `D+` `D-` を毎回叱られないように。**オス・メスは描き分けない**
(ピンの意味は同じ。実体配線図では姿 `/male` `/female` で描き分ける)。
区別したいときは型番の欄に書く (`J1: usb-c 2,2 plug`)。

**ターミナルブロック (`terminal2` `terminal3` `terminal4`) も同じ箱。** 口の代わりに、ピンごとに
**ねじの頭** (丸に斜めの溝) を描く。ピンは番号 (`J1.1` `J1.2`) で、極の数だけ出る。
実体配線図の 2 つでは 5.08 mm ピッチの青い胴 (秋月の TB111 の 2P・3P) で描く。

マイコンボード (`pico` / `pico-w` / `pico2` / `pico2-w`、`arduino-nano` 30 本、`esp32-devkitc` 38 本、`esp32-s3-devkitc-1` 44 本) と FPGA ボード (`tang-nano-9k`、48 本。`tang-nano-20k`、40 本) も同じ表から出す。
**ピンは実物の印字で呼ぶ** (`U1.GP0`) — 40 本を番号で呼ぶと、手元のピンアウト図と
突き合わせられないため。箱の中には**名前とヘッダの番号を並べて**書く
(`01 GP0`、`02 GP1`)。番号は 2 桁に揃えて**常に箱の外側の端**に置くので、
左の列は番号が先、右の列は名前が先になる (`VBUS 40`)。

**リレー (`relay`)・フォトカプラ (`photocoupler`)・7 セグメント LED (`seg7` と 4 桁の `seg7x4`) は
ピンの名前と番号が実体配線図の 2 つと同じ表**から出る。名前でも番号でも書け
(`K1.COM1` も `K1.4` も同じ)、ネットリストには名前で出る。番号は実物のピンの番号
(リレーは G5V-2、フォトカプラは PC817 と 4N35 (`photocoupler6`)、7 セグは 5161AS、4 桁の 7 セグは OSL40562-LR)。リレーとフォトカプラは
circuitikz 1.0 に記号が無いので**この拡張が宣言している** — リレーは左にコイル、
右に c 接点 2 つ (電流が流れていない形)、フォトカプラは枠の中に LED と
フォトトランジスタ。7 セグはピンの名前を刷った箱 (機器と同じ形)。4 桁の 7 セグ (`seg7x4`) も同じ箱で、
ピンは `a`〜`g` `dp` と桁ごとの共通 `DIG1`〜`DIG4` (DIG1 が左端の桁。`DS1.DIG1` = `DS1.12`)。
**リレーと 7 セグの使わないピンは ERC が言わない** (リレーは 2 回路のうち 1 つしか
使わないのが普通)。
**DIP スイッチ (`dip-switch4` / `dip-switch8`) は開閉スイッチを連の数だけ縦に並べた箱**で、
左の辺に `A1`〜、右の辺に `B1`〜 を上から並べる。k 番のスイッチは `Ak` と `Bk` の間の開いた接点で、
ピンどうしは部品の中でつながない (使わないスイッチのピンは ERC が言わない)。図は [../examples/17-named-chips.md](../examples/17-named-chips.md)。

**フォトトランジスタ (`phototransistor`) は `C` と `E` の 2 ピン**。砲弾型の実物に
合わせてベースの線を消し、光の矢を左から入れる (circuitikz 1.0 の `npn` に
`photo` と `nobase`)。名札は矢の出る辺を避ける。図は
[../examples/03-multi-terminal.md](../examples/03-multi-terminal.md) の図07。

**回しても反転しても名前は読める向きのまま。** 上下の辺に来たピンは縦に書く
(横のままだと隣の名前と重なる)。DIP と違って反転も書ける — ピンの名前は図に
差し込むので、鏡文字にならない。
**型番がピンの名前の表にあれば、ピンに名前が出る** (`U1: dip8 6,4 NE555`)。名前はデータシートの
印字 (`TRIG` `THRES` `DISCH` `CONT`) で、箱の中に**名前と番号を並べて**書く — 番号は
マイコンボードと同じく常に箱の外側の端 (`1 GND`、`VCC 8`。14 ピン以上は `01 Q5` と 2 桁)。
ピンは**名前でも番号でも**指せ (`U1.TRIG` も `U1.2` も同じ。大文字小文字は問わない)、
ネットリストには名前で出る。表にある型番は [02-cheatsheet.md](02-cheatsheet.md) の「ピンの名前」の節。
型番は完全一致で引く (`TL071` と `TL072` は並びが違うので、接尾辞を削って探さない)。
**表に無い型番・ピンの本数が合わない型番は、今までどおり番号だけ**で描き、お知らせで言う
(表に無い IC のピンに名前を出すなら、マップ形式で [`pins:` を書く](#表に無い-ic-のピンに名前を付ける--dipn-sipn-の-pins))。型番を書かなければ何も言わない。
2 本以上に同じ名前が刷られたピン (TL071 の `NC`) は、名前では指せない (番号で指す)。

**回路図ではピンを働きで並べた箱 `ic` も使える** (`U1: ic 10,7 TLC555`)。`dip8` と同じ IC を、
ピンの実物の順ではなく**働きで 4 辺に振って**描く — 正の電源は上、GND は下、入力・制御は左、
出力は右、結ぶことの多いピンは隣どうし (KiCad の部品記号の規約 KLC S4.2 と同じ置き方)。
DIP の姿だと 555 の 2 と 6、4 と 8 を結ぶ線が箱の外を大回りして交差するが、`ic` なら箱の横で済む。

- **デュアルゲート MOSFET `nmos-dg`** (`Q1: nmos-dg 5,4 3SK291`) は箱ではなく**記号**で描く — 丸の中にチャネルの棒 1 本と
  ゲートの基板 2 枚、基板の矢はチャネルへ向く (N チャネル)。circuitikz 1.0 に無いので自前で宣言した形。
  ピンは `G1` (信号、左下) `G2` (バイアス・AGC、左上) `D` (上) `S` (下)。`gate1` `gate2` `drain` `source` でも書ける。
  `G` だけでは G1 か G2 か分からないので断る。**D と S は番地の列に乗る**ので `--` でまっすぐ引ける。
  ゲートは番地の行から上下に 0.3 cm ずれているので、`-|` / `|-` で引く (`4,5 -| Q1.G1`)。
  どちらのゲートかは形では読めないので、図には `G1` `G2` の名前が出る。型番は記号の下。向きはほかの FET と同じく書ける。
  基板では専用の種類を持たず、変換基板に載せた形を `dip4` (2 列) か `sip4` (1 列) に型番 `3SK291` を添えて書く (ピンは `G1` `G2` `D` `S`)
- **セラミックフィルタ `ceramic-filter`** (`CF1: ceramic-filter 6,5 SFU455B`、略記 `cfilter`) は三端子レギュレータと同じ箱で描く。
  ピンは `IN` (左) `GND` (下) `OUT` (右)。信号が左から右へ流れ、アースが下へ落ちる。型番は箱の外の上に出る。
  基板では専用の種類を持たず、`sip3` に型番 `SFU455B` を添えて書く (橙の胴で描かれ、ピンは `IN` `GND` `OUT`)
- **型番が要る** (`ic` の場合)。並びを持つ型番は `NE555` `TLC555` `CD4511B` `74HC163` (同期カウンタ) `74HC154` (4 → 16 デコーダ) `62256` (SRAM 32K×8)、
  74HC シリーズの `74HC161` `74HC595` `74HC164` `74HC165` `74HC194` `74HC138` `74HC139` `74HC157` `74HC153` `74HC151`
  `74HC573` `74HC574` `74HC273` `74HC245` `74HC283` `74HC85` `74HC393` `74HC4040` `74HC4060` `74HC74` `74HC174` `74HC193` `74HC4051` `74HC4052`、
  CMOS 4000 系の `CD4040B` (12 段リプルカウンタ) `CD4013B` (D フリップフロップ ×2)、
  アナログの `SA612` (ミキサ + 発振器) `LM386` (オーディオ パワー アンプ)
  (別の綴り `NE555P` `SN74HC163N` `AS6C62256` `NE602` `LM386N-1` なども)。
  ほかの型番や型番無しは断る (`dipNN` で書く)
- ピンの指し方・ネットリストの名前は名前付きの `dipNN` と同じ (`U1.TRIG` = `U1.2`)。
  箱には**名前と実物の番号**を刷る — 並びが実物と違うので、番号が組むときの手がかりになる
- 555 の並び: 上に `VCC`(8)・`RESET`(4)、左に `DISCH`(7)・`THRES`(6)・`TRIG`(2)、右に `OUT`(3)、
  下に `GND`(1)・`CONT`(5)
- 74HC163 の並び: 上に `VCC`・`CLR`・`LOAD`、左に `A`〜`D`・`ENP`・`ENT`・`CLK`、右に `QA`〜`QD`・`RCO`、下に `GND`。
  74HC154 は左に `A0`〜`A3`、右に `Y0`〜`Y15`、下に `GND`・`E1`・`E2`。
  62256 は左に `A0`〜`A14`、右に `DQ0`〜`DQ7`、下に `VSS`・`CE`・`OE`・`WE`。上は `VCC`
- 74HC シリーズも同じ考え方: **データ・クロックは左、出力は右に同じ順 (線が交差しない)、電源は上、GND は下**。
  普段 VCC に結ぶピン (`CLR` `SRCLR` `PRE` など) は電源の隣 (上)、普段 GND に結ぶピン (`OE` `G` `CLR` が H で動く品など) は GND の隣 (下)。
  `74HC573` は左に `1D`〜`8D`・`LE`、右に `1Q`〜`8Q`、下に `GND`・`OE`。`74HC595` は左に `SER`・`SRCLK`・`RCLK`、右に `QA`〜`QH`・`QH'`
- CMOS 4000 系は電源が `VDD` (上)・`VSS` (下)。`CD4040B` は左に `CLOCK`(10)・`R`(11)、右に `Q1`〜`Q12` (下の桁から)。
  `CD4013B` は左に回路ごとに `D`・`CLOCK`・`SET`・`RESET` (`D1`(5) `CLOCK1`(3) `SET1`(6) `RESET1`(4) `D2`(9) `CLOCK2`(11) `SET2`(8) `RESET2`(10))、
  右に `Q1`(1)・`/Q1`(2)・`Q2`(13)・`/Q2`(12)。SET・RESET は H で効くので、使わなければ `VSS` に結ぶ
- `74HC4052` は `74HC4051` と同じ考え方: 左にチャネル `A0`〜`A3`・`B0`〜`B3`、右に共通 `AN`(13)・`BN`(3)、
  上に `VCC`、下に `GND`・`VEE`・`E`・`S0`・`S1`。**信号が共通からチャネルへ流れる回路 (Tayloe 検波器) でも
  共通は右のまま** — `ic` は反転を書けないので、共通の線を箱の右から回す
- `SA612` の並び: 左に RF の入力 `IN_A`(1)・`IN_B`(2) と局部発振 `OSC_B`(6)・`OSC_E`(7) (RF も外の LO も左から入る)、
  右にミキサの出力 `OUT_A`(4)・`OUT_B`(5)、上に `VCC`(8)、下に `GND`(3)
- `LM386` の並び: 上に `VS`(6)・`GAIN1`(1)・`GAIN8`(8) (利得の C を隣どうしの 2 本の間に付ける)、
  左に `+INPUT`(3)・`-INPUT`(2)、右に `VOUT`(5)、下に `GND`(4)・`BYPASS`(7) (C で GND へ)
- **ピンは箱の中心から半マス刻み** (`pitch` の半分。狭すぎれば 1 マス、広すぎれば 1/4 マス)。
  辺のピンが奇数本なら中心に揃い、偶数本なら 1 本目が中心で残りは右 (下) へ並ぶ。箱の中心を
  番地に置けばピンは半マスの番地に乗るので、`-|` / `|-` で引いた線がまっすぐ届く
- 向きは書けない (並びそのものが向き)。名札 `U1` は箱の左上の角の上
- 基板 (breadboard / perfboard) には無い。基板の上の IC は実物の並びの `dipNN` で書く

```yaml
parts:
  U1: ic 10,7 TLC555
wires:
  - U1.VDD |- 10,3       # 上の足は |- で上へ
  - U1.DISCH -| 6,6.5    # 左右の足は -| で横へ
  - U1.GND |- 10,10.5    # 下の足は |- で下へ
```

型番の無い DIP (と表に無い型番) のピンは番号で指し (`U1.1`)、型番は**箱の下**に出る (名前 `U1` は上)。
立てた箱はピンの番号が左右の縁から中へ並び、真ん中に型番の入る幅が無いため。
寝かせた箱 (`r90` / `r270`) は長い辺が横になって番号の列の間が空くので、
型番は箱の**中**に入る。
ピンへの配線は [../examples/11-logic.md](../examples/11-logic.md) で見せている。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図08 DIP の IC の記号
parts:
  U1: dip8 3,6
  U2: dip14 6,6
  U3: dip16 9,6
  U4: dip20 12,6
  U5: dip28 15,6
  U6: dip40 18,6
notes:
  - line 1.5,1.1 19.5,1.1 ink
  - line 1.5,11.1 19.5,11.1 ink
  - line 1.5,1.1 1.5,11.1 ink
  - line 4.5,1.1 4.5,11.1 ink
  - line 7.5,1.1 7.5,11.1 ink
  - line 10.5,1.1 10.5,11.1 ink
  - line 13.5,1.1 13.5,11.1 ink
  - line 16.5,1.1 16.5,11.1 ink
  - line 19.5,1.1 19.5,11.1 ink
  - text 3,1.4 blue center: 72 DIP (8 ピン)
  - text 3,10.7 blue center: "U1: dip8 3,6"
  - text 6,1.4 blue center: 73 DIP (14 ピン)
  - text 6,10.7 blue center: "U2: dip14 6,6"
  - text 9,1.4 blue center: 74 DIP (16 ピン)
  - text 9,10.7 blue center: "U3: dip16 9,6"
  - text 12,1.4 blue center: 75 DIP (20 ピン)
  - text 12,10.7 blue center: "U4: dip20 12,6"
  - text 15,1.4 blue center: 76 DIP (28 ピン)
  - text 15,10.7 blue center: "U5: dip28 15,6"
  - text 18,1.4 blue center: 77 DIP (40 ピン)
  - text 18,10.7 blue center: "U6: dip40 18,6"
style:
  grid: off
  pitch: 1.2
```

![図08 DIP の IC の記号](out/01-syntax-8.png)

向きは 3 つの語で書く。**回転** (`r90` / `r180` / `r270`)、**左右反転**
(`mirror`)、**オペアンプの ± の上下** (`+up` / `+down`)。番地と型番の間に、
順を問わず並べられる。まず ± の上下から — `+up` にすると帰還を下に回せるので
線が交差しにくい。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図09 オペアンプの向き
parts:
  IN:  port 1,2
  Rb:  resistor 3,2 3,5 100k
  G1:  ground 3,5
  U1:  opamp 5,3 +up
  R2:  resistor 4,4 4,5 1k
  G2:  ground 4,5
  R3:  resistor 4,4 7,4 10k
  OUT: port 9,3
wires:
  - 1,2 -- 3,2 |- U1.+
  - 4,4 |- U1.-
  - U1.out -- 7,3 -- 9,3
  - 7,4 -- 7,3
notes:
  - source 10,1 blue
style:
  grid: on
```

![図09 オペアンプの向き](out/01-syntax-9.png)

**ピンへは `-|` か `|-` で引く**。ピンは記号ごとに決まった位置にあって格子の上に
無いので、`--` (まっすぐ) で番地とつなぐと**斜めの線になる**。`|-` なら先に縦、
それから横に入るので、回路図らしく直角に入る。

`--` で斜めに入る書き方をしたときは、図はそのまま描いたうえで
**行番号つきでお知らせが出る**。記号の中心線に出るピン (トランジスタの C・E、
オペアンプの `out` など) へ、その軸に揃った番地から引くときは何も言わない
(`U1.out -- 7,3` はまっすぐ引ける)。

帰還の節点は記号の真下ではなく**少し横にずらす** (上の例で `5,4` ではなく `4,4`)。
真下に置くと、ピンへ向かう線が記号の体を突き抜けて見える。

**ピンへ引いた線の途中には当てられない**。ピンの位置は部品の種類・名前の長さ・`pitch` で
変わるので、触れたかどうかでつなぐと、型番を替えただけで結線が変わってしまうため。
上の例のように、当てたい番地 (`7,3`) を通る配線に分けて書く。当てて書くと、その旨を行番号つきで伝える。

**ほかのピンの先を通る線も、つながらない**。隣のピンへ曲げた線の横の区間が、手前のピンの先を
なぞる形 (`U1.CONT -| 10,3` が隣の `VCC` の先を通るなど) は、図ではつながって見えるのでお知らせで言う。
線を別の行か列へ回す。

#### ピンの番地

**DIP・マイコンボード・機器 (`device`)・ピンヘッダ (`sipN`)・7 セグのピンは番地に乗る。**
ピンは箱の中心から**決まった刻み**で並ぶので、相手の番地をピンの行に置けば `-|` も `--` も
まっすぐ届く (お知らせも出ない)。

| `pitch` | 刻み | マスで言うと |
| --- | --- | --- |
| 2 (既定) | 0.5 cm | 0.25 マス |
| 1.2 | 0.48 cm | 0.4 マス |
| 1 | 0.5 cm | 0.5 マス |

刻みは、番地 (小数 2 桁) で書けて 0.4 cm 以上・0.5 cm に一番近い値。片側のピンが
**奇数本なら真ん中のピンが箱の行**に来る。**偶数本なら上から数えて真ん中の 2 本のうち上の 1 本が
箱の行**に来て、箱は半刻みだけ下へずれて描かれる。たとえば `pico2 6,3` (片側 20 本) の
18〜20 番は 5・5.25・5.5 の行、3 本の機器 `at: 1,5.25` のピンは 5・5.25・5.5 の行なので、
`AD.GND -| MCU.GND18` はまっすぐな 1 本になる。寝かせた箱 (`r90`) では行の代わりに列が決まる。

どのピンがどの番地に来るかは、MCP サーバー (fence-mcp) の `fence_check` が部品ごとに答える。

#### KiCad の記号 — `kicad`

**KiCad の公式ライブラリの記号を、そのままの形で描く。** 記号の参照 (`ライブラリ/記号`) を書く。そのあとに部品の値も書ける。

```text
parts:
  U1: kicad 5,4 Timer/NE555P
  U2A: kicad 9,7 Amplifier_Operational/LM358
  R1: kicad 7,4 r90 Device/R 10k   # 値は記号の後ろ
wires:
  - U1.OUT -- 6.5,4
```

図と使い方は [examples/25-kicad.md](../examples/25-kicad.md)。

- **描けるのは内蔵の記号と、手元へ写した記号。** 内蔵は同梱の部品カードに対応する記号と、計算できる汎用の記号 (R・C・L・ダイオード・電池・スイッチと、`Simulation_SPICE/` の電源・制御電源など)。
  ほかの記号は、VS Code のコマンド「KiCad の記号を探して挿入」か `part-card vendor-kicad Sensor_Temperature/LM75B` で
  `.tommie-fence/kicad/` に写すと描ける ([部品カードの説明](../../part-card/README.ja.md#kicad-の記号を手元へ写す))。
  参照が分からなければ `part-card search 温度センサ` のように[言葉から探せる](../../part-card/README.ja.md#kicad-の記号を探す)。どちらにも無い参照は、近い名前を添えて断る。
  手元の写しを読めるのは VS Code のデスクトップ版と CLI だけ。playground は、公式ライブラリの記号を写さずに描く
- **公式ライブラリの索引がある機械では、写していない記号も描く。** 索引は `part-card kicad-fetch` か、VS Code のコマンド「KiCad の記号を探して挿入」で作る。
  VS Code のデスクトップ版・CLI (`circuit-fence`・`fence-check`)・MCP サーバーが、索引の元のライブラリから読んで描き、読んだ記号を言う
  (CLI は標準エラー、VS Code は Problems の「情報」)。**その機械でだけ描ける図になる** — 文書に残すなら、言われた記号を写す。
  CLI は、`--no-cards` と `--strict-cards` のときは読まない (公開する図は、写した記号だけで描けることを `--strict-cards` で確かめる)
- **形は KiCad のまま、線の太さ・色・字は自前。** KiCad の升目 (2.54 mm) を番地の刻みの 1/4 に合わせる
  (既定の `pitch: 2` なら 0.5 cm = 番地の 0.25)。箱の中心を番地に置けば、ピンは 0.25 刻みの番地に乗る
- **ピンは番号でいつでも指せる** (`U1.3`。BGA の `U1.A1` は `U1.a1` でもよい)。番号を束ねたピン (図に `[1,15,38-39]` と刷る) は、
  その中のどの番号でも同じピンを指し、ネットリストには名前か先頭の番号で出る。名前 (`U1.OUT`) は、対応する部品カードがあればその名前
  (データシートで確かめてある)、無ければ KiCad の名前から上線などの飾りを落とした物。
  カードの無い記号は、離れて並ぶ同じ名前に番号を付け (`IN` の 2 番と 3 番 → `IN2` `IN3`)、上線を落とすと同じになる名前に `/` を付ける
  (`Q` と `/Q`)。同じ名前の電源と GND・数字だけの名前のピンは番号で呼ぶ (同じ場所に重ねた電源ピンは名前で指せる)。どちらの名前で描いたかは `check` のお知らせに出る
- **同じ番号のピンが離れて 2 本ある記号**では (公式ライブラリに 11 個。`74xx_IEEE/74278` の 6 番など)、番号は見えているピンのうち
  先に並ぶほうを指す。もう一方は名前で書く (`U1.P1`)。どちらに引くかはお知らせで言う。実物のピンの番号はデータシートで確かめる
- **同じ場所に重なったピンはつながっている** (KiCad と同じ)。公式ライブラリは、何本もある GND や電源を 1 点に重ねて 1 本だけを見せる
  (`74xx/74ALVC164245` の 4・10・15 番など)。どの番号で線を引いても 1 つのネットになる。線を引いていないピンはネットリストに出ない
- **KiCad が字を縮めた名前は刷らず、番号だけにする** (`LM386` の `GAIN` `BYPASS`、`LM741` の `NULL`)。オペアンプの入力は
  `+` `−` で刷る。どちらも名前 (`U1.BYPASS` `U1.IN+`) で指せる
- **配線は、番地ではなくピンの名前か番号で書く** (`2,5 -- U1.IN`)。ピンの場所の番地で線を終えても、つながらない
  (図ではつながって見えるので、お知らせで言う。ほかの多端子の部品でも同じ)。
  名前に点が入るピン (マイコンの `P1.0` など) も、そのまま `U1.P1.0` と書ける
- **値は記号の参照の後ろに書く** (`R1: kicad 5,3 Device/R 10k`、`Q1: kicad 8,5 Device/Q_NPN_BCE 2SC1815`)。図では、記号の名前の代わりに値を刷る。
  `Device/` の抵抗・容量・コイル・水晶は、`resistor` `capacitor` などと同じ読み方と単位の決まり (`47u` は通り、素の `47` の容量は断る)。
  ほかの記号の値は型番として、書いた字のまま出す
- **`spice:` で計算できる記号がある** (下の「[KiCad の記号を計算する](#kicad-の記号を計算する)」)
- **ユニットに分かれた記号は、ID の末尾の大文字でユニットを選ぶ** (ゲートの `U1A: nand` と同じ)。
  `U2A` が 1 つ目、`U2B` が 2 つ目。27 個目からは 2 文字 (`U2AA`、`U2AB`)。電源ピンは最後のユニット (LM358 は `U2C`、74HC00 は `U3E`) にある。
  字の無い ID (`U2`) は、ユニットの数を添えて断る。
  **電源のユニットを描き忘れると、`check` の ERC が言う** (足りない ID とピンの名前を添える)
- **電源のピンを見せない記号がある** (手元に写した、古い 74 シリーズなど)。KiCad は同じ名前の電源に自動でつなぐが、
  フェンスはつながない。`U1A.VCC` のように名前で線を引く。**引き忘れると、`check` の ERC が言う**
- **向きは番地と参照の間に書く** (`U1A: kicad 5,3 r180 mirror Amplifier_Operational/LM358`)。ほかの多端子と同じ
  `r90` / `r180` / `r270` (時計回り) と `mirror` で、反転してから回す。字は逆さにならず、オペアンプの `+` `−` は立てたまま。
  オペアンプの `-` 入力を上にするのは `r180 mirror` (`+up` は `opamp` だけの語)
- 別の姿 (De Morgan) は描かない
- **記号のデータは KiCad のまま使い、直さない。** 公式ライブラリには、元から字が重なる記号が 5 個ある:
  `Analog_DAC` の `DAC1006LCN` `DAC1006LCWM` `DAC1007LCN` `DAC1008LCN` (`r90` か `r180` に回したときだけ) と `Display_Character/DE122-XX-XX`
- 抵抗・コンデンサ・トランジスタなどは、今までの記号 (`resistor` `npn` …) がそのまま使える。**同じ図に混ぜてよい**

内蔵の記号:

`Device/R` `Device/C` `Device/C_Polarized` `Device/L` `Device/D` `Device/D_Zener` `Device/D_Schottky` `Device/LED` `Diode/1N4148` `Transistor_BJT/2N3904` `Transistor_BJT/2N3906` `Transistor_BJT/PN2222A` `Transistor_BJT/2SC1815` `Transistor_BJT/2SA1015` `Transistor_FET/2N7000` `Transistor_FET/2N7002` `Transistor_FET/BS170` `Transistor_FET/BSS84` `Transistor_FET/IRF540N` `Transistor_FET/IRF9540N` `Regulator_Linear/L7805` `Regulator_Linear/L7905` `Timer/NE555P` `Amplifier_Operational/LM358` `Amplifier_Operational/LM324` `Amplifier_Operational/LM741` `Amplifier_Operational/NE5532` `Amplifier_Operational/NJM4556A` `Amplifier_Operational/TL071` `Amplifier_Operational/TL072` `Amplifier_Audio/LM386` `Comparator/LM393` `74xx/74HC00` `74xx/74HC02` `74xx/74HC04` `74xx/74HC14` `74xx/74HC74` `74xx/74HC85` `74xx/74HC86` `74xx/74HC123` `74xx/74HC138` `74xx/74HC164` `74xx/74HC165` `74xx/74HC193` `74xx/74HC240` `74xx/74HC244` `74xx/74HC245` `74xx/74HC273` `74xx/74HC595` `74xx/74HC4051` `74xx/74HC4060` `74xx/74LS00` `MCU_Microchip_ATmega/ATmega328P-P` `Analog_ADC/MCP3008` `Driver_Motor/L293D` `Transistor_Array/ULN2003A` `Isolator/ISO7721D` `Sensor/DHT11` `Device/Battery` `Device/Battery_Cell` `Device/R_Potentiometer` `Device/Thermistor_NTC` `Switch/SW_Push` `Switch/SW_SPST` `Jumper/Jumper_2_Open` `Jumper/SolderJumper_2_Open` `Simulation_SPICE/D` `Simulation_SPICE/NPN` `Simulation_SPICE/PNP` `Simulation_SPICE/NMOS` `Simulation_SPICE/PMOS` `Simulation_SPICE/NMOS_Substrate` `Simulation_SPICE/PMOS_Substrate` `Simulation_SPICE/NJFET` `Simulation_SPICE/PJFET` `Simulation_SPICE/VDC` `Simulation_SPICE/IDC` `Simulation_SPICE/VSIN` `Simulation_SPICE/VPULSE` `Simulation_SPICE/VPWL` `Simulation_SPICE/ISIN` `Simulation_SPICE/IPULSE` `Simulation_SPICE/IPWL` `Simulation_SPICE/NPN_Substrate` `Simulation_SPICE/PNP_Substrate` `Simulation_SPICE/ESOURCE` `Simulation_SPICE/GSOURCE` `Simulation_SPICE/SWITCH` `Simulation_SPICE/TLINE` `Simulation_SPICE/VOLTMETER_DIFF` `Simulation_SPICE/Potentiometer` `Simulation_SPICE/OPAMP` `Switch/SW_SPDT` `Device/R_US`

記号のデータは [KiCad の公式の記号ライブラリ](https://gitlab.com/kicad/libraries/kicad-symbols) の写しで、
ライセンスは CC-BY-SA 4.0 (KiCad の例外つき。このリポジトリの `packages/kicad-symbols/`)。**描いた図にはこのライセンスは及ばない**
(KiCad の例外: ライブラリを使った設計と、そこから作ったファイル)。

### 基板の外の機器・モジュール — マップ形式 (`type: device`)

超音波センサーや充電モジュール、Analog Discovery のような**ピンに名前のある箱**は、
1 行ではなく**マップ形式**で書く。実体配線図の 2 つ (breadboard / perfboard) と
同じ書き方で、ピンの名前は書き手が並べる。

```yaml
parts:
  M1:
    type: device
    at: 2,3
    label: HC-SR04
    pins: [VCC, TRIG, ECHO, GND]
    turn: mirror
wires:
  - M1.ECHO -| 6,3
```

| 鍵 | 中身 |
| --- | --- |
| `type` | `device`。**マップ形式で書けるのは機器・3 ピンの IC (`ic3`)・`dipN`・`sipN` だけ**で、ほかの部品は 1 行で書く |
| `at` | 箱の置き場。番地か `points:` の名前 |
| `model` | 型番 (任意)。表から `pins` と `label` が出る (下の「型番で書く」) |
| `pins` | ピンの名前の並び (2〜40 本。`model` があれば省ける)。書いた順に**箱の上から**並ぶ。英数字と `_ + -` の 32 文字まで。数字だけの名前は番号と紛れるので書けない |
| `label` | 箱の中に書く名前 (任意、24 文字まで) |
| `turn` | 向き。1 行形式と同じ語 (`r90` `r180` `r270` `mirror`)。既定はピンが左、`mirror` で右 |

- ピンは**名前でも番号でも**指せる (`M1.ECHO` = `M1.3`)。名前は大文字小文字を問わない
- 箱の幅は、ピンの名前と `label` の長さから決まる
- ピンは番地の刻みに乗る (pitch 2 で 0.25 マス)。偶数本なら箱は半刻み下へずれる ([刻みの表](#ピンの番地))
- **使わないピンは ERC が言わない** (モジュールのピンは差し出しているだけで、使うのは一部)
- `M1: device 2,3` の 1 行では書けない (そう書くとマップ形式を案内する)
- 図は [例の図06](../examples/03-multi-terminal.md#機器モジュール-device)

#### 型番で書く (`model:`)

**型番の表にある機器は、`model:` に型番を書くとピンの名前が表から出る。** `pins:` を書かなければ
表の全部が表の並び (ヘッダ・端子の物理の並び) で出て、`label:` を書かなければ箱の名前は型番になる。
`pins:` も書けば、**使うピンだけを書いた順に**並べられる。ただし**表に無い名前は断る** — 綴りの誤り
(`VDD` と `VCC`) を黙って箱に出さないため。3 つのフェンスで同じ決まり。

```yaml
parts:
  M1:
    type: device
    model: NRF24L01+            # 表の 8 本が並ぶ
  M2:
    type: device
    model: MBC2596-01
    label: 降圧 (5 V に調整済み)
    pins: [IN+, IN-, OUT+, OUT-]  # 使うピンだけでもよい
```

- 引く表は下の**モジュールの表**、無ければ**ピンの名前の表** (早見表の DIP のピンの名前の表。`HC-SR04` `GY-9833` `LM75` のような 1 列や 8 ピンの物も箱で置ける)
- 型番は大文字小文字を問わない。表に無い型番は、書ける型番を添えて断る

**モジュールの表** (基板の外に置き、線でつなぐ物。並びは各行の「並び」の向きで見た物理の並び):

<!-- part-rows:modules begin `npm run rows` が書き出す。手で直さない (52 の docs/160) -->

| 型番 (別名) | ピン (並び) | 働き・標準の品・注 |
| --- | --- | --- |
| `RPI-DEBUG-PROBE` (`RASPBERRY-PI-DEBUG-PROBE`) | `TX` `UGND` `RX` `SC` `DGND` `SD` | デバッグプローブ (Raspberry Pi、SWD と UART)。Raspberry Pi Debug Probe (ケースと 3 種のケーブルつき。USB の口は micro-B)。並びはUSB を上、3 ピンの口を下にして上から見て: 左の口 U (左から TX・GND・RX)、右の口 D (左から SC・GND・SD)。名前は **Probe の側から見た名前** (`TX` は Probe から出る) なので、U の `TX` を相手の RX (Pico の GP1) へ、`RX` を相手の TX (GP0) へ。D の `SC` `GND` `SD` は Pico の SWCLK・GND・SWDIO へ。GND は 2 つあるので `UGND` `DGND` と呼び、図には GND と刷る。**線の色を書かなければ付属のケーブルの色** (橙 = TX・SC、黒 = GND、黄 = RX・SD)。I/O は 3.3 V。実体配線図 (bread・perf) は**帯に並べると箱ではなく実物の姿で描く** (`size:` で large = 実寸・medium (既定)・small。ロゴは描かない)。名札と部品表には正式名称 Raspberry Pi Debug Probe が出る。回路図では箱で描き、ピンの名前は配線の名前 (`UGND` `DGND`) のまま |
| `28BYJ-48` (`28BYJ48` `28BYJ-48-5V`) | `BLUE` `PINK` `YELLOW` `ORANGE` `RED` | ステッピングモータ (5 V、ユニポーラ 4 相)。秋月 113256 (28BYJ-48 5V、XH 5P のコネクタつき)。並びはコネクタの 1〜5 番 (線の色で呼ぶ)。**ピンは線の色で呼ぶ** (相の名前 A〜D の割り当ては資料で逆になる)。`RED` は共通 (+5 V)。1 相励磁は ORANGE → YELLOW → PINK → BLUE の順で、軸側から見て反時計回り。秋月の写真の線の並びは図と食い違うので、実物で確かめる |
| `DRV8833-POLOLU` (`POLOLU-2130` `POLOLU2130`) | `GND` `VMM` `BIN1` `BIN2` `AIN2` `AIN1` `SLP` `FLT` `GND2` `VIN` `BOUT1` `BOUT2` `AOUT2` `AOUT1` `AISEN` `BISEN` | モータドライバ (DRV8833、2 回路の H ブリッジ)。Pololu 2130 (DRV8833 Dual Motor Driver Carrier、0.5 × 0.8 インチ)。並びは部品面を上にして、左の列を上から (GND〜FLT)、続けて右の列を上から (GND2〜BISEN)。2 列 × 8 本、列の間は 0.4 インチ = 10.16 mm (ブレッドボードの溝 0.3 インチより広い)。右の列の GND は `GND2` (基板の中で GND とつながる)。`SLP` (nSLEEP) は H で動く。`VIN` が電源の入力で、`VMM` は逆接保護を通した後 |
| `EC11` (`EC11E` `EC11E15244G1`) | `A` `C` `B` `D` `E` | ロータリーエンコーダ (押しスイッチつき)。Alps Alpine EC11E15244G1 (縦型、軸 20 mm、30 クリック 15 パルス、押しスイッチつき)。並びは取付面から見て: 一列に A・C・B (2.5 mm 間隔)、14.5 mm 離れた列に D・E (5 mm 間隔、D が A の側)。`A` `B` が 2 相の出力、`C` が共通。`D` `E` が押しスイッチ。**列の間 14.5 mm は 2.54 mm の格子に乗らない**ので、穴に挿す形は無い (挿せるのはモジュールの `KY-040`) |
| `MBC2596-01` (`MBC2596` `LM2596-01`) | `IN+` `IN-` `OUT+` `OUT-` | 降圧 DC-DC モジュール (可変 1.25〜30 V 3 A)。秋月 131750 (TAEJIN MBC2596-01。2026-03 に LM2596-01 から改称)。並びは部品面を上、入力を左にして: 左上 IN+・左下 IN-・右上 OUT+・右下 OUT-。端子は四隅のスルーホール (ピンヘッダは付かない)。出力は青い多回転トリマで決める。入力は出力より 1.5 V 以上高く (4〜35 V) |
| `NRF24L01+` (`NRF24L01` `NRF24L01P`) | `GND` `VCC` `CE` `CSN` `SCK` `MOSI` `MISO` `IRQ` | 2.4 GHz の無線モジュール (nRF24L01+、SPI)。PCB アンテナの小型品 (2 × 4 のピンヘッダ)。並びはピンの番号順 (1 番 GND は角パッド。奇数 1・3・5・7 と偶数 2・4・6・8 が 2 列に分かれ、列の間も 2.54 mm)。**2 列が 2.54 mm で隣り合うので、ブレッドボードに挿すと向かいのピンがつながる**。線でつなぐ。電源は 3.3 V (5 V は不可)。`CSN` は L で選ぶ |
| `TP4056-MODULE` (`03962A` `TP4056-PROTECT`) | `IN+` `IN-` `OUT+` `B+` `B-` `OUT-` | Li-ion の充電モジュール (TP4056、保護つき)。03962A 系の保護つき基板 (TP4056 + DW01A + FS8205A。27.9 × 17.2 mm)。並びはUSB を左にして上から見て: 左上 IN+・左下 IN-、右の辺を上から OUT+・B+・B-・OUT-。`B+` `B-` に電池、`OUT+` `OUT-` に負荷 (**OUT- は保護の FET を通る**ので B- と直結でない)。`IN+` `IN-` は USB の 5 V と並ぶ。**実物で確かめる: 製造元の図が無く、パッドの位置は個人のデータ 3 つの一致による。実物は基板の印字で確かめる** |
| `ULN2003-BOARD` (`ULN2003-STEPPER` `ULN2003-DRIVER`) | `IN1` `IN2` `IN3` `IN4` `VCC` `GND` `A` `B` `C` `D` `V+` | ステッピングモータの駆動基板 (ULN2003)。28BYJ-48 と組で売られる緑の基板 (ULN2003AN・XH 5P・表示 LED 4 個・ON/OFF ジャンパ)。並びは入力のヘッダを下の辺に置いて: 入力 (左から IN1〜IN4)・電源のヘッダ (右の辺に縦、上が + = VCC、下が - = GND)・モータのコネクタ (上の辺、左から A B C D V+)。モータのコネクタは 28BYJ-48 のコネクタがそのまま挿さる (A=BLUE・B=PINK・C=YELLOW・D=ORANGE・V+=RED)。電源のヘッダの印字 `-` `+` は `GND` `VCC` と呼ぶ (配線の `--` と紛れないため)。電源は 5〜12 V、1 出力 500 mA まで。入力のヘッダは版により 4 本の物と、7 位置のうち 4 本だけピンの物がある。電源のヘッダの隣に ON/OFF のジャンパがある版もある |

<!-- part-rows:modules end -->

**3 ピンの IC (`ic3`) も同じ形で書ける。** ホール素子・LM35・メロディ IC のように
ピンの名前が品ごとに違う TO-92 の IC を 1 つで受ける。箱は三端子レギュレータと同じで、
`pins` は**ちょうど 3 本** (1 = 左、2 = 下、3 = 右の順)。1 行 (`U2: ic3 10,3 UM66T`)
で書くとピンは番号 (`U2.1` 〜 `U2.3`) になる。使わないピンは ERC が言う
(3 本とも使うのが普通のため)。図は [例の図08](../examples/03-multi-terminal.md)。

```yaml
parts:
  U1:
    type: ic3
    at: 4,3
    label: LM35
    pins: [+Vs, Vout, GND]
```

### 表に無い IC のピンに名前を付ける — `dipN` `sipN` の `pins:`

型番の表に無い IC やモジュールも、`dip8` `sip4` をマップ形式で書けばピンに名前が付く。
書き方はブレッドボードとユニバーサル基板の `dipN` `sipN` と揃えてある
(あちらの `holes:` は `at:`、`value:` は `label:` にする)。違うのは名前に使える字だけで、回路図では日本語と、
大文字小文字だけが違う 2 つの名前 (`Q` と `q`) を書けない。

```yaml
parts:
  U1:
    type: dip8
    at: 6,4
    label: XYZ123          # 任意。型番
    pins: [OUT, IN-, IN+, GND, NC, NC, EN, VCC]
    turn: r90              # 任意。1 行形式と同じ語
  U2:
    type: sip4
    at: 12,4
    label: OLED
    pins: [GND, VCC, SCL, SDA]
wires:
  - U1.OUT |- 3,2
```

- 名前は **1 番ピンから順に、ピンの数だけ**書く。箱には名前と番号が並び、箱の幅は名前の長さで決まる
- ピンは**名前でも番号でも**指せ (`U1.VCC` = `U1.8`)、ネットリストには名前で出る。大文字小文字は問わない
- 名前に使えるのは半角の英数字と記号 (引用符・`\`・`,` を除く) の 24 文字まで (`/OE` `RST#` `P1.0`)。同じ名前は 2 度書けない。**`dipN` の `NC` だけは何本でも書け**、番号で指す
- 数字だけの名前は、そのピン自身の番号だけ書ける (名前の分からないピン。`pins: [A, 2, …]`)
- `pins:` の名前は**型番の表より先**。`label:` に表に無い型番を書いても、お知らせは出ない
- 向きは 1 行の形と同じ。`dipN` は回転だけで、`mirror` は断る。`sipN` は `mirror` も書ける
- SPICE の計算は `label:` の型番のモデルを使う。`pins:` の名前が、その型番の部品カードと違う番号のピンにあれば断る

### 回す・裏返す — `r90` `r180` `r270` `mirror`

記号は**時計回り**に回せる。`r90` が 90 度、`r180` が 180 度、`r270` が 270 度。
`r0` は書かない (向きを書かないのと同じ)。`mirror` は**左右反転**で、上下反転の
語は無く、`mirror` と `r180` を並べて書く。

```yaml
parts:
  Q1: npn 1,1 r90           # 時計回りに 90 度
  Q2: npn 4,1 mirror        # 左右反転
  Q3: npn 7,1 r180 mirror   # 上下反転
  U1: opamp 1,3 r90 +up     # ± の上下とも併記できる
  G1: ground 1,5 r90        # グラウンドも回せる
  VCC: vcc 5,5 5V r90       # 電源の印は横にだけ倒せる
```

**回転・`mirror`・± は、それぞれ 1 行に 1 つまで**。`r90 r180` のように同じ種類を
2 つ書くと行番号つきで断る (どちらのつもりかは綴りから決められない)。
並べる順は問わない。型番と並べても取り違えない — 向きは決まった語なので、
語のほうを先に見分けてから残りを型番として読む。

**ピンは記号と一緒に回る。** 名前で指した配線 (`Q1.B`) は書き換えなくてよく、
**まっすぐ引ける向きも一緒に回る**。立っている `npn` のベースは横の中心線に
出るが、`r90` にすると縦の中心線に出るので、上のお知らせも回った辺で見る。

書ける範囲は種類で違う。書けない語を書くと、行番号つきで断る。

| 種類 | 回転 | 反転 | 断る理由 |
| --- | --- | --- | --- |
| 多端子 (既定) | ○ | ○ | |
| `dip4`〜`dip40` | ○ | ✗ | 反転するとピン番号も型番も**鏡文字**になる |
| `ic` | ✗ | ✗ | ピンの並び (電源が上・入力が左) そのものが向き |
| マイコンボード | ○ | ○ | ピンの名前は図に**差し込む**ので裏返らない |
| `transformer` `transformer-ct` `transformer-ct2` | ✗ | ○ | 回すと巻線と鉄心がばらけて、図として読めない |
| `ground` | ○ | ✗ | 左右対称なので、反転しても図が変わらない |
| `vcc` / `vee` | `r90` `r270` だけ | ✗ | `r180` にすると、もう一方の印と見分けがつかなくなる |
| `port` / `antenna` | ✗ | ✗ | 上下がその記号の意味そのもの (`port` の白丸には向きが無い。信号の向きは `in` / `out` / `inout` で書く) |
| 2 端子 | ✗ | ✗ | **番地の順が向き** |

**効かない語は通さない**という決め方をしている。`ground` に `mirror` と書けて
図が 1 ドットも変わらないなら、書き手は効いたと思い込む。

2 端子部品が向きの語を持たないのは、**番地の順そのものが向き**だから。
回すのは後の番地を動かすこと、裏返すのは 2 つを入れ替えることで書ける
([向きのある部品は、先に書いた番地が + 側](#向きのある部品は先に書いた番地が--側))。

見本は [../examples/16-orientation.md](../examples/16-orientation.md)。

### 略記

よく書く種類には短い名前がある。正式名と**同じ意味**で、
`R1: r 1,1 3,1 10k` は `R1: resistor 1,1 3,1 10k` と 1 文字も違わない図になる。
図・ネットリスト・エラーに出るのは**正式名のほう**。

| 略記 | 種類 | 略記 | 種類 |
| --- | --- | --- | --- |
| `r` | `resistor` | `ec` | `ecap` |
| `c` | `capacitor` | `pot` | `potentiometer` |
| `l` | `inductor` | `ldr` | `photoresistor` |
| `d` | `diode` | `ntc` | `thermistor-ntc` |
| `i` | `isource` | `ptc` | `thermistor-ptc` |
| `v` | `vsource` | `xtal` | `crystal` |
| `cfilter` | `ceramic-filter` | | |
| `dc` | `vsource` | `scr` | `thyristor` |
| `ac` | `sine` | `bat` | `battery` |
| `gnd` | `ground` | `sw` | `switch` |
| `op` | `opamp` | `btn` | `button` |

**全部の種類にはない**。SPICE の素子文字 (`r` `c` `l` `d` `i` `v`) と、
回路図で通っている略語だけにしてある。`and` や `dip8` のように元から短いもの、
`q` (npn か pnp か決まらない) のように**指すものが 1 つに決まらないもの**は
略記を持たない。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図10 略記で書いた図
parts:
  V1: dc 1,2 1,4 9
  S1: sw 1,2 2,2
  R1: r 2,2 3,2 10k
  C1: c 3,2 3,4 100n
  G1: gnd 3,4
wires:
  - 1,4 -- 3,4
notes:
  - source 5,1 blue
style:
  grid: on
```

![図10 略記で書いた図](out/01-syntax-10.png)

書いたのは略記だが、図に出るのも**ネットリストに出るのも正式名**。
`V1: dc 1,2 1,4 9` は `V1: vsource 1,2 1,4 9` と 1 バイトも違わない図になる。

### ID の出方

先頭 1 文字が本体、残りが添字になる (回路図の慣習どおり)。
`R1` は R の添字 1、`Rload` は R の添字 load、`R` はそのまま。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図11 ID の出方
parts:
  R1:    resistor 1,1 2,1
  Rload: resistor 4,1 5,1
  R:     resistor 7,1 8,1
  Vcc2:  vsource 1,3 2,3
notes:
  - text 1.5,1.7 blue center: "R1: resistor 1,1 2,1"
  - text 4.5,1.7 blue center: "Rload: resistor 4,1 5,1"
  - text 7.5,1.7 blue center: "R: resistor 7,1 8,1"
  - text 1.5,3.7 blue center: "Vcc2: vsource 1,3 2,3"
  - source 10,1 blue
style:
  grid: on
```

![図11 ID の出方](out/01-syntax-11.png)

添字は**先頭以外の全部**なので、`Vcc2` は V の添字 cc2 になる。
2 字を本体にしたい (添字にしたくない) ときは
[ラベル](#ラベルを-id-と別に書く--l字)を書く。

### ラベルを ID と別に書く — `l=字`

`l=字` を書くと、**図に出る字だけ**を差し替えられる。
配線から指す名前もネットリストの名前も ID のままなので、
図の見た目と回路の構造が混ざらない。

`$…$` で囲むと**数式の部分集合**が使える。教科書と同じ綴りで書ける。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図12 ラベルを ID と別に書く
parts:
  E:   sine 1,1 2,1
  SW:  switch 4,1 5,1
  Z:   resistor 7,1 8,1
  R:   resistor 10,1 11,1
  E1:  sine 1,3 2,3 l=$\dot{E}$
  SW1: switch 4,3 5,3 l=$\mathrm{SW}$
  Z1:  resistor 7,3 8,3 l=$\dot{Z}_L$
  R1:  resistor 10,3 11,3 l=RL
notes:
  - text 1,1.7 blue left: ラベル無し (ID がそのまま出る)
  - text 1,3.7 blue left: ラベル有り (図に出る字だけが変わる)
  - source 13,1 blue
style:
  grid: on
```

![図12 ラベルを ID と別に書く](out/01-syntax-12.png)

上の段がラベル無し、下の段が同じ部品にラベルを書いたもの。
**図に出る字だけ**が変わり、配線から指す名前もネットリストの名前も ID のまま
(下の段の ID は `E1` `SW1` `Z1` `R1`)。

`SW` の対比が分かりやすい。ラベルを書かないと ID の規則どおり
**S の添字 W** になるが、`l=$\mathrm{SW}$` と書けば 2 字が本体のまま立体で出る。

`$…$` の中で読めるのは次だけ。空白は書けない。

| 書ける形 | 何 |
| --- | --- |
| 英数字 | そのまま |
| `\dot{…}` | 点 (フェーザ) |
| `\mathrm{…}` | 立体 |
| `_` | 添字。1 文字か `{…}` のまとまり |

**書いた TeX がそのまま図に渡るわけではない**。読み直してこちらが組み直すので、
知らない命令は書ける形を添えて行番号つきで返る。

`l=` は `i=` `v=` と同じ読み方をする。**書き方は 1 つで、置き場所が 3 つ**。

`$…$` を書いたフェンスも、そのまま図に書き出せる (`- source`)。
`\` `$` `{` `}` `^` は字として扱うので、書き手の字から命令が組み上がることはない。

### 値の出方

種類から単位を補う。抵抗の `10k` は 10 kΩ、コイルの `10m` は 10 mH。
単位まで書いてもよく、同じ値に読む (`47pF` は `47p` と同じ 47 pF、`16MHz` は `16M`)。
数字と SI 接頭辞 (`k` `M` `G` `m` `u` `n` `p`) の組でないときは、
書いたとおりに出る (`1N4148` や `3A` はそのまま。単位を勝手に足さない)。

**数には単位を要る。** 素の数 (接頭辞も単位も無い `47`) を受けるのは、単位が 1 つに
決まる種類だけ — 抵抗の仲間 (`resistor` `potentiometer` `thermistor` `tline` など、Ω) と
電圧源 (`vsource` `battery` `sine` `square` `triangle` `solar`、V)。
コンデンサ (`capacitor` `ecap` `varicap`)・コイル (`inductor`)・水晶 (`crystal`)・
電流源 (`isource`) の素の数は断る — `capacitor 1,1 3,1 47` は 47 pF のつもりでも 47 F と
読めてしまう (ブレッドボードとユニバーサル基板は以前 pF で読んでいた)。`47p` `100n` `10u`、`100u` `10m`、
`16M`、`1m` のように接頭辞を付ける (1 F なら `1F`)。
**SI の接頭辞は小文字の `k`**。`100K` は断る (読めずに字のまま図に出ていた)。

抵抗の仲間は、接頭辞の字が小数点を兼ねる書き方 (`4k7` `8k2` `1M5`、接頭辞の無い `2R2`) も読み、
`4.7k` と同じ形で出す (4.7 kΩ)。正の書き方は `4.7k`。小数部の無い `2R` は R-2R のはしご形の記号として
書いたとおりに出す。抵抗値の字 (数字・`.`・接頭辞の字) だけでできているのに読めない値 (`8.2kk` `1meg`) は断る —
以前は書いたとおりに出ていて、書き違いに気づけなかった (ブレッドボードとユニバーサル基板は同じ値を断る)。
型番 (`GL5528`)・記号 (`R` `Z0`)・単位や定格を書いた値 (`10kΩ` `1/2W`) は今までどおり書いたとおりに出る。
断った値は落とし、部品は値の無いまま描く。

ID は記号の下 (縦置きなら左)、値は反対側に出る。
LED とフォトダイオード (`led` / `photodiode`) は値の側に光の矢が出るので、
値は**矢の先より外**に置く (どの向きに置いても矢に重ならない)。

**LED の色は値に書く** (`D1: led 3,1 3,3 red`)。綴りはブレッドボード・基板の図と同じ
(`red` `green` `blue` `yellow` `white` `orange`、赤外 LED は `ir`)。回路図では字で出るだけで、
記号の色は変わらない。同じ回路をブレッドボードや基板の図でも描くとき、そちらでは同じ値が LED の玉の色になる。

**空白のある値は引用符で囲む** (`R1: resistor 1,1 3,1 "100k 1%"`)。部品の 1 行は空白で語を切るので、囲まないと
値が 2 つあると読んで断る。囲む `"` は図に出ない。`l=` `i=` `v=` の字は `=` の後ろを囲む (`l="入力 1"`)。
続いた空白は 1 つに詰める。囲んだ字の中にも `"` `,` `=` は書けない。空白のあとの `#` から後ろは YAML がコメントとして読む。

頭の数は囲まない値と同じに読み、残りを後ろに添える (`"100k 1%"` は 100 kΩ 1%、`"0.1 uF 50V"` は 0.1 µF 50V)。
`fence_simulate` で回すときも頭の数を使う。単位の無い容量 (`"47 50V"`) は、囲まないときと同じく断る。
素の数の後ろが許容差や定格の数でなければ、書いたとおりに出す (`"3 x AA"` `"5 VDC"`)。

値に使えるのは英数字と半角の記号 (`,` と `=` を除く)、日本語と欧文の字と記号 (漢字、`é` `ü` `·` `©` `€`、`°` `µ` `Ω` `±` `①` `㎑` `→` `※` など。フォントに字形のある字。一覧は「使える字と言語」)。
`,` と `=` だけは使えない — 部品の 1 行では `,` が番地 (`1,1`)、`=` が札 (`l=`) の字になる
(小数点は `.` で書く。全角の `，` `＝` は書ける)。`l=` `i=` `v=` の字も同じ。
`\` `$` `{` `}` `#` も字として出る (TeX の命令としては読まない)。

**日本語もそのまま出る**。字は描き上がった図に差し込む (注釈の字と同じ道)。
字の形は読み手の環境のフォントで出る。例は [../examples/24-japanese.md](../examples/24-japanese.md)。

### 電流の矢と電圧の符号 — `i=字` `v=字`

2 端子部品の行に続けて書くと、電流の矢と電圧の符号が付く。
教科書の回路図は、記号よりも「どこを流れる電流を i と呼ぶか」
「どちらを + と数えるか」を図で決める。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図13 電流の矢と電圧の符号
parts:
  E: battery 1,2 1,4
  S: switch 1,2 2,2
  R: resistor 2,2 3,2 i=i
  C: capacitor 3,2 3,4 v=vC
wires:
  - 1,4 -- 3,4
notes:
  - source 5,1 blue
style:
  grid: on
```

![図13 電流の矢と電圧の符号](out/01-syntax-13.png)

**向きは先に書いた番地が基準**で、
[向きのある部品](#向きのある部品は先に書いた番地が--側)と同じ規則。
電流は先に書いた番地から後に書いた番地へ流れる向き、
電圧は先に書いた番地が + になる。逆にしたいときは番地を入れ替える。

電圧の描き方は記号の流儀 ([`style: standard:`](#見た目の設定-style)) で変わる。
`american` は + と − の字、`european` は − 側を指す弧の矢 (ドイツ式)、
`jis` は **+ 側を指すまっすぐな矢** (電験三種の問題用紙と同じ)。どれでも + 側は
先に書いた番地で、変わるのは描き方だけ。電源の電圧の矢は、記号から離して描く。

ただし**極性のある部品は番地の順が極性で決まる**ので、入れ替えると記号まで
裏返る。矢だけを返したいときは `i<=` `v<=` と書く (ツェナーの逆電流など)。
向きのない部品では番地の入れ替えを使う — 同じことの綴りを 2 通りにしない。

字は ID と同じ組み方で、先頭 1 文字が本体・残りが添字になる
(`i=i1` は i の添字 1、`v=vC` は v の添字 C)。使える字と長さの上限も値と同じ。

書く順は決まっていない (`R1: resistor 1,1 3,1 10k i=i1` でも
`R1: resistor 1,1 3,1 i=i1 10k` でもよい)。

| 組み合わせ | 書けるか |
| --- | --- |
| 値 + `i=` | 書ける (図の別の場所に出る) |
| 値 + `v=` | **書けない** — 同じ側に出て重なる |
| `i=` + `v=` | **書けない** — 同じ側に出て重なる |

書けない組み合わせは重ねて描かず、行番号つきで返す。

## 配線 (`wires:`)

`- 端点 -- 端点` を並べる。端点は番地か、多端子部品のピン (`U1.out`)。
1 行に 3 つ以上つないでも書ける ([下記](#1-行につないで書く))。
演算子は TikZ と同じ 3 つ。

| 演算子 | 引き方 |
| --- | --- |
| `--` | 2 点の間をまっすぐ (斜めもそのまま) |
| `-\|` | 先に横、それから縦 |
| `\|-` | 先に縦、それから横 |

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図14 配線でつなぐ
parts:
  R1: resistor 1,1 3,1
  R2: resistor 5,1 7,1
wires:
  - 3,1 -- 5,1
notes:
  - source 8,1 blue
style:
  grid: on
```

![図14 配線でつなぐ](out/01-syntax-14.png)

### 1 行につないで書く

端点は 3 つ以上並べてよい。演算子は区間ごとに選べる。

```yaml
wires:
  - 1,2 -- 3,2 |- U1.+
  - U1.out -- 7,3 -- 9,3
```

1 行が**1 本の信号経路**として読める。上の 1 行目は `1,2 -- 3,2` と
`3,2 |- U1.+` の 2 区間に開かれる。開いてから先は 1 行ずつ書いたときと
同じものが流れるので、**分岐の黒丸もネットリストも変わらない**。

読めなかったときに返るのは書いた 1 行なので、どの区間が悪くてもその行に付く。

## 使わないピン (`unused:`)

**意図して使わないピン**を `部品 ID.ピンの名前` で並べる。図には何も描かず、`check` が
「どこにもつながっていない」と言わなくなるだけ。綴りはユニバーサル基板の図と同じ。

```yaml
unused: [U1.5, U1.7]
```

- ピンは配線と同じ綴りで書く (名前でも番号でもよい)。2 端子の部品の端は `R1.1` `R1.2`
- **部品に無いピンは断る。** 綴りの誤りを黙って通さない
- **書いたピンがつながっていたら言う** (`unused: に書いた U1.5 がつながっています`)。後から線を足したとき、古い印が嘘にならない
- 1 行ずつの `- U1.5` でもよい。2 つ書くとエラー (1 つにまとめる)。1000 本まで
- `points:` の名前や `port` を、ピンを黙らせる目的に使わない。読む人が「ここから何かが出入りする」と取り違える
- KiCad の回路図の「つながない印」(no connect) に当たる。`from-kicad` は、印の付いたピンをここに書く

## 意図したつながり (`nets:`)

つながるはずのピンを、番地とは別に書いておく欄 (任意。図には出ない)。図から数えたつながりと突き合わせ、
違う所をエラーで言う。**番地を 1 つ数え違えても図は描けてしまう**ので、つながりを先に言い切っておくと見つかる。

```yaml
nets:
  out: [U1.OUT, R3.1]
  GND: [D1.K, U1.GND]
```

- 並べ方は `[U1.OUT, R3.1]`・空白区切り (`U1.OUT R3.1`)・`- U1.OUT` の並びのどれでもよい。ネットは 1 行に 1 つ
- ピンはネットリストに出る名前か番号。極性のある 2 端子は `D1.A` `D1.K` `C1.+` `C1.-` でも書ける
- 突き合わせるのはピンの組で、ネットの名前 (`out`) は呼び名。図の側の名前と違ってよい
- 書いたネットは、ピンの組がぴったり同じでないと合わない。電源・GND・端子の記号と、基板の外の機器は、書かなくても余分とは言わない
- **書かなかったネットは見ない。** 間違えると困る所だけ書けばよい
- 抵抗・コンデンサなど向きの無い 2 端子は、両端が入れ替わっていても合うと読む
- 読めなかった行があるうちは突き合わせない (直すと掛かる)

## 斜めに置く

部品も配線も**斜めに置いてよい**。行も列も揃っていない 2 点の間に、
そのまま引く。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図15 斜めに置く
parts:
  IN:  port 1,1
  R1:  resistor 1,1 3,2
  R2:  resistor 3,2 5,1
  OUT: port 5,1
wires:
  - 1,1 -- 5,1
notes:
  - source 6,1 blue
style:
  grid: on
```

![図15 斜めに置く](out/01-syntax-15.png)

通らないのは両端が同じ番地のときだけ (向きも長さも決まらないため)。

## 注釈 (`notes:`)

図の上に印と字を重ねる。**回路の一員ではない**ので、ネットリストにも
分岐の黒丸にも数えない (図から消しても回路は変わらない)。

書けるのは 6 種類。

| 種類 | 書き方 | 何が出るか |
| --- | --- | --- |
| 印 | `- circle 指し先 [色]` | 部品や交点を囲む丸 |
| 枠 | `- box 番地 番地 [色] [solid]` | 図の一角を囲む枠 (既定は破線) |
| 指し棒 | `- arrow 起点 終点 [色]` | 起点から終点への矢印 |
| 直線 | `- line 起点 終点 [色]` | 矢の付かない線 (罫線・区切り) |
| 字 | `- text 番地 [色や大きさ・向き]: 文字` | 図に重ねる字 |
| 書き出し | `- source 番地 [色や大きさ]` | フェンスの中身そのもの |

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図16 注釈
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
notes:
  - source 4,1 blue
  - circle R1
  - text 1,3: ここでカットオフ 159 Hz
style:
  grid: on
```

![図16 注釈](out/01-syntax-16.png)

### 印 — `- circle 指し先 [色]`

指し先は**部品 ID か番地**。部品を指すと記号の真ん中に、番地を指すと
その交点に丸が出る。丸の大きさは決め打ちで、番地の間隔を変えても変わらない
(記号そのものの大きさに合わせてある)。

部品 ID を先に探し、無ければ名前 (`points:`)、番地の順に読む。番地は数字で始まり
`,` を含むので、部品 ID と取り違えることはない。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図17 印
parts:
  R1: resistor 1,1 2,1 10k
  C1: capacitor 4,1 4,2 100n
notes:
  - circle R1
  - circle C1 blue
  - circle 1,2 green
  - text 1,3 green center: circle b1 green
  - source 6,1 blue
style:
  grid: on
  grid-to: 5,3
```

![図17 印](out/01-syntax-17.png)

`circle R1` は部品を指すので記号の真ん中に、`circle 1,2` は番地を指すので
その交点に出る。**何も置いていない番地でも指せる** (図の上の場所なので)。

### 枠 — `- box 番地 番地 [色] [solid]`

2 つの番地を対角にした枠を引く。「この一角がフィルタ部」のように、
図の一角をまとめて囲むためのもの。角の番地の外側に余白を取るので、
縁に置いた記号やそのラベルは枠に噛まない。

線は既定で破線 (回路の線と見分けるため)。表の罫線のように**枠そのものを
見せたいとき**は `solid` を書くと実線になる。色と順不同で、`- box 1,1 3,3 ink solid`
とも `- box 1,1 3,3 solid ink` とも書ける。`solid` は枠にだけ書ける語で、
印や指し棒に書いたら、書ける場所を添えて行番号つきで返る。

角に書けるのは**番地だけ**。部品 ID は書けない (2 端子部品は番地の間隔とは
別の長さで描かれるので、記号がどこまで広がっているかを枠の側では決められない)。
同じ番地を 2 回書くと、その 1 マスだけを囲む。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図18 枠
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
notes:
  - box 1,1 3,3 blue
  - text 2,4 blue center: box a1 c3 blue
  - source 5,1 blue
style:
  grid: on
  grid-to: 4,3
```

![図18 枠](out/01-syntax-18.png)

### 指し棒 — `- arrow 起点 終点 [色]`

起点から終点へ矢印を引く。両端とも、印と同じく**部品 ID か番地**。

部品を指した端は、印 (`circle`) と同じ丸の縁で止まる。真ん中まで伸ばすと
先端が記号の下に隠れて、何を指しているのか分からなくなるため。
番地を指した端はその交点まで伸びる。

起点と終点が同じところだと向きが決まらないので、行番号つきで返る。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図19 指し棒
parts:
  R1: resistor 1,1 2,1 10k
  C1: capacitor 4,1 4,2 100n
notes:
  - arrow 1,2 R1
  - text 1,2 red center: R1のコメント
  - arrow 4,3 C1 blue
  - text 4,3 blue center: C1へ
  - source 6,1 blue
style:
  grid: on
  grid-to: 5,3
```

![図19 指し棒](out/01-syntax-19.png)

部品を指した端は記号の縁で止まり、番地を指した端はその交点まで伸びる。

### 直線 — `- line 起点 終点 [色]`

指し棒と同じ書き方で、**先端の矢が付かない**。表の罫線や区切りのように、
向きを持たない線を引くためのもの。両端の決まりも指し棒と同じで、
部品を指した端は記号の縁で止まり、番地を指した端はその交点まで伸びる。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図20 直線
parts:
  R1: resistor 2,2 4,2 10k
  R2: resistor 2,4 4,4 4.7k
notes:
  - line 1,1 5,1 ink
  - line 1,3 5,3 ink
  - line 1,5 5,5 ink
  - text 1,1.5 blue left: 罫線で仕切る
  - source 7,1 blue
style:
  grid: on
```

![図20 直線](out/01-syntax-20.png)

枠 (`box`) は角の番地の外へ余白を取るので、隣り合う枠は近づけると重なる。
**線には余白が無い**ので、細かく仕切りたいときはこちらを使う。

### 字 — `- text 番地 [色や大きさ・向き]: 文字`

番地が字の**左端**になる (寄せを書けば真ん中や右端にできる)。
指せるのは番地だけ (部品 ID は書けない)。

字は YAML の値として書く。`:` を含むときは `"…"` で囲む。
囲まないと YAML がマップとして読んでしまうので、そのときは
行番号つきで「`:` を含む文字は `"…"` で囲みます」と返る。

**注釈の字は日本語も出る**。描き上がった図に字を差し込むため (部品の値の日本語も同じ道)。

書ける字は値の字 (英数字・半角の記号・日本語。「使える字と言語」) に `,` と `=` を足したもの — 半角の記号は全部書ける。
`\` `$` `{` `}` も字として出る (**注釈の字から命令は作れない** — 字は字のまま図に差し込む)。
書けない字 (ハングル・絵文字など) を書くと、エラーがその字を言う (`注釈の文字に使えない文字があります: 「😀」`)。
部品の 1 行もそのまま書き写せる (`:` を含むので `"…"` で囲む)。

### 字の見た目 — 大きさ・寄せ・太字・向き

番地のあとに言葉を並べると、字の見た目が変わる。`text` と `source` で
同じ言葉が使え、**どの順に書いてもよい**
(`- text 1,2 bold blue huge: …` も `- text 1,2 huge bold blue: …` も同じ)。

**向き**は `r90` / `r180` / `r270` (**時計回り**)。`text` にだけ書ける —
書き出し (`source`) は何行もあるので、回すと図の外の帯に収まらない。
**回るのは指し先のまわり**で、字の真ん中ではない。
語彙は 3 つのフェンスで揃えてあるが、**`mirror` はここでは書けない** —
breadboard と perfboard は字を指し先の上に置くので反対側へ逃がせるが、
circuit は**指し先そのもの**に置くので移す側が無い。

| 種類 | 書ける言葉 | 書かなかったとき |
| --- | --- | --- |
| 色 | `red` / `blue` / `green` / `orange` | 図のほかの文字と同じ色 |
| 大きさ | `tiny` / `small` / `normal` / `large` / `huge` | `normal` |
| 寄せ | `left` / `center` / `right` | `left` |
| 太字 | `bold` | 太字にしない |

行送りを選ぶ `tight` / `loose` だけは書き出し (`source`) にしか書けない。
1 行しかない `text` に書いても効かないので、書いたら行番号つきで返る。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図21 字の大きさ
parts:
  R1: resistor 1,1 2,1 10k
notes:
  - text 1,2 tiny: tiny (極小)
  - text 1,3 small: small (小)
  - text 1,4: 書かなければ普通
  - text 1,5 large: large (大)
  - text 1,6 huge: huge (極大)
  - source 3,1 blue
style:
  grid: on
  grid-to: 2,6
```

![図21 字の大きさ](out/01-syntax-21.png)

大きさは pt では書けない。色と同じで、**実機に通した指定だけ**を名前で引く
(図に入る指定は、確かめた大きさだけにしてある)。

寄せは、番地を字の左端・真ん中・右端のどこにするかを決める。
**回した字は、伸びる向きも一緒に回る** — `r90` は下へ、`r270` は上へ伸びる。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図22 寄せ・太字・向き
parts:
  R1: resistor 1,1 2,1 10k
notes:
  - circle 2,2
  - text 2,2 left: left (番地が左端)
  - circle 2,3
  - text 2,3 center: center (番地が真ん中)
  - circle 2,4
  - text 2,4 right: right (番地が右端)
  - text 2,5 bold: bold で太字になる
  - text 4,1 r90: r90 で縦
  - text 5,5 r270: r270 で逆さ
  - source 7,1 blue
style:
  grid: on
  grid-to: 3,5
```

![図22 寄せ・太字・向き](out/01-syntax-22.png)

同じ種類の言葉を 2 回書くと、後に書いたほうが黙って勝つのではなく
行番号つきで返る。知らない言葉も、書ける言葉を添えて返る。

### 書き出し — `- source 番地 [色や大きさ]`

そのフェンスの中身を、**書いたとおりの姿で図に並べる**。囲みの ``` も付く。

プレビューではフェンスが図に差し替わるので、書いた YAML は読み手に見えない。
図の横に置いておくと、図と書き方を並べて読める。この文法リファレンスの
回路図はすべてこれで書き出してある。

中身は書き写すのではなく**フェンス自身から作る**ので、図を直すと書き出しも動く。
行送りは番地の刻みではなく字の高さで決まるので、行数が増えても図ほどは伸びない。
何行も続けて並ぶものなので、送りは字の注釈より詰めてまとまりとして読める形にしてある。

#### 行送り — `tight` / `loose`

| 語 | 行送り | 使いどころ |
| --- | --- | --- |
| `tight` | 字の高さちょうど | 長いフェンスを図の高さに収める |
| 書かない | その中間 (既定) | ふつうはこれ |
| `loose` | 字の注釈と同じ | 1 行ずつ指しながら説明する |

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図23 行送り
parts:
  R1: resistor 1,1 2,1 10k
notes:
  - text 3,1 blue bold: tight
  - source 3,2 tight
  - text 10,1 blue bold: loose
  - source 10,2 loose
style:
  pitch: 1
```

![図23 行送り](out/01-syntax-23.png)

`tight` でも**字の高さは下回らない**。それより詰めると、上の行の下がりと
下の行の上がりが噛む。pt では書けないのは大きさと同じ理由で、
図に入る値を実機で確かめたものに限るため。

**行番号は添えない**。書き写せる形であることが値打ちなので、書いていない字を
混ぜない。帯が指す行は、書き出しの ``` から数えれば見つかる。
字の見た目の言葉も同じように書ける (長いフェンスは `tiny` で組むと収まる)。

書き出せるのは、YAML とフェンスの記法に出てくる字まで。

### 色

| 色 | 値 |
| --- | --- |
| `red` | `#e5534b` |
| `blue` | `#4c8eda` |
| `green` | `#2ea043` |
| `orange` | `#d29922` |
| `ink` | 図の線と同じ色 (テーマで変わる) |

パレットの 4 色はテーマを変えても変わらない (明暗どちらでも読める明度を
選んである)。`ink` だけは**図の線と同じ色**になり、テーマに合わせて変わる。
注釈で図の一部を描きたいとき — たとえば部品に付かない電流の矢を
指し棒で描くとき — に使う。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図24 注釈の色
parts:
  R1: resistor 1,1 3,1
  R2: resistor 4,1 6,1
  R3: resistor 1,3 3,3
  R4: resistor 4,3 6,3
notes:
  - circle R1 red
  - circle R2 blue
  - circle R3 green
  - circle R4 orange
  - text 2,1.7 red center: red
  - text 5,1.7 blue center: blue
  - text 1,2 blue: "R1: resistor 1,1 3,1"
  - text 4,2 blue: "R2: resistor 4,1 6,1"
  - text 2,3.7 green center: green
  - text 5,3.7 orange center: orange
  - text 1,4 blue: "R3: resistor 1,3 3,3"
  - text 4,4 blue: "R4: resistor 4,3 6,3"
style:
  grid: on
```

![図24 注釈の色](out/01-syntax-24.png)

書けるのはこの 4 つだけ。明るいテーマでも暗いテーマでも読める値を選んであり、
テーマを変えても注釈の色は変わらない (地の色だけが変わる)。

印・枠・指し棒は色を書かなければ赤、字は書かなければ図のほかの文字と同じ色になる。

## 使える字と言語

図に出る字に書ける言語は **日本語と英語** (西欧の欧文の字も書ける)。日本語もそのまま出る — 字は描き上がった図に差し込み、
字の形は読み手の環境のフォントで出る (Noto Sans CJK JP・ヒラギノ・Yu Gothic など)。

### 書く所ごとの字

| 書く所 | 使える字 | 長さ |
| --- | --- | --- |
| 部品 ID、`points:` の名前 | 英数字と `_` `-` (日本語は書けない) | — |
| 機器 (`device`) の `pins:` のピンの名前 | 英数字と `_` `+` `-` (日本語は書けない) | — |
| `dipN` `sipN` の `pins:` のピンの名前 | 半角の英数字と記号 (引用符・`\`・`,` を除く。日本語は書けない) | 24 字まで |
| 部品の値 (型番を含む)、機器の `label:` | 英数字と半角の記号 (`,` と `=` を除く)、日本語の字と記号 (下の表) | 24 字まで |
| `l=` `i=` `v=` の字 | 値と同じ。`$…$` で囲むと数式の部分集合 (英数字・`\dot{…}`・`\mathrm{…}`・添字 `_`) | 値と同じ |
| 注釈の字 (`- text`)、題 (`title:`) | 値の字に `,` と `=` を足したもの (半角の記号は全部) | 60 字まで |
| 書き出し (`- source`) | 注釈の字と同じ | — |

ID とピンの名前に日本語を書けないのは、配線から指す名前 (`R1.1` `U1.TRIG`) とネットリストの名前になるため。
図に日本語の名前を出したいときは、ID はそのままにして `l=` や `label:` に書く
(例は [../examples/24-japanese.md](../examples/24-japanese.md))。

### 日本語として通す字の範囲

**決まりは 1 つ: 字送りの表を作った日本語フォント (Noto Sans CJK JP) に字形のある字を通す。**
ただし、見えない字 (改行しない空白・ソフトハイフン) と、前の字に重なる結合文字 (U+0300〜036F) は通さない。

文字コードの規格は境目ではない。**JIS X 0213 の字でも、フォントに字形が無ければ断る** (`Ł` `ł` など)。
**JIS X 0213 に無い字でも、字形があれば通る** (`𠮷`、`𰻞` など)。規格は、通す字を試験で見張るための一覧として使っている。

この決まりで書ける字は、おおよそ次のとおり (試験が全部の字で見張る)。

- **Shift_JIS (Windows の cp932) の全部の字** (7390 字)。JIS の第 1・第 2 水準の漢字と記号、NEC・IBM の拡張
  (丸数字・`㈱`・`髙` `﨑` など)。この中で字形が無いのは `≒` だけで、例外として通す (下の説明)
- **JIS X 0213 の字のうち字形のある 14111 字** (第 3・第 4 水準の漢字 `𠮟` `𩸽`、長音つきのローマ字 `Tōkyō`)。
  断るのは 255 字 (字形の無い東欧のラテン文字など 249 字、結合文字と見えない字 6 字)
- **ラテン 1 補助と `€`** (`Müller` `café` `N·m` `©` `®` `£` `½`)
- **BMP の外の漢字 (拡張 B〜H) のうち字形のある 2310 字** (`𠮷` など。JIS X 0213 の外の字も入る)

そのうえで、記号やギリシャ文字などよく使う字を足してある (下の表)。

| 字 | 例 |
| --- | --- |
| ひらがな・カタカナ (`ー` `・` を含む)、半角カナ | `でんち` `コンデンサ` `ﾃｽﾄ` |
| 漢字 (CJK 統合漢字と拡張 A。U+4E00〜9FFF・U+3400〜4DBF)、CJK 互換漢字 | `電池` `抵抗` `髙` `﨑` |
| 漢字 (拡張 B〜H。U+20000〜) のうちフォントに字形のある 2310 字 | `𠮷` `𠮟` `𩸽` |
| 欧文の字 (ラテン 1 補助。U+00A1〜00FF)、長音つきの母音 | `é` `ü` `ñ` `ß` `ø` `ā` `ō` |
| 和文の記号と括弧 | `、` `。` `々` `〆` `〃` `〇` `「」` `『』` `【】` `〈〉` `〔〕` `〖〗` `〜` `〒` `〓` |
| 全角の英数字と記号 (U+FF01〜FF5E)、全角の通貨記号 | `（9V）` `：` `％` `￥` `￠` |
| 丸数字・囲み字 | `①`〜`⑳` `ⓐ` `㈱` `㊤` |
| 単位の合字 | `㎑` `㎒` `㎷` `㏀` `㎌` `㎜` `㍉` |
| 単位と数の記号 | `°` `℃` `µ` `Ω` `±` `×` `÷` `·` `²` `³` `¼` `½` `‰` `′` `″` `№` `§` `¶` `©` `®` `£` `€` |
| ローマ数字 | `Ⅰ`〜`Ⅻ` `ⅰ`〜`ⅻ` |
| ギリシャ文字、キリル文字 | `α` `β` `Δ` `λ` `π` `А` `Я` |
| 句読点と引用符 | `…` `‥` `–` `—` `‘’` `“”` `†` `※` |
| 矢印・数学の記号 | `←` `→` `⇒` `∞` `√` `∑` `∫` `≒` `≈` `≠` `≦` `≧` `∴` |
| 図形、罫線 | `■` `□` `●` `○` `◎` `◆` `▲` `△` `▼` `★` `☆` `♪` `─` `│` `┌` `┼` |
| 半角の記号 | `<` `>` `&` `"` `!` `?` `;` `@` `*` `'` `` ` `` `\|` `:` `#` `$` `~` `^` `\` `{` `}` `[` `]` (注釈と題では `,` `=` も) |
| 全角の空白 | 注釈・題・`label:` と、引用符で囲んだ値の中 (`電源　基板`) |

`µ` と `Ω` は見た目の同じ字 (`μ` U+03BC、`Ω` U+2126) も通る。データシートから貼った値がどちらで来ても書ける。

Shift_JIS の外の記号は、Noto Sans CJK JP に**字形のある字だけ**を通す
(並びは `src/core/tex/charset.ts`)。Shift_JIS の字でこのフォントに字形が無いのは `≒` だけで、別のフォントから拾って出す。

**全角の空白**は、部品の 1 行 (`R1: resistor 1,1 3,1 10k`) では半角の空白と同じ語の区切りとして読む。
字として図に出るのは、注釈・題・機器の `label:` と、引用符で囲んだ値 (`"100k 1%"`) の中だけ。

**図の字は、描き上がった図に差し込む**
(英数字も日本語も半角の記号も同じ道)。字体は読み手の環境のゴシック体になる。
**書いた字から命令は作れない** (`\` `$` `{` `}` `^` `~` `#` `&` も字のまま出る)。

**値で書けない半角の記号は `,` と `=` だけ。** 部品の 1 行 (`R1: resistor 1,1 3,1 10k l=保護`) がフェンスの記法として読む —
`,` は番地、`=` は札 (`l=` `i=` `v=`)。注釈と題では書ける。値に要るときは全角の `，` `＝` を使う。

**YAML の決まりは別にある。** YAML が記法として読む字 (空白のあとの `#`、頭の `[` `{` `!` `*` `&` `|` `>` `@` `` ` `` `"` `'`、`:` と空白の並び) を書くときは、行か値を引用符で囲む。
例: `R1: "resistor 1,1 3,1 #5"`、`title: "図1 R1: 10k #2"`、`- text 1,2: "[注] {a}"`。
囲まないと YAML が別の意味に読む (空白のあとの `#` から後ろはコメントになって消える)。
消えた `#` の続きが字か数なら (`#5`)、図を描いたうえでお知らせで言う。コメントは `# 説明` のように空白を入れて書く。

`l=` `i=` `v=` の字を `$…$` で囲むと数式として読む。`$` を字として出すのは、囲んだ形でないとき (`l=$5`)。

**通さない字**は次のとおり。書くと行番号つきで、どの字がだめかと使える字を返し、その字のある値だけを落とす。

| 通さない字 | 例 | 理由 |
| --- | --- | --- |
| 東欧などのラテン文字 (ラテン 1 補助の外) | `Ą` `Ł` `ő` | Noto Sans CJK JP に字形が無い (JIS X 0213 の字でも約 250 字が無い) |
| 結合文字 (U+0300〜036F) | `e` + `́` | 前の字に重なる字で、幅を見積もれない。`é` のように 1 字になった形で書く |
| 見えない字 | 改行しない空白 (U+00A0)、ソフトハイフン | Web やデータシートから貼ると紛れ込む。見えないので直せない |
| フォントに字形の無い漢字 (拡張 B〜H の残り)、互換漢字補助 (U+2F800〜) | `𠀀` | 字形が無い |
| ハングル、絵文字 | `한` | 下の説明 |

`·` (U+00B7。単位の中点) と `・` (U+30FB。和文の中黒) は別の字で、どちらも書いたとおりに出る。

**絵文字**を通さないのは、図を PNG に焼く道具 (sharp) が色付きの字形を描けず白黒や別の字になること、
肌の色やつなぎ (ZWJ) で何文字かが 1 つの絵になって字の幅を見積もれないこと、の 2 つのため。

**中国語**の漢字は範囲に入るので書けるが、日本語のフォントで組むので、地域で形の違う字 (`骨` `直` など) は
日本の字形で出る。中国語の字形で出す指定は無い。

## 自動でやること

- **分岐の黒丸**: つながっている線・部品のリード・ピンが、**図の上で** 3 つ以上の向きへ出ている点に自動で打つ。
  2 つは通過か曲がりなので打たない。端が別の線の途中に乗った T 字にも打つ。
  線が曲がった先で別の線や部品のリードに重なって進むときは、書いた番地ではなく、重なりが始まる分かれ目に打つ。
  つながっていない線と交わるだけの所には打たない。
- **重なりの検出**: 同じ場所に 2 つ置いたら行番号つきで返す。
  どちらが間違いかは書いた人にしか分からないので、図には両方とも描く。
  端子 (`port`) だけは、ID が違えば別の端子・`vcc` `vee`・`ground` と同じ点に置ける (同じ点の別名になる)。
- **ネットリスト**: 図の下に畳んで出る。ポートが乗っているネットは
  ポート名、グラウンドが乗っていれば `GND`、どちらも無ければ `N1` から順に。
  グラウンドは離して描いても同じ節点として数える。

## 読めなかったとき

読めた部品は描き、読めなかった行は図の下に**行番号つき**で出る。
行番号は Markdown の行なので、そのまま直しに行ける。

```text
circuit: 7 行目: 種類 resistr は知りません (resistor のことですか?)
circuit: 9 行目: 0,26 は番地の形ではありません (番地は 1,1 から 99,99 まで。x が列、y が行)
```

頭の `circuit:` は、どのフェンスが言っているかの名札。プレビューの帯でも
CLI の標準エラーでも同じ形で出る。

**読めた部品が 1 つでもあれば図は出る。** YAML が転んだ行があっても、その行だけが
図から抜けて帯に出る。図が消えると、エディタで記号を置くことも動かすことも
できなくなるため。部品が 1 つも読めなかったときだけ、理由だけのカードが出る。

### 読めているが、思ったとおりには出ないもの

読めなかったわけではないので図は描ける。ただ、書いた人の思ったとおりには
出ないことがある。こういうものは**お知らせ**として、同じ帯に行番号つきで出る
(CLI では `お知らせ:` の名札が付く)。図は書いたとおりのまま描く。

- `--` でピンへ引いて**斜めに入る**とき
- 注釈の指し先が**部品 ID にも番地にも読める**とき
- ピンへ引いた線の途中に別の端が乗って見えるとき
- 線が、つながっていないピンの先を通るとき (図ではつながって見える)

見本は [../examples/errors/04-hints.md](../examples/errors/04-hints.md)。

#### お知らせを伏せる — `style: debug: off`

承知のうえで書いている図では、お知らせが毎回出るのが邪魔になる。
`style:` に `debug: off` と書くと、その図のお知らせだけが出なくなる。

```yaml
style:
  debug: off
```

- **伏せられるのはお知らせだけ**。読めなかった行は `off` でも必ず出る
  (伏せられると、直せるはずの間違いに気づけなくなる)
- **`check` は `off` でも言う**。文法を調べに行くために回すものなので、
  黙らせる指定より「見つけたことは言う」を優先する。伏せた図の見落としは
  ここで拾える
- 数えること自体はやめていない。処理系を組み込んで使う側 (`debug` は
  コンパイル結果に入っている) は、伏せた図のお知らせも受け取れる

## 題 (`title:`)

図の上に 1 行の題を載せる。書かなくてもよい。

```yaml
title: 図01 circuit フェンスの書き方
```

**題だけは `notes:` の字では置けない**。番地は `1,1` が最上段で、その上が無いため。
置き場所は図がどこまで広がったかから決まるので、ラベルも注釈も刻印も入れた
**図の左上**に載る。

大きさと太さは選べない (`large` の太字で固定)。1 枚に 1 つしか無いものなので、
選べるようにしても覚えることが増えるだけになる。色も選べず、図のほかの文字と
同じ色で出る。

書ける字は注釈の字と同じ (英数字・半角の記号・日本語。「使える字と言語」)。
`,` は YAML のブロック形式では引用符が要らない (フロー形式の中では `"…"` で囲む)。`:` が書けるので、
`title: "図02 R1: resistor の書き方"` のように部品の 1 行も題にできる
(YAML がマップとして読まないよう `"…"` で囲む)。

長さは 60 文字まで。折り返しは用意していないので、これを超える題は
図の幅をそれだけで決めてしまう。

## 見た目の設定 (`style:`)

テーマだけ選ぶなら 1 行で書ける。

```yaml
style: dark
```

細かく指定するときはマップで書く。

```yaml
style:
  theme: dark
  grid: on
  grid-to: 12,5
  width: 640
```

| 項目 | 書き方 | 既定 |
| --- | --- | --- |
| `theme` | `auto` / `light` / `dark` / `mono` | `auto` |
| `ink-color` | 線と文字の色 (`#rgb` か `#rrggbb`) | テーマの色 |
| `paper-color` | 端子の白丸など、地の色で塗るところ | テーマの色 |
| `grid-color` | グリッドの色 (点はこの色を薄めて描く) | テーマの色 |
| `grid` | `on` / `off` [大きさ] [色] | `off` |
| `grid-to` | グリッドを伸ばす先の番地 (`12,5`) | 使っている範囲 |
| `pitch` | 1 マスの大きさ (cm、0.5〜5) | `2` |
| `standard` | `american` / `european` / `jis` | `american` |
| `wire-width` | 線の太さ (pt、0.2〜4) | `0.8` |
| `width` | 出力の横ドット数 (120〜4000) | 読み手の字に合わせる |
| `stamp` | `on` / `off` (版を図の隅に刻む) | `on` |
| `check` | `on` / `off` (図の中身の検査を掛ける) | `on` |
| `debug` | `on` / `off` (お知らせを出す) | `on` |

`standard` は記号の流儀。`american` は抵抗がギザギザでコイルが巻線、`european`
(IEC 60617) は抵抗が箱でコイルが黒く塗った箱、論理ゲートも IEC の箱。`jis` は
**現行の JIS C 0617** (IEC 60617 準拠) で、抵抗が箱、**コイルが半円の連なり**、
電流は `european` と同じ矢、**電圧は + 側を指すまっすぐな矢** (`european` の弧は
− 側を指す)、論理ゲートは `american` と同じ MIL 記号 — 電験三種の問題用紙の図がこの形。「JIS の抵抗はギザギザ」は旧 JIS の記憶で、
JIS は 2 つある。

| 規格 | 抵抗 | コイル | 状態 | 近い流儀 |
| --- | --- | --- | --- | --- |
| 旧 JIS C 0301 | ギザギザ | 巻線 (ループ) | 1999 年に廃止 | `american` |
| 新 JIS C 0617 (IEC 60617 準拠) | 長方形 (箱) | 半円の連なり | 1997・1999 年に制定、現行 | `jis` |

`jis` が指すのは現行の C 0617 だけ。旧 JIS の流儀は無い (廃止された規格で、
試験にも現行の教科書にも出ない。見た目は `american` とほぼ同じ)。

線を太くすると、**グラウンドの記号は自動で広がる**。3 本の横棒の間隔は
記号の側で決まっているのに、棒の太さは線に付いてくるので、そのままだと
棒の間の白が先に無くなって 1 つの塊に見える。棒の間に白が残る大きさまで
広げている (細い線のときは記号の既定のまま)。

これらの色は `#rgb` か `#rrggbb` だけを受ける。名前 (`red` など) は通さない
(検証済みの値しか図に入れないため)。名前で選びたいときはテーマを使う。
LED の値の `red` (`D1: led 3,1 3,3 red`) はテーマの色ではなく図に出る字なので、この決まりは掛からない。

**色は `"…"` で囲む**。YAML は `#` から先をコメントとして落とすので、
`ink-color: #333` と書くと値が空のまま届く。囲み忘れたときは、
その旨を行番号つきで返す。

```yaml
style:
  ink-color: "#333"
```

### 図の大きさ — 既定は読み手の字に合わせる

`width` を書かなかった図は、**プレビューでは読み手の地の文に合わせて出る**。
注釈の `normal` がちょうど地の文と同じ大きさになる倍率で、
`markdown.preview.fontSize` を変えても拡大しても付いてくる。

合わせる先を表示に置いてあるのは、図の側では合わせようがないため。
図はドットで外寸が書かれた SVG で出てくるので、そのまま貼ると注釈の字が
周りの文章と噛み合わない (`normal` は 12pt = 16 ドットで動かないのに、
プレビューの地の文は既定 14 ドットで読み手が変えられる)。図の指定を
いくつにしても、読み手が字の大きさを変えれば同じだけずれる。

`width` を書いた図は、書いたとおりのドット数のまま。パネルより広い図は
どちらもパネルの幅まで縮む (縦横比はそのまま)。CLI が書き出す SVG は
**素の大きさのまま**で、貼り先の字の大きさをこちらから決めない。

### テーマ

- `auto` — **既定**。エディタの文字色をそのまま使うので、明るいテーマでも
  暗いテーマでも読める。1 枚描いた図をどちらでも使い回す (描き直さない)。
- `light` / `dark` — 明暗を決め打ちする。ノートの見た目を固定したいとき。
- `mono` — 黒一色。資料に貼るときや印刷するとき。**注釈の色も潰れる** —
  「黒一色」と言っている以上、注釈だけ色が残ると説明が嘘になるため。
  色を使いたい図では `mono` を選ばない。

### グリッド

`grid: on` にすると、部品を置ける位置が点で出る。行の番号は左に、列の番号は上に出て、
番地 `x,y` (列,行) と同じ数で読める。

**点は薄く、行と列の番号は濃く**出る。点は位置の目安でしかないが、
番号は読んで番地を数えるものなので、濃さを分けてある
(色は 1 つで、点だけを薄めて描いている)。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図25 グリッド
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
notes:
  - source 4,1 blue
style:
  grid: on
  grid-to: 4,3
```

![図25 グリッド](out/01-syntax-25.png)

`grid-to` を書くと、使っていない範囲までグリッドが伸びる。
部品を動かす先が見えるので、番地を書き換えながら組むときに使う。

#### 行と列の番号の大きさ・色

`on` のあとに**大きさと色**を書ける (`grid: on large red`)。
語は注釈と同じ並びで、**順不同**。書かなければ既定のまま。

| 語 | 使える値 |
| --- | --- |
| 大きさ | `tiny` / `small` / `normal` / `large` / `huge` |
| 色 | `red` / `blue` / `green` / `orange` / `ink` |

変わるのは**字だけ**で、点は `grid-color` のまま。図を大きく貼るときや、
番地を読みながら説明するときに字を大きくする。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図26 グリッドの字の大きさと色
parts:
  R1: resistor 1,1 3,1 10k
  C1: capacitor 3,1 3,3 100n
notes:
  - source 5,1 blue
style:
  grid: on large red
```

![図26 グリッドの字の大きさと色](out/01-syntax-26.png)

資料に貼る図では `grid: off` に戻してもよい。この文法リファレンスの図は、
どの番地に何を置いたかを数えられるように付けたままにしてある。

## 計算のための値 (`spice:`)

回路図を SPICE のネットリスト (`.cir`) に書き出すための欄。**図には出ない**。フェンスは計算せず、
字を書き出すだけで、回すのは ngspice や LTspice の仕事 (`circuit-fence spice` で `.cir` が出る。fence-mcp の
`fence_simulate` は、書き出して回すところまでする)。

```text
spice:
  analysis: ac dec 50 10 1M   # 解析。SPICE の行ではなく語で書く
  in: V1                      # 利得の分母にする電源の ID (波の電源が 1 つなら省ける)
  out: out                    # 見る節点。ネットの名前 (out という名前の端子があれば省ける)
  temp: 85                    # 回す温度 (℃)。省けば 27
  V1: ac=1 freq=1k offset=2.5 # 部品の ID: 鍵=値 …
```

**数はフェンスの読み方で読む** — `1M` は 1 メガ (SPICE の `1M` は 1 ミリ)。`.cir` には接頭辞を開いた数で書く。

| `analysis:` | 中身 |
| --- | --- |
| `op` | 動作点 |
| `ac dec 点数 始 終` | 周波数特性 (`dec` のほかに `oct` `lin`) |
| `tran 刻み 長さ [記録の始め]` | 時間波形 (`tran 1u 5m`) |
| `dc 電源のID 始 終 刻み` | 直流の掃引 (`dc V1 0 5 50m`)。続けて 2 つめの電源も書ける (`dc V1 0 5 50m I1 0A 50u 10u`。線の族になる) |
| `dc temp 始 終 刻み` | 温度の掃引 (`dc temp -40 85 5`)。2 つめにも書ける (`dc V1 0 5 50m temp -40 85 62.5`) |
| `fft 刻み 長さ [記録の始め]` | スペクトル (`fft 1u 20m`)。時間波形を回して、周波数の成分に分ける |
| `noise dec 点数 始 終` | 出口の雑音と、入口に直した雑音 |
| `pz` / `tf` / `sens` | 極と零点 / 直流の小信号の利得と入出力抵抗 / 出口の直流の電圧の、部品の値への感度 |
| `disto dec 点数 始 終` | 小さい振幅での 2 次・3 次の高調波ひずみ (振幅は入口の電源の値) |
| `sp dec 点数 始 終` | S パラメータ。`in:` の電源と `out:` の節点に 50 Ω の口をつなぐ (`V1: z0=75` で替える) |

| 部品 | 書ける鍵 |
| --- | --- |
| `sine` `triangle` | `freq=` (tran と fft で必須) `offset=` `phase=` (度) `ac=` `z0=` `v=` |
| `square` | 上に加えて `duty=25%` |
| `vsource` / `isource` | `pwl=0:0,1m:5,2m:0` (折れ線の波形。「時刻:高さ」を 10,000 点まで。図の値の代わりに使う。`ac` など時間を回さない計算では、始めの高さで止まっている) |
| `vsource` `battery` `solar` / `isource` | `v=` `ac=` `z0=` / `i=` `ac=` |
| 抵抗の仲間 / 容量 / `inductor` | `r=` / `c=` / `l=` (図の値が数でないとき。書くと、値の差し替えはできない) |
| 容量 / `inductor` | `ic=5V` / `ic=10mA` (時間波形を始めるときの電圧・電流。単位は省けない) |
| `switch` `button` `reed` | `state=on` か `state=off` (**必須**) |
| `spdt` `slide-switch` (KiCad の `SW_SPDT` と 3 端子のジャンパも) | `state=` に、**共通の端とつながるピン**の名前か番号 (`state=out1`)。どこにもつながないなら `off` (**必須**) |
| `potentiometer` | `pos=50%` (つまみを使うとき必須。0% が先に書いた番地の側) |
| ダイオード・`npn` `pnp`・FET | `model=2SC1815` (図の値と違うモデルで回すとき) |
| `opamp` | `gbw=3M` (既定は 1 MHz) `vp=5` `vn=0` (電源の電圧。両方書くと、出力が電源で振り切れる。下の「内蔵の IC」) |
| `transformer` | `lp=2u ls=8u k=0.99` (**必須**。黒丸は `A1` と `B1`) |
| `speaker-piezo` `earphone-crystal` | `c=20n` `ic=` (コンデンサーとして回す) |
| ほかの 2 端子 (`speaker` `lamp` など) | `r=8` (書けば抵抗として回す) |
| どの部品でも (`.subckt` を渡したとき) | `nodes=E,B1,B2` (`.subckt` の足の順に並べた、図のピンの名前。下の「`.subckt` を渡す」) |
| IC・ロジック・マイコンボード・機器・`opamp`・`regulator`・`kicad` | `state=off` (その部品を外して計算する) |

- **波の電源の図の値は振幅** (0-p) として回す。`phase=0` の始まりは、`sine` が真ん中から上り、`square` が立ち上がり、
  `triangle` が底 (オシロスコープの図の `wave:` と同じ)。`phase=` は `analysis:` を書いたときだけ効く
- **電圧を書いた `vcc` / `vee`** は、ほかに電源がつながっていなければ理想の電源を補う。電源がつながっていれば、
  記号の電圧と違っても電源のほうで回し、そう言う。電圧の無い `vcc` に電源も無ければ断る
- **電源とコイルだけの輪** (電源に直にかけたコイルやトランス) には 1 mΩ を直列に入れる (直流では短絡で、解けないため)
- **モデルのある型番**: `1N4148` `1S2076A` `1N4001` `1N4007` `1N5817` `1N5819` `1N60` `2SC1815` `2SA1015` `2N3904` `2N3906` `2N2222` `PN2222` `2N7000`
  (`1N4148W` `1N4148WS` も `1N4148` と同じ)。
  代表値に寄せた簡単なモデルで、メーカーのモデルではない。表に無い型番は種類ごとの標準のモデルで代用し、そう言う。
  手元に `.model` があるときは、`fence_simulate` の引数 `models` で渡せる (フェンスの中には書けない。下の「モデルを渡す」)
  LED は値の色、ツェナーは値の電圧 (`5.1V`) から決める
- **`opamp` の記号は、`vp=` と `vn=` を書かなければ理想に近いモデル** (利得 100 dB)。記号に電源の端子が無いので、出力は電源電圧で振り切れない
- **`noise` `pz` `tf` `disto` `sp` には、入口の電源と見る節点の両方が要る** (`sens` は見る節点だけ)。どちらかが決まらなければ断る
- **`ic=` を 1 つでも書くと、動作点を求めずに始める** (SPICE の `uic`)。書いていない容量は 0 V、コイルは 0 A から
- `out:` に電流計の ID を書くと、`dc` ではその電流を見る (トランジスタの特性曲線)。`tran` では、図に置いた電流計の電流が、
  書かなくても電圧とは別の枠の波形になる (4 個まで)
- **温度で変わるのは半導体だけ。** 抵抗・容量・コイルの値、ツェナー電圧、トランジスタの hFE は変わらない
- `.cir` に書き出すとき、`fft` は時間波形 (`.tran`) だけ、`sp` は口を足した `.ac` になる (変換と S パラメータの計算は `fence_simulate` がする)
- 内蔵のモデルが無い IC・ロジック・マイコンボード・機器は書き出せない。**書き出せない部品が 1 つでもあれば、その図は書き出さずに断る**。
  周りの回路だけを見たいときは、`U1: state=off` と書いた部品を外して計算する (足は開いたまま。外したとお知らせで言う)
- `ground` が要る (0 V の基準)。直流の道の無い節点は 1 GΩ で GND につなぐ
- 補った物と代用した物は、全部お知らせで言う

例は [26-spice.md](../examples/26-spice.md)。

### モデルを渡す (`fence_simulate` の `models`)

型番 → `.model` の 1 文を渡すと、値か `model=` に同じ名前を書いた部品が、そのモデルで回る (大文字と小文字は区別しない)。
内蔵の表と標準のモデルより先に使う。

```text
BAS16 → .model BAS16 D(IS=2.52n N=1.752 RS=0.568 CJO=4p TT=20n)
```

- **ここだけは、数を SPICE の読み方で読む** — `1M` は 1 ミリ、`1MEG` が 1 メガ
- 受けるのは `D` `NPN` `PNP` `NMOS` `PMOS` (`LEVEL` は 1〜3) `NJF` `PJF` `VDMOS`。暗号化されたモデルは受けない。`.subckt` は下
- 書かれた字はそのまま ngspice に渡さず、鍵と数に読み直して組み直す。**知らない鍵は、名前を挙げて断る** (落とすと答えが変わるため)。
  `mfg=` `Iave=` のような覚え書きと定格は、落としたと言って続ける
- 返すネットリストには、渡されたモデルの中身を載せない
- **モデルを使ってよいかは、配っている所の条件で、渡す人が確かめる。** 外のサーバーへ送ることを断っている条件もありうる

#### `.subckt` を渡す

`models` には `.subckt` 〜 `.ends` も渡せる。メーカーが `.subckt` で配る MOSFET・IGBT・オペアンプ・レギュレーターなどや、UJT のように
SPICE の素子に無い部品を回すときに使う。中で使う `.model` `.param` `.func` と下請けの `.subckt` も、同じ字に入れる。

```text
2N2646 → .subckt 2N2646 1 2 3
         DE 1 4 DEMIT
         …
         .model DEMIT D(IS=1e-14 N=1)
         .ends
```

```text
parts:
  Q1: kicad 6,5 Device/Q_NUJT_BEB 2N2646
spice:
  Q1: nodes=E,B1,B2          # .subckt の足 1・2・3 につながる、図のピン
```

- **足の並びは推測しない。** `nodes=` に、`.subckt` の足の順に図のピンの名前 (か番号) を並べる。並びはモデルの注釈か、配っている所の資料で確かめる。
  `.subckt` の足の名前が図のピンの名前と全部同じなら省ける (番号だけの足は、合って見えても省けない)。どう結んだかはお知らせで言う
- どの部品にも当てられる (2 本足は `D1: nodes=A,K`、抵抗などは `1` と `2`)。つながっていない足と、`.subckt` に無いピンへの配線は断る
- **1 回路ぶんのモデルを、何回路も入っている IC に当てる**ときは、組を `;` で並べる (`U1: nodes=3,2,8,4,1;5,6,8,4,7`)。
  KiCad のユニットに分かれた記号では、ユニットごとに書いてもよい。電源のユニットのピンも指せる (`U1A: nodes=+,-,V+,V-,1`)
- 受ける素子は `R` `C` `L` `K` `D` `Q` `J` `M` `B` `E` `F` `G` `H` `V` `I` `S` `W` `T` `X`。`POLY` `VALUE=` `TABLE`、PSpice の `VSWITCH` `ISWITCH`、
  抵抗などの `.model … RES`、LTspice の `Rser=` `Rpar=` `Cpar=` と理想ダイオード (`Ron` `Roff` `Vfwd`) も読む
- **式も読む**: 四則・`**`・比べる演算子・`? :`・`if` `limit` `min` `max` `abs` `sqrt` `exp` `ln` `log10` `pwr` `pwrs` `table` `u` と三角関数など。
  `log` は自然対数。`^` は方言で意味が変わるので、右が `2` のような数のとき (累乗) と、両方が比べた結果のとき (排他的論理和) だけ読む。
  負の数の整数でない累乗は、大きさの累乗にする
- **断る物** (行番号と理由を言う): コードモデル (`A`)・デジタル (`U`)・`LAPLACE`・微分と積分 (`ddt` `sdt`)・乱数・`.include` `.lib` `.control` `.ic`・
  `AC` の大きさのある電源・MOSFET の `LEVEL` 4 から上 (BSIM)・ngspice に無い鍵
- 値の中の `TEMP` は、`temp:` の温度 (省けば 27 ℃) で決まる。そういうモデルでは `dc temp` は断る。`disto` も断る
- 64,000 字、1 つの文は 8,000 字、入れ子 8 段、広げた後の素子 2,000 個まで。大きなライブラリは、使う部品の分だけを渡す
- 渡された字は ngspice に届かない。節点・素子・モデルの名前も付け直し、数と、読み直した式だけで組み直す

### 内蔵の IC

`dip8` `dip14` `ic` `kicad` で描いた次の IC と、`regulator` は、そのまま計算できる。**自分で書いた代表値の簡単なモデルで、メーカーの SPICE モデルではない。**
数はデータシートの標準値 (25 ℃) から採り、足は部品カードの名前で結ぶ (`LM358P` のような別の綴りも同じ IC に当たる)。
**部品カードの無い `TL074` `TL081` `TL084` `MCP6001` `MCP6004` `LM339` `LM555` `NA555` は、`dip8` などでは計算できない** — `kicad` で描く
(オペアンプと比較器は、`opamp` の記号に `vp=` `vn=` を書いてもよい)。

| 型番 | モデルにある物 |
| --- | --- |
| `LM358` `LM324` (`LM2904` `LM2902` なども) | GBW・スルーレート・出力の届く所 (+ 側は電源 − 1.5 V、− 側は 5 mV)・出力の電流の上限 (− 側の電源の近くでは 30 µA しか吸えない)・消費電流 |
| `TL071` `TL072` `TL074` `TL081` `TL082` `TL084` | 同じ。出力の届く所は電源の内側 1.5 V |
| `LM741` | 同じ。出力の届く所は電源の内側 1 V。GBW は LM741 の表に無く、立ち上がり時間から出した 1.17 MHz |
| `NE5532` `NJM4556A` | 同じ。出力の届く所は電源の内側 2 V と 1.5 V。`NE5532` の 2 V と、`NJM4556A` の電流の上限 0.1 A は表に無い数 |
| `MCP6001` `MCP6002` `MCP6004` | 同じ。出力は電源の内側 25 mV まで振れる。GBW 1 MHz、0.6 V/µs |
| `LM393` `LM339` (`LM2903` `LM2901` なども) | 比較器。出力は**オープンコレクタ**で、L に引くだけ。**H にするには引き上げの抵抗が要る**。`opamp` の記号でも、`vp=` `vn=` を書けばこの出力になる |
| `NE555` (`NA555` `SA555` `SE555` `LM555` も) `TLC555` | しきい値 (電源の 1/3 と 2/3。`CONT` で動く)・`RESET`・放電の足・H と L の出力の電圧・消費電流 |
| `7805` などの 78xx、`78L05` などの 78Lxx | 出力の電圧・入力と負荷での変化・要る入出力の差 (2 V、78L は 1.7 V)・電流の上限・消費電流 |
| `LM317` | OUT と ADJ の間の 1.25 V・ADJ の 50 µA・要る入出力の差・電流の上限 (`regulator` の `gnd` の足が ADJ) |
| UJT の `2N2646` `2N2647` (KiCad の記号 `Device/Q_NUJT_BEB` `Q_PUJT_BEB` `Transistor_BJT/2N2646` など) | スタンドオフ比 (0.655 と 0.75)・ベース間の抵抗 6.9 kΩ・負性抵抗・ピーク点と谷点の電流・飽和電圧。ほかの型番は 2N2646 の数で代用し、そう言う |

```text
U1: opamp 5,3 LM358          # 記号には電源の足が無いので、
spice:
  U1: vp=5 vn=0              # 電源の電圧を書くと、LM358 のモデルになる
```

- **`opamp` の電源は図の `vcc` から取らない。** 電源が 2 つ以上ある図で、どれか決められないため。`dip8` や `kicad` で描けば、電源の足から取る。
  表に無い型番の `opamp` に `vp=` `vn=` を書くと、電源いっぱいまで振れる標準のオペアンプになる
- 使わないゲートと同じで、出力をつないでいないオペアンプは数えない。電源・入力・`RESET` の付け忘れと、モデルに無い足への配線は断る
- **発振する 555 には直流の答えが無い。** 動作点の欄はしきい値でつり合った値で、意味を持たない。`tran` で回すと、周波数と H の割合を波形から測って返す。
  `op` と `dc` では前の状態を覚えず、`TRIG` が低いときだけ H とする
- **比較器の発振も `tran` で見る。** H と L は時間波形の中でだけ切り替わる。動作点では、しきい値で釣り合った途中の電圧が出ることがある
- **UJT の発振は `tran` で見る。** 始めの値を `CE: ic=0V` と書く。データシートには標準値が無いので、スタンドオフ比と抵抗は範囲の真ん中、
  ほかは範囲に入る数を選んである。**実物のスタンドオフ比は 0.56〜0.75 (2N2646) とばらつき、周波数もその分変わる。**
  温度・ベース 2 側の抵抗の変化は無い。オンに変わる速さはデータシートに無い数 (0.3 µs) なので、CE が 10 nF より小さい回路のパルスの高さと幅は当てにしない。
  PUT (`2N6027` `2N6028`) は別の素子なので断る。
  足は名前 (E・B1・B2) で結ぶ — KiCad の `2N2646` の**ピンの番号はデータシートの足の番号と違う** (足の場所はフットプリントと合う)
- UJT のある回路は、解き方を `method=gear` に替える (既定では、オンに変わる所で電圧が行き過ぎる)。コイルと容量の振動は、少し早く収まって見える
- **モデルに無い物**: 入力のバイアス電流・オフセット電圧・入力の電圧の範囲、温度、発熱と保護、雑音。レギュレーターは即座に追うので、過渡の速さや、
  出力のコンデンサーで発振するかは見られない
- **実物と合わないと分かっている所**: NE555 の L の出力を 100 mA で使うとき (データシートの標準 2 V に対して 0.9 V)、100 kHz より上の 555 の周波数
  (切り替わりの遅れの分)、軽い負荷でのレギュレーターの入出力の差 (1 A の値を使うので、実物より早く下がる)、短絡したときの 78xx の電流 (絞り込みが無い)
- `disto` は IC のひずみを数えられないので断る。`fft` か `tran` で見る

### KiCad の記号を計算する

`kicad` で描いた部品のうち、次の物は**今までの記号と同じモデルで計算する**。値は記号の後ろに書く (`spice:` の `r=` などでもよい)。

```text
R1: kicad 5,3 Device/R_US 1k
Q1: kicad 8,5 Transistor_FET/AO3400A
SW1: kicad 11,5 Switch/SW_SPDT
spice:
  SW1: state=A                # 共通の端とつながるピン
```

| 記号 | 計算での扱い | 値か `spice:` |
| --- | --- | --- |
| `Device/` の `R` `C` `C_Polarized` `L` `Battery` `Battery_Cell` (`_Small` `_US` も) | 抵抗・容量・コイル・電池 | 値か、`r=` `c=` `l=` `v=` (**必須**) |
| `Device/` の `D` `D_Schottky` `D_Zener` `LED` | ダイオードの仲間 | 値か `model=` (型番。ツェナーは電圧 `5.1V` が必須、LED は色 `red`) |
| `Device/R_Potentiometer` / `Device/Thermistor_NTC` | 可変抵抗 (0% が 1 番の側) / 抵抗 | 値か `r=`、可変抵抗は `pos=` も |
| `Switch/SW_Push` `Switch/SW_SPST` `Jumper/Jumper_2_Open` `Jumper/SolderJumper_2_Open` | スイッチ | `state=on` か `state=off` (**必須**。off は「外す」ではなく「開く」) |
| `Switch/SW_SPDT` と、`Jumper/` の 3 端子 (`Jumper_3_Open` `SolderJumper_3_Bridged12` など) | 切り替えスイッチ | `state=` に、共通の端とつながるピンの名前か番号。`Bridged12` `Bridged123` は、書かなければ記号の姿のとおりにつなぐ |
| `Device/` の `Fuse` `Polyfuse` `FerriteBead` `Buzzer` `Speaker`、`Motor/Motor_DC` | `r=` を書けば抵抗で代用 | `r=` |
| 古いライブラリの `Device/Q_NPN_BCE` `Device/Q_PMOS_GSD` など | 値の型番のモデル。無ければ標準のモデル | 値か `model=` |
| `Diode/` のダイオード・ショットキー・ツェナー、`Transistor_BJT/` の NPN と PNP、`Transistor_FET/` の N と P の MOSFET | 型番のモデル。無ければ標準のモデル | `model=` (値に別の型番を書けば、そちら) |
| `Connector/TestPoint` (`_Small` `_Probe` も) | 計算では読み飛ばす (電流が流れないので、数は変わらない) | |
| `Regulator_Linear/` の 78xx・78Lxx・LM317、`Timer/` の 555、`Amplifier_Operational/` の LM358 など、`Comparator/` の LM393・LM339、`Device/Q_NUJT_BEB` などの UJT | 上の「内蔵の IC」 | |
| `Simulation_SPICE/` の `D` `NPN` `PNP` `NMOS` `PMOS` `NJFET` `PJFET` `Potentiometer` | 同じ名前の部品 | 値か `model=` / `r=` `pos=` |
| `Simulation_SPICE/` の `VDC` `IDC` `VSIN` `VPULSE` | 直流の電圧源と電流源・`sine`・`square` | 値 (`5V`) か `v=` `i=`。波は `freq=` なども |
| `Simulation_SPICE/` の `VPWL` `IPWL` | 折れ線の電圧源と電流源 | `pwl=0:0,1m:5` (**必須**) |
| `Simulation_SPICE/` の `ISIN` `IPULSE` | 正弦波と方形波の電流源 (1 番から 2 番へ中を流れる) | 値 (`2m`) か `i=`。`freq=` なども |
| `Simulation_SPICE/` の `ESOURCE` / `GSOURCE` | `C+` と `C-` の間の電圧で動く電圧源 / 電流源 (`N+` から `N-` へ中を流れる) | 利得の数 (`10`、`1m`) か `gain=` (**必須**。式は書けない) |
| `Simulation_SPICE/SWITCH` | `C+` と `C-` の間の電圧で閉じるスイッチ | `thr=2.5` (閉じる電圧。**必須**) `hys=` `ron=` (既定 1 Ω) `roff=` (既定 1 TΩ) |
| `Simulation_SPICE/TLINE` | 損失の無い線。書いた時間だけ遅れて届く | `td=10n` (**必須**) `z0=` (既定 50 Ω) |
| `Simulation_SPICE/VOLTMETER_DIFF` | 2 点の差を `out` に出す電圧計 | |
| `Simulation_SPICE/OPAMP` | `opamp` の標準のモデル。電源のピンがあるので、出力は電源で振り切れる | `gbw=` |

- **ピンは番号ではなく、KiCad の名前 (`A` `K`、`B` `C` `E`、`G` `D` `S`) で結ぶ。** パッケージで番号の並びが違っても取り違えない
- **種類は記号の説明の字で決める。決めきれない物は、推測せずに断る** — ダーリントン、抵抗入り、2 個入り、JFET、TVS、可変容量など。
  外して計算するなら `state=off` と書く
- `Simulation_SPICE/` の `NMOS_Substrate` `PMOS_Substrate` は、`Bulk` をソースと同じ所につないだときだけ計算する。
  `NPN_Substrate` `PNP_Substrate` も計算できる
- `Simulation_SPICE/` のほかの記号 (式で書く `BSOURCE`、`VEXP`、雑音の電源、IBIS など) は断る
- 値の差し替え (`fence_simulate` の `values` `sweep`) は、値を記号の後ろに書いた部品なら、今までの記号と同じに使える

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

## バージョン

**番号は 1 つだけ**。構文にも処理系にも同じ番号が付く。
`circuit-fence 0.6.0` が組んだ図なら、その図の構文も 0.5.0 のもの。

構文に別の番号を振っていないのは、振ると変更のたびに「構文が上がるのか
処理系だけか」を決める手間が増えるのに、それで良くなるのは
「新しい構文を古い処理系で開いた」ときの文面だけだから。いまは知らない項目も
知らない語も[行番号つきで返る](#読めなかったとき)ので、そこは足りている。
構文が変わったことは semver の minor と
[CHANGELOG](../CHANGELOG.md) が表す。

### 図に刻む (`stamp:`)

何も書かなくても、その図を組んだ処理系の版が右下に出る。
消すときは `stamp: off` を書く。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図27 版の刻印
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
notes:
  - source 4,1 blue
style:
  grid: on
```

![図27 版の刻印](out/01-syntax-27.png)

置き場所は番地からではなく、**図がどこまで広がったか**から決まる。
上の図で刻印が書き出しの右下に付いているのは、書き出しがそこまで
張り出しているため。

**字は書かない**。書けるのは出す/出さない (`stamp: on` / `off`) だけで、番号は処理系が埋める。
手で書けるようにすると、拡張機能を更新した瞬間にその字が嘘になる
(表示が無いことより、古い番号が出ているほうが害が大きい)。

刻印はグリッドと同じ色で、回路より薄く出る。`grid-color` で色が変わる。

### 図に残る (`data-circuit-fence`)

刻まない図にも、版は書き出した `.svg` の根に必ず入っている。

```text
<svg data-circuit-fence="0.8.0" ...>
```

図の見た目は変わらない。資料に貼った `.svg` を後から見て、どの版で描いたかを
確かめるためのもの。プレビューの図も同じ属性を持っている。

### 処理系に訊く (`--version`)

```bash
circuit-fence --version
```

## 書き出す (CLI)

```bash
circuit-fence render <ファイルかディレクトリ...> [--out <出力先>]
circuit-fence check  <ファイルかディレクトリ...>
circuit-fence spice  <ファイルかディレクトリ...> [--out <出力先>]   # SPICE のネットリスト (.cir)
circuit-fence from-kicad <図.kicad_sch...> [--out <出力先>]           # KiCad の回路図 → フェンスの入った .md
circuit-fence to-kicad <ファイルかディレクトリ...> [--out <出力先>]   # フェンス → KiCad の回路図 (.kicad_sch)
circuit-fence --version
```

`.md` からは ` ```circuit ` フェンスを取り出し、`.yaml` はそのまま 1 枚として扱う。
1 枚につき `.svg` が出る。見出しとネットリストは標準出力に、読めなかった行と
お知らせはプレビューと同じ文面で標準エラーに出る (ブレッドボードとユニバーサル基板のフェンスと同じ分け方。
`2>/dev/null` でネットリストだけを取れる)。

### `from-kicad` — KiCad の回路図を読む

KiCad 6 以降の回路図 (`.kicad_sch`) を、`circuit` フェンスの入った `.md` にする。KiCad は要らない。

```bash
circuit-fence from-kicad amp.kicad_sch   # amp.md ができる
```

| KiCad の物 | フェンスでの書き方 |
| --- | --- |
| 部品 | `kicad` の部品。位置・向き・ユニットをそのまま写す。抵抗なども `Device/R` のまま (`resistor` には直さない) |
| 電源の印 | `ground` `vcc` `vee` |
| 名札 | `port` |
| つながない印 | `unused:` |
| 線と丸 | `wires:`。KiCad と同じく、丸か名札の無い所では、線の途中に乗ったピンをつながない |
| 計算の欄 (`Sim.Params`) | 部品の値と `spice:` |

- 内蔵に無い記号は `.tommie-fence/kicad/` に写す。図を描くときに自動で読まれる。上のフォルダに置き場があればそこへ、無ければ出力先に作る
- VS Code では、命令「KiCad の回路図を取り込む」でも同じことができる。playground は `.kicad_sch` を落とすと開く
- 既にある `.md` と、中身の違う同じ名前の記号は、上書きしない
- 空白のある値は、引用符で囲んで写す (`"100k 1%"`)
- バスの絵は写さない。1 本のバスに名札が 2 つあると KiCad は中の線を 1 対 1 でつなぐので、その分は名札の名前をそろえて残す
- 同じ名前の部品が 2 つ以上あれば、番号を付けて分ける (`R1` と `R1_2`)
- 記号の名前に参照へ書けない字 (コンマ・空白・漢字など) があれば `_` に直し、番号の無いピンには仮の番号 (`X1`) を付ける。どちらもお知らせで言う
- **何枚ものシートの図面は、1 枚ずつ読む。** 子のシートのファイルの名前をお知らせに並べるので、それも `from-kicad` に渡す。子の図の出入り口 (階層ラベル) は `port` になる。親の図では、子のシートの箱とそのピンを写さないので、そこへ来る線は開いたまま残る
- **写さない物は、必ずお知らせで言う**: 子のシート・バス・注釈・絵・電源の旗 (`PWR_FLAG`) と、フェンスの値に書けない字 (`10k,5%`)
- 写した図は読み直して、つながりを KiCad の図面と突き合わせる。違う所があれば、お知らせで言う
- KiCad 5 までの `.sch` は読まない。KiCad で開いて保存し直す

### `to-kicad` — KiCad の回路図を書き出す

フェンスを KiCad 9 以降の回路図 (`.kicad_sch`) にする。KiCad は要らない。

```bash
circuit-fence to-kicad amp.md   # amp.kicad_sch と amp.kicad_pro ができる
```

- 位置・向き・線・値・`unused:` を写す。記号の字は図面に埋めるので、ライブラリが手元に無くても開ける
- `resistor` `npn` `led` などフェンスの部品は、**KiCad の標準の記号** (`Device:R` `Device:Q_NPN` など) に割り当てる。
  ダイオードやメーターの向きも合わせる。2 端子の間が狭ければ小さい記号 (`Device:R_Small`) にする
- 合う記号の無い部品 (`ic` `dip8` `opamp` ロジックゲートなど) と、斜めに置いた 2 端子は、ピンの番号と名前を持つ**箱の記号**にする。
  つながりは正しく写るが、KiCad のライブラリの部品ではないので、基板に進むときは KiCad で部品を選び直す。
  はじめから KiCad の部品で書きたいときは `kicad` の部品で置く
- トランスは巻線の位置どおりに写す。KiCad の記号には極性の点が無い
- 線の角や途中がほかのネットの端や丸に当たる所は、反対に折るか、線を引かずに同じ名前の名札 (`LINK1`) 2 つでつなぐ
- 電気を受けるだけの電源のネットには、KiCad の検査 (ERC) のための旗 (`PWR_FLAG`) を 1 つ付ける
- **書いた図面は読み戻して、つながりをフェンスの図と突き合わせる。違えば書かない。** フェンスでは触れているだけの端はつながらないが、
  KiCad では同じ場所に来た端がつながる。そのときは、どのピンどうしかを言う
- 注釈 (`notes:`)・計算の値 (`spice:`)・番地の名前 (`points:`) は書き出さず、お知らせで言う
- 自分で書いた図面は書き直すが、**KiCad で保存した図面は上書きしない**

### `check` — 図を描かずに確かめる

何も書き出さず、読めなかった行とネットリストと **ERC** を出す。
図を描かないので、`examples` 全部でも 0.1 秒で終わる。
書きながら回すときと、CI で文法だけを見るときのための道。

```bash
circuit-fence check notes.md
```

見出しは読めたときだけ「読めました」、読めなかった行があれば「N 件読めませんでした」。
読めなかった行が 1 つでもあれば 0 以外で終わる。**ERC は終了コードを変えない**
— 図は書かれたとおりに描けているので、直すかどうかは書いた人が決める。

#### ERC — 組んでも動かない図の指摘

読めなかったわけでも描けなかったわけでもないが、**そのとおりに組むと
動かない**ところを言う。6 つを見る。

| 見るもの | 例 |
| --- | --- |
| どこにもつながっていない端 | 片方だけつないだ抵抗、宙に浮いたグラウンド |
| どの配線も指していないピン | トランジスタの C と E を書き忘れた |
| 両端が同じネットに来ている部品 | 抵抗を入れたつもりが線で跨いでいた |
| 部品のピンを 1 つもつないでいない配線 | 引きかけて忘れた線 |
| 図に出てこない電源のピン (ユニットに分かれた KiCad の記号) | `LM358` の `U1A` だけを描き、電源の `U1C` を忘れた |
| 出力どうしが同じネットに来ている (ピンの種類が書いてある KiCad の記号) | 2 つのオペアンプの出力を、線 1 本でつないだ |

KiCad の記号が「つながない」とするピン (`NC`) は、空いていても言わない。
電源をわざと省いた図は、[`expect:`](#想定どおりのお知らせ-expect) に理由を書けば承知した扱いになる。
`spice:` に電源の電圧 (`U1A: vp=5 vn=0`) を書いた図では言わない。使わない回路のユニット (`U1B`) を描いていないことも言わない。

**プレビューには出ない。確かめたいときだけ出る。** 記号を 1 つ見せる図や
書き方の例は端が開いているのが当たり前で、描くたびに叱ると帯を読まなくなる
(KiCad の ERC と同じ立て付け)。`style: check: off` を書いた図では走らない。

出るのは 2 か所。

| どこ | どう出るか |
| --- | --- |
| `circuit-fence check` | 読めなかった行と同じ標準エラーへ、`お知らせ:` の名札つきで |
| **editor の帯の「検査 N」の釦** | 件数はいつも出ていて、押すと帯に広がる。もう一度押すと畳む |

釦は**押した人の手元だけの状態**で、フェンスには書かない (開き直すと畳んだ
状態に戻る)。件数はいつも数えているので、**押す前に見るものがあるかが分かる**。

出ないものが 3 つある。どれも「正しい図が毎回叱られる」のを避けるため:

- **配線が 1 本も無い図**。記号を並べた表であって回路ではない
- **交点まで線を引いて終えた端**。線が引いてあるのは「ここまでは意図した」印
- **`points:` で名前を付けた節点**と `port` / `antenna` / `vcc` / `vee`。
  どれも「ここから外へ出入りする」という意思表示

### 使わなくなった指定 — `--emit-tex` `--embed-fonts` `--cache`

`.tex` の書き出し (`--emit-tex`) はなくなった。指定すると断って止まる。
`--embed-fonts` と `--cache` は、古いスクリプトが動くよう受け付けるが何もしない
(字は読み手の環境のゴシック体で出るので、フォントの埋め込みは要らない)。
