# LED と抵抗

いちばん小さな例。電源レールから抵抗を通して LED を光らせる。
電源は 5 V (USB 充電器など) で、ブレッドボードの外の機器として描く。330 Ω なら LED に約 9 mA 流れる。
**同じ回路を circuit / perfboard でも描いてある** (どれも「図01 LED と抵抗」)。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 回路図01 LED と抵抗
parts:
  V1: vsource 1,1 1,3 5
  R1: resistor 1,1 3,1 330
  D1: led 3,1 3,3 red
  G1: ground 1,3
wires:
  - 1,3 -- 3,3
```

<img src="out/schematic/01-led.png" alt="回路図01 LED と抵抗" width="299">

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図01 LED と抵抗
board: half
parts:
  R1: resistor a5 a10 330
  D1: led c10(A) c12(K) red
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
wires:
  - V1.+ -- +t2 red
  - V1.- -- -t3 black
  - +t5 -- a5 red
  - a12 -- -t12 black
```

![図01 LED と抵抗](out/01-led.svg)

読み方:

- `a5` `c10` は穴番地 (行 a〜j + 列番号)。`+t5` `-t12` は上側の電源レール。
- `c10(A)` の `(A)` はピン名。LED はアノードとカソードを区別する。
- **同じ列の a〜e (と f〜j) は内部でつながっている。** 抵抗の右リード (`a10`) と LED のアノード (`c10`) は
  同じ 10 列に挿してあるので、間をつなぐ線は要らない。
- 電源は一度レールへ入れ、部品へはレールから同じ列へ縦に下ろす。
