# 注釈と見た目

注釈の番地は**周波数と値**。値の単位で置く枠が決まる (`-20dB` は dB の枠、
`45deg` は位相、`1.2ns` は群遅延、`50Ω` は R・X・|Z|、単位の無い数は SWR か linear)。

DUT の等価回路 — ホイップを直列の R・L・C で表し、先を GND へ落とす。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 回路図01 図01 の等価回路 (直列 RLC、先を短絡)
parts:
  J1: sma 2,2 mirror
  R1: resistor 4,2 6,2 38
  L1: inductor 6,2 8,2 180n
  C1: capacitor 8,2 10,2 0.77p
  G1: ground 2,3
  G2: ground 11,3
wires:
  - J1.1 -- 4,2
  - 10,2 -- 11,2 -- 11,3
  - J1.2 -- 2,3
notes:
  - text 2,1 center: CH0
```

<img src="out/schematic/04-notes-1.png" alt="回路図01 図01 の等価回路 (直列 RLC、先を短絡)" width="708">

```vna
# NanoVNA の画面 (tommie-fence の vna フェンス)
sweep: 400M..470M 141
title: 図01 430 MHz のホイップの SWR
dut:
  - series R 38
  - series L 180n
  - series C 0.77p
  - short
traces:
  - S11 swr
  - S11 logmag
markers:
  - 427M
notes:
  - band 430M 440M: 430 MHz 帯
  - mark 427M 1.3
  - text 455M 2: SWR 2 の幅が帯域
  - source
style:
  theme: dark
```

![図01 430 MHz のホイップの SWR](out/04-notes-1.svg)

| 注釈 | 書き方 |
| --- | --- |
| 丸 | `- mark 100M -6dB` |
| 字 | `- text 100M -20dB: 字` |
| 帯 | `- band 88M 108M` / `- band 88M 108M: 字` |
| 書き出し | `- source` (フェンスの中身を図の下に) |

見た目は `style:` — テーマ (`light` `dark` `mono`)、幅 (`width`)、版の刻印
(`stamp`)、お知らせを帯に出すか (`debug`)。白黒で刷るなら `mono`。

DUT の等価回路 — CH0 (J1) と CH1 (J2) の間に 100 Ω が 1 本入るだけ。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 回路図02 図02 の等価回路 (100 Ω を直列に)
parts:
  J1: sma 2,2 mirror
  R1: resistor 4,2 6,2 100
  J2: sma 8,2
  G1: ground 2,3
  G2: ground 8,3
wires:
  - J1.1 -- 4,2
  - 6,2 -- J2.1
  - J1.2 -- 2,3
  - J2.2 -- 8,3
notes:
  - text 2,1 center: CH0
  - text 8,1 center: CH1
```

<img src="out/schematic/04-notes-2.png" alt="回路図02 図02 の等価回路 (100 Ω を直列に)" width="648">

```vna
# NanoVNA の画面 (tommie-fence の vna フェンス)
sweep: 1M..300M
title: 図02 白黒で刷る
dut: series R 100
traces:
  - S21 logmag
  - S11 smith
style:
  theme: mono
  width: 520
  stamp: on
```

![図02 白黒で刷る](out/04-notes-2.svg)
