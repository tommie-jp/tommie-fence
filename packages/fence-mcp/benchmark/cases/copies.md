# 写す題の、もとの図 (答え)

例や手引きに無い値と組み合わせにする。AI には、焼いた PNG だけを見せる。

## divider

```circuit
parts:
  VCC: vcc 2,1 9V
  R1: resistor 2,1 2,3 8.2k
  R2: resistor 2,3 2,5 3.9k
  C1: capacitor 4,3 4,5 47n
  G1: ground 2,5
  G2: ground 4,5
  OUT: port 5,3
wires:
  - 2,3 -- 4,3 -- 5,3
```

## driver

```circuit
parts:
  VCC: vcc 6,1 12V
  R1: resistor 6,1 6,3 680
  D1: led 6,3 6,5 green
  Q1: npn 6,7 2N3904
  G1: ground 6,9
  IN: port 1,7
  R2: resistor 1,7 3,7 5.6k
  R3: resistor 4,7 4,9 47k
  G2: ground 4,9
wires:
  - 6,5 -- Q1.C
  - 3,7 -- 4,7 -- Q1.B
  - Q1.E -- 6,9
```

## amplifier

```circuit
parts:
  VCC1: vcc 5,1 9V
  VCC2: vcc 7,1 9V
  IN: port 1,5
  C1: ecap 3.5,5 2,5 4.7u
  R1: resistor 5,1 5,4 68k
  R2: resistor 4,6 4,9 12k
  R3: resistor 7,1 7,3 3.3k
  Q1: npn 7,5 2SC1815
  R4: resistor 7,7 7,9 820
  C2: ecap 9,7 9,9 100u
  C3: ecap 8,3 10,3 2.2u
  OUT: port 11,3
  G1: ground 4,9
  G2: ground 7,9
  G3: ground 9,9
wires:
  - 1,5 -- 2,5
  - 3.5,5 -- 4,5 -- 5,5 -- Q1.B
  - 5,4 -- 5,5
  - 4,5 -- 4,6
  - 7,3 -- Q1.C
  - 7,3 -- 8,3
  - 10,3 -- 11,3
  - Q1.E -- 7,7
  - 7,7 -- 9,7
```
