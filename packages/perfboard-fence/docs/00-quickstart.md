# perf フェンス はじめの 1 枚

**ふつうのユニバーサル基板の図は、この 1 枚で書ける。** 早見表の節を順に開く必要は無い。下に無い部品や書き方が要るときだけ、その節を引く。

## 進め方

1. 下の見本を写して、部品と番地を替える。IC のピンの穴は `fence_parts` で引く
2. **IC のある図は、穴を数えて線を引かない。** `wires:` を全部「部品.ピン -- 部品.ピン」で書いて (`- U1.OUT -- R1.1`、`- V1.+ -- U1.VCC`。穴の番地は 1 つも書かない。
   部品の穴は、重ならない仮の場所でよい) `fence_check` に渡すと、**部品の穴と線を全部決めた図を `tidied.source` で返す**。それを使う
3. `fence_check` に `layout: true` を付けて渡す。読めなかった所・検査・崩れを**まとめて 1 回で**直し、もう一度確かめる
4. **ネットリストを、作りたい回路と 1 行ずつ見比べる** (図になっても、つなぎ方が正しいとは限らない)。
   間違えると困るネットは `nets:` に書いておくと、違う所を `fence_check` が言う (`nets:` の下に `GND: [D1.K, U1.GND]`。図には出ない)
5. 「直す所はありません」と出たら `fence_render` を 1 回呼んで**完成**。返事には、確かめたフェンスの全文を貼る

## 見本 1 — LED と抵抗

```perf
# ユニバーサル基板の実体配線図 (tommie-fence の perf フェンス)
# 回路の説明は # のコメントで書く (図には出ない)。隣の穴とはつながらないので、つなぐ線は全部書く。
title: 図01 LED をつける
board: {size: 5x7cm, slots: on}
points:
  GND: a1
  VCC: a2
parts:
  V1:
    type: device
    at: -c1
    label: 電源 5V
    pins: "- +"
  R1: resistor c4 c8 330
  D1: led c10 c12 red
wires:
  - V1.+ -- VCC red
  - V1.- -- GND black
  - a2 -- c2 red
  - c2 -- c4 red
  - c8 -- c10 yellow
  - c12 -- e12 black
  - a1 -- e1 black
  - e1 -- e12 black
```

## 見本 2 — IC

```perf
# ユニバーサル基板の実体配線図 (tommie-fence の perf フェンス)
# 暗くなると CDS の抵抗が増えて 1IN- が上がり、1OUT が 0 V に落ちて D1 がつく。
title: 図02 暗くなると LED がつく
board: {size: 5x7cm, slots: on}
points:
  GND: a1
  VCC: a2
parts:
  V1:
    type: device
    at: -c1
    label: 電源 5V
    pins: "- +"
  U1: dip8 h8 LM393
  R4: resistor c4 g4 300
  D1: led i4 k4 red
  R1: resistor m4 m8 10k
  CDS: photoresistor o9 q9
  R2: resistor s4 s8 10k
  R3: resistor s11 s15 10k
wires:
  - V1.+ -- VCC red
  - V1.- -- GND black
  - a2 -- b2 red
  - b2 -- b4 red
  - b4 -- c4 red
  - b4 -- b8 red
  - b8 -- h8 red
  - b2 -- m2 red
  - m2 -- m4 red
  - m2 -- s2 red
  - s2 -- s4 red
  - a1 -- v1 black
  - v1 -- v9 black
  - v9 -- q9 black
  - v9 -- v16 black
  - v16 -- s16 black
  - s16 -- s15 black
  - s16 -- k16 black
  - k16 -- k11 black
  - g4 -- i4 yellow
  - k4 -- k8 yellow
  - k9 -- m9 green
  - m8 -- m9 green
  - m9 -- o9 green
  - k10 -- s10 blue
  - s8 -- s10 blue
  - s10 -- s11 blue
unused:
  - U1.2IN+
  - U1.2IN-
  - U1.2OUT
```

線の十字は 1 か所だけ (GND と R2 の線)。使わないピンは `unused:` に書くと、つなぎ忘れと言われない。

## 基板と番地

- `board: {size: 5x7cm, slots: on}` は 18 列 × 24 行。大きい回路は `7x9cm` (26 列 × 31 行)。穴は **行の字 (上から a〜x) + 列の数字 (左から 1〜18)** (`c4`)
- **穴は 1 つずつ独立している。** 隣の穴とも、部品どうしとも、線を書くまでつながらない
- 1 つの穴に挿せる部品のピンは 1 本。線の端は、同じ穴に何本でも集めてよい (枝分かれはこれで作る)

## 配線

- `- 端 -- 端 [-- 端 …] 色`。端に書けるのは、穴・`points:` の名前・部品のピン (`U1.OUT` `R1.1`)・基板の外の機器のピン (`V1.+`)。
  **IC のピンは穴を数えずに、名前か番号で書く**
- **線は縦か横だけ。** 曲がるなら、曲がり角の空いた穴を端にして 2 本に分ける。ほかの部品のピンの穴の上は通さない
- **+ の線は赤、GND は黒**、信号はネットごとに別の色

## 電源

- 電源は基板の外に `type: device` で描き、`label` に電圧を書く。`at: -c1` と `pins: "- +"` で、− が 1 列、+ が 2 列の真上に来る
- **1 列を GND、2 列を + の幹線にして下へ伸ばし、使う行で右へ枝を出す。** 右側で GND が要るなら、一番下の行を右へ回して上げる

## 部品

- 2 ピン `ID: 種類 穴 穴 [値]` — `resistor` `capacitor` `capacitor/electrolytic` `led` `diode` `inductor` `switch` `photoresistor` `buzzer`。
  抵抗は 4 穴、LED とコンデンサーは 2 穴はなす。縦でも横でもよい
- 向きのある部品は、先に書いた穴が + (アノード)。`D1: led c10 c12 red` は c10 がアノード
- 3 ピン `Q1: transistor f5 f6 f7 2SC1815` (穴の順のピンの名前は型番で決まり、ネットリストに出る)。押しボタンは `SW1: button k3` (左上の穴だけ)
- **IC は `U1: dip8 h8 LM393`** (`@` は要らない)。`h8` は左上の穴で **8 番**。上の h 行が左から 8・7・6・5 番、3 行下の k 行が左から 1・2・3・4 番 (8〜11 列)

## 置き方

- **IC を中ほど (h〜j 行) に置き、まわりを 4 行ずつ空ける。** 上のピンにつなぐ部品は上に、下のピンにつなぐ部品は下に置く
- ピンからの線は、まずピンの列をまっすぐ上か下へ出し、部品の行で横へ曲げる。**IC の下は通さない。** 上のピンと下のピンをつなぐ線は、IC の左か右を回す
- 外側を回る線ほど、外の行と列に置く (幹線が一番外、信号はその内側)。こうすると十字が減る。どうしても残る十字は 3 か所くらいまで
- 部品の名札は、縦に置いた部品では右、横に置いた部品では上に出る。隣の線まで 2 穴空ける
