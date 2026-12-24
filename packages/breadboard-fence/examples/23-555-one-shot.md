# 555 のワンショットタイマー

ボタンを押すと、LED が約 2.4 秒だけつく。タイマー IC の 555 (NE555) を**単安定** (ワンショット) で使う。
溝をまたぐ 8 ピンの IC のまわりを、線を交差させずに組む置き方の手本。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 回路図01 555 のワンショットタイマー
parts:
  U1: ic 7,5 NE555
  VCC1: vcc 7,3 5V
  VCC2: vcc 4,1.5 5V
  VCC3: vcc 2,5 5V
  R1: resistor 4,1.5 4,3.5 220k
  C1: ecap 4,5.5 4,7 10u
  R2: resistor 2,5 2,7 10k
  SW1: button 2,8 2,10
  C2: capacitor 9,6.5 9,8 10n
  R3: resistor 9,5 11,5 330
  D1: led 11,5 11,7 red
  G1: ground 7,7
  G2: ground 4,7
  G3: ground 2,10
  G4: ground 9,8
  G5: ground 11,7
wires:
  - 7,3 -- U1.VCC
  - 7,3 -| U1.RESET
  - 4,3.5 -- 4,4.5
  - 4,4.5 -- U1.DISCH
  - 4,4.5 -- 4,5
  - 4,5 -- U1.THRES
  - 4,5 -- 4,5.5
  - U1.TRIG -- 5.25,5.5
  - 5.25,5.5 -- 5.25,8
  - 2,8 -- 5.25,8
  - 2,7 -- 2,8
  - U1.GND -- 7,7
  - U1.CONT |- 9,6.5
  - U1.OUT -- 9,5
style:
  pitch: 1.2
```

<img src="out/schematic/23-555-one-shot.png" alt="回路図01 555 のワンショットタイマー" width="480">

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
# SW1 を押すと TRIG が 0 V になり、OUT が 1.1 × R1 × C1 = 約 2.4 秒だけ High になる。
# R2 は、押していない間の TRIG を 5 V に保つ。C2 は CONT のノイズ止め。
title: 図01 555 のワンショットタイマー
board: half
parts:
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
  U1: dip8 @ e12 NE555
  SW1: button @ e4
  R1: resistor c8 c13 220k
  C1: capacitor/electrolytic b14(+) b17(-) 10u
  C2: capacitor/ceramic d15 d20 10n
  R2: resistor i8 i13 10k
  R3: resistor h14 h19 330
  D1: led g19(A) g21(K) red
wires:
  - V1.+ -- +t1 red
  - V1.- -- -t2 black
  - +t29 -- +b29 red
  - -t30 -- -b30 black
  - +t8 -- a8 red
  - +t12 -- a12 red
  - +b8 -- j8 red
  - +b15 -- j15 red
  - -t4 -- a4 black
  - -t17 -- a17 black
  - -t20 -- a20 black
  - -b12 -- j12 black
  - -b21 -- j21 black
  - d13 -- d14 yellow
  - g6 -- g13 green
```

![図01 555 のワンショットタイマー](out/23-555-one-shot.svg)

置き方の要点:

- **つなぐ部品を、ピンと同じ列に挿す。** R1 は DISCH の 13 列、C1 は THRES の 14 列で終わらせ、間の線は `d13 -- d14` の 1 本だけ
- **上のピンの部品は上の半分、下のピンの部品は下の半分に置く。** 電源は、上下のレールをつないでから、それぞれの側のレールで縦に下ろす
- VCC (8 番) と GND (1 番) は同じ 12 列だが、溝の反対側。+ は `a12`、− は `j12` に入れる

点滅させる (非安定) ときは、TRIG も THRES とつなぎ、DISCH と THRES の間に抵抗をもう 1 本入れる。
同じ IC をユニバーサル基板に組んだ例は [perfboard-fence の 06-ic.md](../../perfboard-fence/examples/06-ic.md)。
