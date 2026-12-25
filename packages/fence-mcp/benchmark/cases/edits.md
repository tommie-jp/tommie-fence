# 続けて直す題の、もとの図

## lamp

```circuit
title: トランジスターで LED をつける
parts:
  VCC: vcc 5,1 5V
  R1: resistor 5,1 5,3 300
  D1: led 5,3 5,5 red
  Q1: npn 5,7 2SC1815
  G1: ground 5,9
  IN: port 1,7 in
  R2: resistor 2,7 4,7 4.7k
wires:
  - 5,5 -- Q1.C
  - 1,7 -- 2,7
  - 4,7 -- Q1.B
  - Q1.E -- 5,9
style:
  pitch: 1.2
```

## amp

```circuit
title: 非反転アンプ
parts:
  IN: port 1,2
  C1: capacitor 1,2 2,2 1u
  R1: resistor 2,2 2,4 100k
  G1: ground 2,4
  U1: opamp 4,2 +up LM358
  R2: resistor 3,3 3,4 1k
  G2: ground 3,4
  R3: resistor 3,3 5,3 10k
  OUT: port 6,2
wires:
  - 2,2 |- U1.+
  - 3,3 |- U1.-
  - U1.out -- 5,2 -- 6,2
  - 5,3 -- 5,2
style:
  pitch: 1.8
```
