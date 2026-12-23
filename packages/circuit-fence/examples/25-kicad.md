# KiCad の記号で描く

KiCad の公式ライブラリの記号を、そのままの形で描ける (`kicad`)。値に記号の参照 (`ライブラリ/記号`) を書く。
抵抗やコンデンサは今までの記号のまま、同じ図に混ぜてよい。

## 555 の無安定回路

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図01 KiCad の記号の 555 (無安定)
parts:
  U1: kicad 5,4 Timer/NE555P
  VCC: vcc 2,2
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

## 記号の出どころ

記号のデータは [KiCad の公式の記号ライブラリ](https://gitlab.com/kicad/libraries/kicad-symbols) の写しで、
ライセンスは CC-BY-SA 4.0 (KiCad の例外つき)。写しと出どころは `packages/kicad-symbols/` にある。
描いた図には、このライセンスは及ばない (KiCad の例外)。内蔵の記号の一覧は [文法](../docs/01-syntax.md) の「KiCad の記号」。
