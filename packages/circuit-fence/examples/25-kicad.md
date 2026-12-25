# KiCad の記号で描く

KiCad の公式ライブラリの記号を、そのままの形で描ける (`kicad`)。記号の参照 (`ライブラリ/記号`) を書く。
抵抗やコンデンサは今までの記号のまま、同じ図に混ぜてよい。

## 555 の無安定回路

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図01 KiCad の記号の 555 (無安定)
parts:
  U1: kicad 5,4 Timer/NE555P
  VCC: vcc 2,2 5V
  R1: resistor 2,2 2,3.75 10k
  R2: resistor 2,3.75 2,5 47k
  C1: capacitor 2,5 2,6.5 10u
  R3: resistor 6.5,4 8.5,4 330
  D1: led 8.5,4 8.5,6.5 red
  G1: ground 5,6.5
wires:
  - 2,2 -- 5.25,2 -- U1.VCC
  - U1.RESET -- 3.5,3.5 -- 3.5,2
  - U1.DISCH -- 2,3.75
  - U1.THRES -- 3,4.25 -- 3,5 -- 2,5
  - U1.TRIG -- 3,4.5
  - U1.OUT -- 6.5,4
  - U1.GND -- 5,6.5
  - 2,6.5 -- 5,6.5 -- 8.5,6.5
expect:
  - match: U1 のピン CONT
    why: CONT (5 番) は開けたままにしている。雑音が気になるときは 10 nF で GND へ落とす
```

![図01 KiCad の記号の 555 (無安定)](out/25-kicad-1.png)

- **KiCad の 2.54 mm が番地の 0.25** (既定の `pitch`)。`U1` を `5,4` に置くと、`OUT` は `6,4`、`DISCH` は `4,3.75`、
  `THRES` は `4,4.25`、`TRIG` は `4,4.5` に来る。相手の番地を同じ行 (縦のピンは同じ列) に置けば、`--` がまっすぐ届く
- ピンは名前 (`U1.OUT`) でも番号 (`U1.3`) でも指せる。名前は同梱の部品カード `NE555` の物 (KiCad は `DIS` `THR` `TR` `CV` `R` `Q`)

## トランジスタ・オペアンプ・ゲート

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図02 KiCad の記号いろいろ
parts:
  Q1: kicad 2,2 Transistor_BJT/2SC1815
  Q2: kicad 4,2 Transistor_FET/2N7000
  D1: kicad 6,2 Diode/1N4148
  U1: kicad 8.5,2 Regulator_Linear/L7805
  U2A: kicad 2,4.5 Amplifier_Operational/LM358
  U2B: kicad 4.5,4.5 Amplifier_Operational/LM358
  U2C: kicad 6.5,4.5 Amplifier_Operational/LM358
  U3A: kicad 8.5,4.5 74xx/74HC00
  U4A: kicad 10.5,4.5 74xx/74HC74
```

![図02 KiCad の記号いろいろ](out/25-kicad-2.png)

- **ユニットに分かれた記号は、ID の末尾の大文字でユニットを選ぶ。** `U2A` `U2B` が LM358 の 2 つのオペアンプ、`U2C` が電源 (`V+` `V-`)
- 汎用の記号 (`Device/R` `Device/C` `Device/LED` など) も内蔵にあるが、ふだんは今までの記号 (`resistor` `capacitor` `led`) で足りる

## 向きを変える

番地と参照の間に、回転 (`r90` / `r180` / `r270`、時計回り) と左右反転 (`mirror`) を書ける。
LM358 の記号は `+` 入力が上にある。反転増幅では `-` 入力が上のほうが帰還を上に渡しやすいので、`r180 mirror` で上下だけを返す
(出力は右のまま)。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図03 向きを変えた LM358 の反転増幅 (−10 倍)
parts:
  IN: port 1,2.75
  R1: resistor 1,2.75 3,2.75 10k
  R2: resistor 3.75,1.5 6.25,1.5 100k
  U1A: kicad 5,3 r180 mirror Amplifier_Operational/LM358
  G1: ground 3.75,4
  OUT: port 7.5,3
  U1C: kicad 9.25,3 Amplifier_Operational/LM358
  VCC: vcc 9,1.75 12V
  VEE: vee 9,4.25 12V
wires:
  - 3,2.75 -- 3.75,2.75 -- U1A.IN1-
  - 3.75,2.75 -- 3.75,1.5
  - U1A.IN1+ -| 3.75,4
  - U1A.OUT1 -- 6.25,3 -- 7.5,3
  - 6.25,3 -- 6.25,1.5
  - 9,1.75 -- U1C.V+
  - 9,4.25 -- U1C.V-
```

![図03 向きを変えた LM358 の反転増幅 (−10 倍)](out/25-kicad-3.png)

- **電源は別のユニット (`U1C`) に描く。** 描き忘れると `check` が言う。入力が GND をはさんで振れるので、正負の電源にする
- 番地は記号の原点を軸に回る。`r90` にした記号のピンも 0.25 刻みの番地に乗るので、`--` でまっすぐつなげる
- 字は回しても逆さにならない (横か、下から上へ読む縦)

## 値を書いて計算する

値は記号の後ろに書く。図には、記号の名前の代わりに値が出る。抵抗・容量・ダイオードなどは、
[計算のための欄 `spice:`](../docs/01-syntax.md#計算のための値-spice) を足せばそのまま回せる
(電源は `sine` のように今までの記号でよい)。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図04 KiCad の記号の RC ローパスフィルタ (約 1.6 kHz)
parts:
  V1: sine 1,2 1,5 1V
  R1: kicad 3,2 r270 Device/R 1k
  C1: kicad 5,3.5 Device/C 100n
  OUT: port 7,2
  G1: ground 1,5
wires:
  - 1,2 -- R1.1
  - R1.2 -- 5,2 -- 7,2
  - 5,2 -- C1.1
  - C1.2 -- 5,5 -- 1,5
spice:
  analysis: ac dec 50 10 1M
  V1: freq=1k
```

![図04 KiCad の記号の RC ローパスフィルタ (約 1.6 kHz)](out/25-kicad-4.png)

- `r270` にした抵抗は、1 番のピンが左に来る (`r90` では右)
- 計算できる記号の一覧は、文法の[KiCad の記号を計算する](../docs/01-syntax.md#kicad-の記号を計算する)

## 記号の出どころ

記号のデータは [KiCad の公式の記号ライブラリ](https://gitlab.com/kicad/libraries/kicad-symbols) の写しで、
ライセンスは CC-BY-SA 4.0 (KiCad の例外つき)。写しと出どころは `packages/kicad-symbols/` にある。
描いた図には、このライセンスは及ばない (KiCad の例外)。内蔵の記号の一覧は [文法](../docs/01-syntax.md) の「KiCad の記号」。
