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

## siren

```circuit
parts:
  V1: vcc 2,2 9V
  V2: vcc 5,2 9V
  V3: vcc 10,2 9V
  V4: vcc 13,2 9V
  V5: vcc 19,1 9V
  V6: vcc 22.5,5 9V
  R1: resistor 2,2 2,4 8.2k
  R2: resistor 2,5.5 2,7.5 56k
  C1: ecap 2,7.5 2,9.5 10u
  U1: ic 5,6 NE555
  C2: capacitor 6.5,7.5 6.5,9.5 15n
  R3: resistor 9,11 11,11 12k
  R4: resistor 8.5,6 8.5,8 1.5k
  D1: led 8.5,8 8.5,9.5 red
  R5: resistor 10,2 10,4 6.8k
  R6: resistor 10,5.5 10,7.5 47k
  C3: capacitor 10,7.5 10,9.5 22n
  U2: ic 13,6 NE555
  R7: resistor 15,6 17,6 1.2k
  R9: resistor 17,6 17,8 22k
  Q1: npn 19,6 2SC2655
  R8: resistor 19,1 19,2.5 33
  SP1: speaker 19,2.5 19,4.5 8
  D2: diode 21,4.5 21,2.5 1N4148
  C4: ecap 22.5,5 22.5,7 220u
  C5: capacitor 24.5,5 24.5,7 100n
  G1: ground 2,9.5
  G2: ground 5,9.5
  G3: ground 6.5,9.5
  G4: ground 8.5,9.5
  G5: ground 10,9.5
  G6: ground 13,9.5
  G7: ground 17,8
  G8: ground 19,8
  G9: ground 22.5,7
  G10: ground 24.5,7
wires:
  - 2,4 -- 2,5.5 -- U1.DISCH
  - 2,7.5 -- 3,7.5 -- 3,6.5 -- U1.TRIG
  - 3,6.5 -- 3,6 -- U1.THRES
  - 5,2 -- 5,3.5 -- U1.VCC
  - 5,3.5 -- 5.5,3.5 -- U1.RESET
  - U1.GND -- 5,9.5
  - U1.CONT -- 5.5,7.5 -- 6.5,7.5
  - U1.OUT -- 7.5,6 -- 8.5,6
  - 7.5,6 -- 7.5,11 -- 9,11
  - 11,11 -- 13.5,11 -- U2.CONT
  - 10,4 -- 10,5.5 -- U2.DISCH
  - 10,7.5 -- 11,7.5 -- 11,6.5 -- U2.TRIG
  - 11,6.5 -- 11,6 -- U2.THRES
  - 13,2 -- 13,3.5 -- U2.VCC
  - 13,3.5 -- 13.5,3.5 -- U2.RESET
  - U2.GND -- 13,9.5
  - U2.OUT -- 15,6
  - 17,6 -- Q1.B
  - 19,4.5 -- Q1.C
  - Q1.E -- 19,8
  - 19,2.5 -- 21,2.5
  - 19,4.5 -- 21,4.5
  - 22.5,5 -- 24.5,5
```

## sound

```circuit
parts:
  V1: vcc 2,2 5V
  V2: vcc 5.5,2 5V
  V3: vcc 16,1 5V
  V4: vcc 23.5,1 5V
  V5: vcc 26,3 5V
  R1: resistor 2,2 2,4 2.2k
  MIC1: mic 2,6 2,8
  C1: capacitor 3,5 5,5 100n
  R2: resistor 5.5,2 5.5,4 150k
  R3: resistor 5.5,6 5.5,8 120k
  U1A: opamp 8.5,4.79 LM358
  R4: resistor 7,6 7,8 3.3k
  C2: ecap 7,8 7,9.5 22u
  R5: resistor 7.5,2.5 9.5,2.5 330k
  D1: diode 11,4.79 13,4.79 1N4148
  C3: ecap 13.5,4.79 13.5,7 4.7u
  R6: resistor 15,4.79 15,7 220k
  VR1: potentiometer 16,1 16,3 10k
  U1B: opamp 18.5,4.58 LM358
  R7: resistor 17.5,7 19.5,7 1M
  R8: resistor 20.5,4.58 22.5,4.58 4.7k
  Q1: npn 23.5,4.58 2SC1815
  R9: resistor 23.5,1 23.5,2.5 270
  D2: led 23.5,2.5 23.5,4 green
  C4: capacitor 26,3 26,5 47n
  C5: ecap 28,3 28,5 100u
  G1: ground 2,8
  G2: ground 5.5,8
  G3: ground 7,9.5
  G4: ground 13.5,7
  G5: ground 15,7
  G6: ground 16,3
  G7: ground 23.5,7
  G8: ground 26,5
  G9: ground 28,5
wires:
  - 2,4 -- 2,5 -- 2,6
  - 2,5 -- 3,5
  - 5,5 -- 5.5,5 -| U1A.+
  - 5.5,4 -- 5.5,5 -- 5.5,6
  - U1A.- -- 7,4.58
  - 7.5,2.5 -- 7,2.5 -- 7,4.58 -- 7,6
  - 9.5,2.5 -- 10,2.5 -- 10,4.79
  - U1A.out -- 10,4.79 -- 11,4.79
  - 13,4.79 -- 13.5,4.79 -- 15,4.79 -- 16.5,4.79 -| U1B.+
  - VR1.w -- 17.3,2
  - 17.3,2 |- U1B.-
  - 16.5,4.79 -- 16.5,7 -- 17.5,7
  - U1B.out -- 20,4.58 -- 20.5,4.58
  - 20,4.58 -- 20,7 -- 19.5,7
  - 22.5,4.58 -- Q1.B
  - 23.5,4 -- Q1.C
  - Q1.E -- 23.5,7
  - 26,3 -- 28,3
```

## amp

```circuit
parts:
  VIN: port 1,2
  D1: diode 1.5,2 3.5,2 1N4007
  C1: ecap 4,2 4,4 470u
  U1: regulator 6.5,2 7809
  C2: capacitor 8.5,2 8.5,4 100n
  C3: ecap 10.5,2 10.5,4 47u
  V1: vcc 12,1.5 9V
  V2: vcc 4.5,6 9V
  V3: vcc 7,6 9V
  V4: vcc 13.5,6 9V
  IN: port 1,9
  C4: capacitor 2,9 4,9 220n
  R1: resistor 4.5,6 4.5,8 120k
  R2: resistor 4.5,10 4.5,12 27k
  Q1: npn 7,9 2SC1815
  R3: resistor 7,6 7,7.5 4.7k
  R4: resistor 7,10.5 7,12 1k
  C5: ecap 8.5,10.5 8.5,12 33u
  C6: capacitor 8.5,8 10.5,8 470n
  VR1: potentiometer 11.5,8 11.5,10 20k
  U2: ic 15,9 LM386
  C7: ecap 15,7 15,5 10u
  R5: resistor 15,5 17,5 1.8k
  C8: ecap 16.5,10.5 16.5,12 22u
  C9: capacitor 18.5,9 18.5,10.5 47n
  R6: resistor 18.5,10.5 18.5,12 10
  C10: ecap 19.5,9 21.5,9 220u
  SP1: speaker 22.5,9 22.5,11 8
  G1: ground 4,4
  G2: ground 6.5,4
  G3: ground 8.5,4
  G4: ground 10.5,4
  G5: ground 4.5,12
  G6: ground 7,12
  G7: ground 8.5,12
  G8: ground 11.5,10
  G9: ground 13,12
  G10: ground 15,12
  G11: ground 16.5,12
  G12: ground 18.5,12
  G13: ground 22.5,11
wires:
  - 1,2 -- 1.5,2
  - 3.5,2 -- 4,2 -- U1.IN
  - U1.OUT -- 8.5,2 -- 10.5,2 -- 12,2 -- 12,1.5
  - U1.GND -- 6.5,4
  - 1,9 -- 2,9
  - 4,9 -- 4.5,9 -- Q1.B
  - 4.5,8 -- 4.5,9 -- 4.5,10
  - 7,7.5 -- 7,8 -- Q1.C
  - 7,8 -- 8.5,8
  - Q1.E -- 7,10 -- 7,10.5
  - 7,10 -- 8.5,10 -- 8.5,10.5
  - 10.5,8 -- 11.5,8
  - VR1.w -- U2.+INPUT
  - U2.-INPUT -- 13,9.5 -- 13,12
  - 13.5,6 -- 13.5,7.5 -- 14.5,7.5 -- U2.VS
  - U2.GAIN1 -- 15,7
  - 17,5 -- 17,7 -- 15.5,7 -- U2.GAIN8
  - U2.GND -- 15,12
  - U2.BYPASS -- 15.5,10.5 -- 16.5,10.5
  - U2.VOUT -- 18.5,9 -- 19.5,9
  - 21.5,9 -- 22.5,9
```
