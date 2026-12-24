# 計算のための値 (`spice:`)

回路図を SPICE のネットリストに書き出す例。`spice:` の欄は図に出ない。

```bash
circuit-fence spice examples/26-spice.md --out /tmp/spice   # 図ごとに .cir が出る
ngspice -b /tmp/spice/26-spice-1.cir
```

## 分圧 (動作点)

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図01 分圧
parts:
  V1:  vsource 1,1 1,3 5
  R1:  resistor 1,1 3,1 10k
  R2:  resistor 3,1 3,3 15k
  G1:  ground 1,3
  out: port 4,1
wires:
  - 3,1 -- 4,1
  - 1,3 -- 3,3
spice:
  analysis: op
```

![図01 分圧](out/26-spice-1.png)

`out` は 5 V × 15k / 25k = 3 V。

## RC ローパス (周波数特性)

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図02 RC ローパスの周波数特性
parts:
  V1:  sine 1,1 1,3 1
  R1:  resistor 1,1 3,1 1k
  C1:  capacitor 3,1 3,3 100n
  G1:  ground 1,3
  out: port 4,1
wires:
  - 3,1 -- 4,1
  - 1,3 -- 3,3
spice:
  analysis: ac dec 50 10 1M
```

![図02 RC ローパスの周波数特性](out/26-spice-2.png)

−3 dB の周波数は 1/(2πRC) = 1.59 kHz。

## RL の立ち上がり (時間波形)

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図03 RL の立ち上がり
parts:
  V1:  square 1,1 1,3 1
  L1:  inductor 1,1 3,1 10m
  R1:  resistor 3,1 3,3 100
  G1:  ground 1,3
  out: port 4,1
wires:
  - 3,1 -- 4,1
  - 1,3 -- 3,3
spice:
  analysis: tran 1u 2m
  V1: freq=1k offset=1
```

![図03 RL の立ち上がり](out/26-spice-3.png)

0 V と 2 V を行き来する方形波を加える。時定数は L/R = 100 µs で、立ち上がりから 100 µs 後の `out` は 1.26 V。

## エミッタ接地の増幅回路

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図04 エミッタ接地
parts:
  VCC: vcc 5,1 9V
  R1:  resistor 3,1 3,3 47k
  R2:  resistor 3,3.5 3,5 10k
  R3:  resistor 5,1 5,2 4.7k
  R4:  resistor 5,4 5,5 1k
  Q1:  npn 5,3 2SC1815
  C1:  ecap 3,3.5 1,3.5 10u
  C2:  ecap 6,4 6,5 100u
  V1:  sine 1,3.5 1,5 10m
  G1:  ground 4,5
  out: port 7,2
wires:
  - 3,1 -- 5,1
  - 3,3 -- 3,3.5
  - 3,3 -- Q1.B
  - 5,2 -- Q1.C
  - Q1.E -- 5,4
  - 5,4 -- 6,4
  - 5,2 -- 7,2
  - 1,5 -- 3,5 -- 4,5 -- 5,5 -- 6,5
spice:
  analysis: ac dec 20 10 10M
  V1: freq=1k
```

![図04 エミッタ接地](out/26-spice-4.png)

`R4` を `C2` で交流的に短絡しているので、利得は `R3` と gm (コレクタ電流 ÷ 26 mV) の積になる。
`analysis:` を替えると、同じ図でひずみ (`fft 1u 20m`)・雑音 (`noise dec 10 10 1M`)・部品の感度 (`sens`)・極 (`pz`) も出せる。
`R3` を大きくするほど利得は上がるが、コレクタの電圧が下がって波形が潰れる所がある。**利得と動作点は一緒に見る。**
