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

## 見かけを変える図の答え

下の 4 つは、KiCad の図・紙面の写真・手描きの 3 とおりの見かけ (pictures/) で見せる。つなぎ方と値は 3 枚とも同じ。

## blinker

```circuit
parts:
  VCC: vcc 2,1 6V
  VCC2: vcc 4,1 6V
  VCC3: vcc 6,1 6V
  VCC4: vcc 8,1 6V
  R1: resistor 2,1 2,2.5 390
  D1: led 2,2.5 2,4 red
  R2: resistor 4,1 4,4 33k
  R3: resistor 6,1 6,4 27k
  R4: resistor 8,1 8,2.5 390
  D2: led 8,2.5 8,4 green
  C1: ecap 2,5 4,5 22u
  C2: ecap 8,5 6,5 33u
  Q1: npn 2,7 2SC1815 mirror
  Q2: npn 8,7 2SC1815
  G1: ground 2,8
  G2: ground 8,8
wires:
  - 2,4 -- 2,5 -- Q1.C
  - 8,4 -- 8,5 -- Q2.C
  - 4,4 -- 4,5
  - 6,4 -- 6,5
  - 4,5 -- 7,7 -- Q2.B
  - 6,5 -- 3,7 -- Q1.B
  - Q1.E -- 2,8
  - Q2.E -- 8,8
```

## regulator

```circuit
parts:
  VIN: port 1,2
  C1: ecap 2,2 2,6 220u
  R1: resistor 4,2 4,4 560
  D1: zener 4,6 4,4 6.2V
  Q1: npn 5,2 r270 2SD882
  R2: resistor 7,2 7,4 1.5k
  D2: led 7,4 7,6 blue
  C2: ecap 8.5,2 8.5,6 47u
  C3: capacitor 10,2 10,6 100n
  OUT: port 11,2
  G1: ground 2,6
  G2: ground 4,6
  G3: ground 7,6
  G4: ground 8.5,6
  G5: ground 10,6
wires:
  - 1,2 -- 2,2 -- 4,2 -- Q1.C
  - 4,4 -- 5,4 -- Q1.B
  - Q1.E -- 7,2 -- 8.5,2 -- 10,2 -- 11,2
```

## relay

```circuit
parts:
  VCC: vcc 7,1 12V
  IN: port 1,6
  R1: resistor 2,6 4,6 220
  R2: resistor 4.5,6 4.5,9 68k
  Q1: nmos 7,6 2N7000
  L1: inductor 7,2 7,4 47m
  D1: diode 9,4 9,2 1N4007
  R3: resistor 11,2 11,3.5 1.2k
  D2: led 11,3.5 11,4.5 yellow
  C1: ecap 13,2 13,4.5 470u
  G1: ground 4.5,9
  G2: ground 7,9
  G3: ground 13,4.5
wires:
  - 1,6 -- 2,6
  - 4,6 -- 4.5,6 -- Q1.G
  - 7,1 -- 7,2 -- 9,2 -- 11,2 -- 13,2
  - 7,4 -- 7,5 -- Q1.D
  - 7,4 -- 9,4
  - 11,4.5 -- 11,5 -- 7,5
  - Q1.S -- 7,9
```

## output

```circuit
parts:
  VCC1: vcc 4,1 9V
  VCC2: vcc 6,1 9V
  VCC3: vcc 9,1 9V
  IN: port 1,5
  C1: ecap 3,5 2,5 3.3u
  R1: resistor 4,1 4,4 82k
  R2: resistor 4,6 4,9 15k
  R3: resistor 6,1 6,3 2.7k
  Q1: npn 6,5 2SC1815
  R4: resistor 6,6.5 6,9 560
  Q2: npn 9,3 2SC2655
  R5: resistor 9,5 9,9 1.8k
  C2: ecap 10,4.5 12,4.5 330u
  OUT: port 13,4.5
  G1: ground 4,9
  G2: ground 6,9
  G3: ground 9,9
wires:
  - 1,5 -- 2,5
  - 3,5 -- 4,5 -- Q1.B
  - 4,4 -- 4,5 -- 4,6
  - 6,3 -- Q1.C
  - 6,3 -- Q2.B
  - Q1.E -- 6,6.5
  - Q2.C -- 9,1
  - Q2.E -- 9,4.5 -- 9,5
  - 9,4.5 -- 10,4.5
  - 12,4.5 -- 13,4.5
```
