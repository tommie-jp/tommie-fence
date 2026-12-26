# 部品ギャラリー: 型番のある IC とモジュール

[早見表](../docs/02-cheatsheet.md) の「DIP のピンの名前」の表にある**型番を全部**置いた。
型番を書くと、胴にピンの番号、胴の外にピンの名前が出る。配線はしていない。
62256 と 6116 は 600 mil の幅広 (`dipN/wide`) で置いた。

**このファイルは書き出した物** — 直すときは `src/gallery/gallery.ts` を直して `npm run gallery`。

## DIP4

型番の表にある 4 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図01 DIP4 の型番
board: full
parts:
  U1: dip4 @ e2 3SK291
```

![図01 DIP4 の型番](out/19-gallery-chips-1.svg)

## DIP8

型番の表にある 8 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図02 DIP8 の型番 (1/2)
board: full
parts:
  U1: dip8 @ e2 AE-SI5351A-B
  U2: dip8 @ e8 ATtiny85
  U3: dip8 @ e14 ISO7721
  U4: dip8 @ e20 LM358
  U5: dip8 @ e26 LM386
  U6: dip8 @ e32 LM393
  U7: dip8 @ e38 LM741
  U8: dip8 @ e44 LM75
  U9: dip8 @ e50 MCP6002
  U10: dip8 @ e56 MCP9808
```

![図02 DIP8 の型番 (1/2)](out/19-gallery-chips-2.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図03 DIP8 の型番 (2/2)
board: full
parts:
  U1: dip8 @ e2 NE5532
  U2: dip8 @ e8 NE555
  U3: dip8 @ e14 NJM4556A
  U4: dip8 @ e20 PIC12F1822
  U5: dip8 @ e26 PIC12F683
  U6: dip8 @ e32 SA612
  U7: dip8 @ e38 TL071
  U8: dip8 @ e44 TL072
  U9: dip8 @ e50 TLC555
```

![図03 DIP8 の型番 (2/2)](out/19-gallery-chips-3.svg)

## DIP14

型番の表にある 14 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図04 DIP14 の型番 (1/5)
board: full
parts:
  U1: dip14 @ e2 74HC00
  U2: dip14 @ e11 74HC02
  U3: dip14 @ e20 74HC04
  U4: dip14 @ e29 74HC08
  U5: dip14 @ e38 74HC10
  U6: dip14 @ e47 74HC11
  U7: dip14 @ e56 74HC125
```

![図04 DIP14 の型番 (1/5)](out/19-gallery-chips-4.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図05 DIP14 の型番 (2/5)
board: full
parts:
  U1: dip14 @ e2 74HC126
  U2: dip14 @ e11 74HC132
  U3: dip14 @ e20 74HC14
  U4: dip14 @ e29 74HC164
  U5: dip14 @ e38 74HC20
  U6: dip14 @ e47 74HC27
  U7: dip14 @ e56 74HC30
```

![図05 DIP14 の型番 (2/5)](out/19-gallery-chips-5.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図06 DIP14 の型番 (3/5)
board: full
parts:
  U1: dip14 @ e2 74HC32
  U2: dip14 @ e11 74HC393
  U3: dip14 @ e20 74HC4066
  U4: dip14 @ e29 74HC74
  U5: dip14 @ e38 74HC86
  U6: dip14 @ e47 74LS00
  U7: dip14 @ e56 74LS02
```

![図06 DIP14 の型番 (3/5)](out/19-gallery-chips-6.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図07 DIP14 の型番 (4/5)
board: full
parts:
  U1: dip14 @ e2 74LS04
  U2: dip14 @ e11 74LS08
  U3: dip14 @ e20 74LS32
  U4: dip14 @ e29 74LS74
  U5: dip14 @ e38 CD4001B
  U6: dip14 @ e47 CD40106B
  U7: dip14 @ e56 CD4011B
```

![図07 DIP14 の型番 (4/5)](out/19-gallery-chips-7.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図08 DIP14 の型番 (5/5)
board: full
parts:
  U1: dip14 @ e2 CD4013B
  U2: dip14 @ e11 CD4069UB
  U3: dip14 @ e20 CD4070B
  U4: dip14 @ e29 CD4071B
  U5: dip14 @ e38 CD4081B
  U6: dip14 @ e47 LM324
```

![図08 DIP14 の型番 (5/5)](out/19-gallery-chips-8.svg)

## DIP16

型番の表にある 16 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図09 DIP16 の型番 (1/5)
board: full
parts:
  U1: dip16 @ e2 74HC112
  U2: dip16 @ e12 74HC123
  U3: dip16 @ e22 74HC138
  U4: dip16 @ e32 74HC139
  U5: dip16 @ e42 74HC151
  U6: dip16 @ e52 74HC153
```

![図09 DIP16 の型番 (1/5)](out/19-gallery-chips-9.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図10 DIP16 の型番 (2/5)
board: full
parts:
  U1: dip16 @ e2 74HC157
  U2: dip16 @ e12 74HC161
  U3: dip16 @ e22 74HC163
  U4: dip16 @ e32 74HC165
  U5: dip16 @ e42 74HC174
  U6: dip16 @ e52 74HC175
```

![図10 DIP16 の型番 (2/5)](out/19-gallery-chips-10.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図11 DIP16 の型番 (3/5)
board: full
parts:
  U1: dip16 @ e2 74HC193
  U2: dip16 @ e12 74HC194
  U3: dip16 @ e22 74HC390
  U4: dip16 @ e32 74HC4040
  U5: dip16 @ e42 74HC4051
  U6: dip16 @ e52 74HC4052
```

![図11 DIP16 の型番 (3/5)](out/19-gallery-chips-11.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図12 DIP16 の型番 (4/5)
board: full
parts:
  U1: dip16 @ e2 74HC4053
  U2: dip16 @ e12 74HC4060
  U3: dip16 @ e22 74HC595
  U4: dip16 @ e32 74HC85
  U5: dip16 @ e42 CD4017B
  U6: dip16 @ e52 CD4040B
```

![図12 DIP16 の型番 (4/5)](out/19-gallery-chips-12.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図13 DIP16 の型番 (5/5)
board: full
parts:
  U1: dip16 @ e2 CD4511B
  U2: dip16 @ e12 CD74HC283
  U3: dip16 @ e22 L293D
  U4: dip16 @ e32 MCP3008
  U5: dip16 @ e42 ULN2003A
```

![図13 DIP16 の型番 (5/5)](out/19-gallery-chips-13.svg)

## DIP18

型番の表にある 18 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図14 DIP18 の型番
board: full
parts:
  U1: dip18 @ e2 PIC16F628A
  U2: dip18 @ e13 PIC16F84A
```

![図14 DIP18 の型番](out/19-gallery-chips-14.svg)

## DIP20

型番の表にある 20 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図15 DIP20 の型番 (1/2)
board: full
parts:
  U1: dip20 @ e2 74HC240
  U2: dip20 @ e14 74HC244
  U3: dip20 @ e26 74HC245
  U4: dip20 @ e38 74HC273
  U5: dip20 @ e50 74HC541
```

![図15 DIP20 の型番 (1/2)](out/19-gallery-chips-15.svg)

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図16 DIP20 の型番 (2/2)
board: full
parts:
  U1: dip20 @ e2 74HC573
  U2: dip20 @ e14 74HC574
```

![図16 DIP20 の型番 (2/2)](out/19-gallery-chips-16.svg)

## DIP24

型番の表にある 24 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図17 DIP24 の型番
board: full
parts:
  U1: dip24/wide @ e2 6116
  U2: dip24 @ e16 74HC154
```

![図17 DIP24 の型番](out/19-gallery-chips-17.svg)

## DIP28

型番の表にある 28 ピンの型番。胴にピンの番号、胴の外にピンの名前が出る。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図18 DIP28 の型番
board: full
parts:
  U1: dip28/wide @ e2 62256
  U2: dip28 @ e18 ATmega328P
  U3: dip28 @ e34 PIC16F57
  U4: dip28 @ e50 PIC16F886
```

![図18 DIP28 の型番](out/19-gallery-chips-18.svg)

## 1 列の型番

1 列 (`sipN`) で描く型番 (センサ・フィルタ・モジュールのヘッダ・フルカラー LED など)。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図19 1 列の型番
board: full
parts:
  U1: sip3 @ a2 A1324
  U2: sip3 @ a7 A3144
  U3: sip8 @ a12 ADAFRUIT-1782
  U4: sip7 @ a22 ADAFRUIT-2045
  U5: sip6 @ a31 AE-PULSE-DIP-CN2
  U6: sip3 @ a40 CFULA455
  U7: sip4 @ a46 DHT11
  U8: sip3 @ a52 DS18B20
  U9: sip7 @ e2 GY-9833
  U10: sip4 @ e11 HC-SR04
  U11: sip3 @ e17 HC-SR501
  U12: sip5 @ e23 KY-040
  U13: sip3 @ e30 LM35
  U14: sip4 @ e35 OSTA5131A
  U15: sip4 @ e41 OSTAMA5B31A
  U16: sip3 @ e48 SFELF10M7
  U17: sip3 @ e54 SFU455B
  U18: sip3 @ e60 SG90
  U19: sip3 @ i2 TA7642
```

![図19 1 列の型番](out/19-gallery-chips-19.svg)

## DIP 化キット

基板とジャックの外形を帯の脇に描く型番。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図20 DIP 化キット
board: full
parts:
  U1: sip4 @ j2 AE-DC-POWER-JACK-DIP
  U2: sip4 @ j18 AE-PHONE-JACK-DIP
  U3: sip8 @ j33 AE-RJ-45-LAN-DIP-A
```

![図20 DIP 化キット](out/19-gallery-chips-20.svg)

## 両側にヘッダの出るキット

基板の両側に 1 列ずつヘッダが出るキット。型番は列ごとに分かれ、基板とジャックは 1 つめの列の型番に描く。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図21 両側にヘッダの出るキット
board: full
parts:
  U1: sip6 @ a2 AE-PULSE-DIP-CN1
```

![図21 両側にヘッダの出るキット](out/19-gallery-chips-21.svg)

## DIP 化した変換基板の姿

`dipN/sop` `dipN/tssop` (面実装の IC を DIP 化した変換基板に載せた姿)。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図22 変換基板の姿
board: full
parts:
  U1: dip8/sop @ e2
  U2: dip8/tssop @ e10
```

![図22 変換基板の姿](out/19-gallery-chips-22.svg)
