# クリスマスツリー (折れ線の式を XY で)

オシロの XY 表示は、横と縦に決めた波を入れると絵になる。ここでは星の付いたツリーの輪郭を、
20 ms でちょうど 1 周する一筆書きにする。

## 折れ線を式にする

輪郭の右半分を、星のてっぺんから幹の底まで折れ線でたどる。たどった道のりを `s` とすると、
`s1` で傾きが変わる折れ線は `abs(s - s1)` の足し算で書ける。係数は**傾きの変化の半分**。
これに、最初と最後の傾きの平均を掛けた `s` と、高さを合わせる定数を足す。

| ch | 役割 |
| --- | --- |
| CH1 | 道のり `s`。50 Hz の三角波で、0 V が星のてっぺん、12.9 V が幹の底の中央 |
| CH2 | 右半分の幅の式のうち、星と 1 段目の枝で曲がる分。式は 200 字までなので CH4 と分ける |
| CH3 | 縦 — 高さ。三角波の上りと下りで同じ高さを通る |
| CH4 | 横 — CH2 に残りの曲がりを足し、周期の後半は符号を反転して左半分にする |

符号は `2 * step(sin(2 * pi * 50Hz * t)) - 1` で作る。周期の前半が +1、後半が −1 になる。

```scope
# オシロスコープの画面 (tommie-fence の scope フェンス)
title: 図01 クリスマスツリー (XY)
view: xy
ch1: triangle 50Hz 6.45V offset 6.45V
ch2: = 0.32*abs(ch1-0.7V)-1.19*abs(ch1-1.4V)+0.83*abs(ch1-1.8V)-0.89*abs(ch1-2.5V)+1.06*abs(ch1-2.9V)-0.81*abs(ch1-4.2V)+0.85*abs(ch1-4.6V)
ch3: {wave: "= -0.1V-ch1+abs(ch1-0.7V)-abs(ch1-1.4V)+2*abs(ch1-2.5V)-2*abs(ch1-2.9V)+abs(ch1-4.2V)-abs(ch1-4.6V)+abs(ch1-5.9V)-abs(ch1-6.5V)+abs(ch1-7.8V)-abs(ch1-8.5V)+abs(ch1-9.8V)-abs(ch1-11.8V)+abs(ch1-12.5V) | gain 0.5", range: 1V/div, position: 0div}
ch4: {wave: "= (ch2-0.85*abs(ch1-5.9V)+0.92*abs(ch1-6.5V)-0.92*abs(ch1-7.8V)+abs(ch1-8.5V)-abs(ch1-9.8V)+0.5*abs(ch1-11.8V)-0.5*abs(ch1-12.5V)-0.32*ch1+6.45V)*(2*step(sin(2*pi*50Hz*t))-1)", range: 1V/div, position: 0div}
xy: ch4 ch3
style: dark
```

![図01 クリスマスツリー (XY)](out/09-xmas-tree-1.svg)

- 読み値の CH4 の Vpp (4.80 V) がツリーの幅、CH3 の Vpp (7.30 V) が星から幹の底までの高さ
- **横と縦を同じ `1V/div` にそろえる** — 尺度が違うと、絵が縦か横に伸びる
- 線の色は縦軸の ch の色。縦を CH3 にしたので緑になる
- CH3 は係数を 2 倍で書き、最後に `gain 0.5` で戻す。係数がほとんど 1 になって式が短い

## 4 本の ch を時間で見る

図01 と同じ 4 本を、横軸を時間にして描く。重ならないように `position:` で縦にずらした。
CH4 が 0 V を上向きに横切る点が星のてっぺんなので、そこをトリガにして左端に置く。

```scope
# オシロスコープの画面 (tommie-fence の scope フェンス)
title: 図02 4 本の ch の時間波形
time: 2ms/div
trigger: ch4 rising 0V at -5div
ch1: {wave: triangle 50Hz 6.45V offset 6.45V, range: 5V/div, position: 1.4div}
ch2: {wave: "= 0.32*abs(ch1-0.7V)-1.19*abs(ch1-1.4V)+0.83*abs(ch1-1.8V)-0.89*abs(ch1-2.5V)+1.06*abs(ch1-2.9V)-0.81*abs(ch1-4.2V)+0.85*abs(ch1-4.6V)", range: 1V/div, position: 0.6div}
ch3: {wave: "= -0.1V-ch1+abs(ch1-0.7V)-abs(ch1-1.4V)+2*abs(ch1-2.5V)-2*abs(ch1-2.9V)+abs(ch1-4.2V)-abs(ch1-4.6V)+abs(ch1-5.9V)-abs(ch1-6.5V)+abs(ch1-7.8V)-abs(ch1-8.5V)+abs(ch1-9.8V)-abs(ch1-11.8V)+abs(ch1-12.5V) | gain 0.5", range: 2V/div, position: -1div}
ch4: {wave: "= (ch2-0.85*abs(ch1-5.9V)+0.92*abs(ch1-6.5V)-0.92*abs(ch1-7.8V)+abs(ch1-8.5V)-abs(ch1-9.8V)+0.5*abs(ch1-11.8V)-0.5*abs(ch1-12.5V)-0.32*ch1+6.45V)*(2*step(sin(2*pi*50Hz*t))-1)", range: 2V/div, position: -2.8div}
measure: [vpp]
notes:
  - band 0 10ms: 右半分
style: dark
```

![図02 4 本の ch の時間波形](out/09-xmas-tree-2.svg)

- 左端 (0 ms) が星のてっぺん、中央 (10 ms) が幹の底。色を付けた前半で輪郭の右半分を下り、後半で左半分を上る
- CH1・CH2・CH3 は中央で折り返して**左右対称**になる。CH4 だけは後半で**符号が反転**し、ツリーの左半分になる
- CH3 が平らな所は、星の腕・枝の下側・幹の底のように、高さを変えずに横へ動く区間

## 実機で映すなら

式の `abs` をそのままアナログ回路にすると、折れ点ごとに全波整流回路が要り、横と縦で 28 個ほどになる。
輪郭の座標をマイコンに覚えさせ、PWM 2 本を RC で平らにして X と Y に入れるほうが、ずっと少ない部品で済む。
Pico 2 には AD コンバータはあるが **DA コンバータは無い**ので、電圧は PWM で作る。
外付けの 2 ch の DA コンバータ (MCP4922 など) を SPI でつなぐ方法もある。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
# Pico 2 の PWM 2 本を 2 段の RC で平らにし、オシロの X と Y に入れる。
title: 回路図01 Pico 2 でオシロにツリーを描く
parts:
  U1: {type: device, at: "2,2", pins: [GP16, GP17, GND], label: Pico 2, turn: mirror}
  R1: resistor 5,1 7,1 1k
  C1: capacitor 7,1 7,3 10n
  G1: ground 7,3
  R2: resistor 8,1 10,1 10k
  C2: capacitor 10,1 10,3 1n
  G2: ground 10,3
  X: port 12,1 out
  R3: resistor 5,5 7,5 1k
  C3: capacitor 7,5 7,7 10n
  G3: ground 7,7
  R4: resistor 8,5 10,5 10k
  C4: capacitor 10,5 10,7 1n
  G4: ground 10,7
  Y: port 12,5 out
  G5: ground 3.5,3.4
wires:
  - U1.GP16 -| 4,1 -- 5,1
  - 7,1 -- 8,1
  - 10,1 -- 12,1
  - U1.GP17 -| 4,5 -- 5,5
  - 7,5 -- 8,5
  - 10,5 -- 12,5
  - U1.GND -| 3.5,3.4
notes:
  - text 11.6,1.6 small blue: オシロの X (横)
  - text 11.6,5.6 small blue: オシロの Y (縦)
style:
  pitch: 1.2
```

<img src="out/schematic/09-xmas-tree.png" alt="回路図01 Pico 2 でオシロにツリーを描く" width="590">

下は、8 bit の PWM (150 MHz ÷ 256 = 586 kHz) で 1024 点を 20 ms かけて 1 周させたときの**計算の値**。
図01 の 1 V を 0.4 V に縮め、1.65 V を中心にして 0〜3.3 V に収めた。

| 見る物 | 値 |
| --- | --- |
| X の範囲 | 0.69〜2.57 V |
| Y の範囲 | 0.17〜3.05 V |
| フィルタの −3 dB | 約 9.6 kHz (オシロの 1 MΩ を含む) |
| 残る PWM のリップル | 約 3 mVpp |
| 輪郭からのずれ | 最大 35 mV (Y の振れの約 1.2 %) |

- オシロは X・Y とも 500 mV/div の DC 結合にし、中央を 1.65 V に合わせる。ツリーは縦に約 5.8 目盛になる
- 座標を PWM に送るプログラムは別に要る。1 点は 20 ms ÷ 1024 = 19.5 µs
