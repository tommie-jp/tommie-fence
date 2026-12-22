# Tang Nano 20K・9K の LED を点ける

ボードに載っている 6 つの LED のうち、0・2・3 の 3 つを点ける。外に付ける部品は無く、USB ケーブルを挿すだけ。
部品の行に **`led=0,2,3`** と書くと、その番号の LED が点いた絵になる
(文法は [docs/01-syntax.md](../docs/01-syntax.md) の「LED の点灯・点滅・消灯を描く」)。

**LED は信号が 0 のときに点く。** `led=` に書くのは点いている LED の番号で、信号の 0 / 1 ではない。
Verilog では点けたい所を 1 で書き、出す所で `~` を付けて反転する。

```verilog
// led[0]・led[2]・led[3] を点ける (0 で点くので反転して出す)
module top (
    output wire [5:0] led
);
    localparam [5:0] LIT = 6'b001101; // 右の端が led[0]
    assign led = ~LIT;
endmodule
```

この Verilog は 2 つのボードで同じ物を使える。替えるのはピンの制約 (`.cst`) だけ。

## Tang Nano 20K

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図01 Tang Nano 20K の LED 0・2・3 を点ける
board: half
parts:
  U1: tang-nano-20k @ b5 led=0,2,3
  W1:
    type: usb-cable
    from: U1.USB
```

![図01 Tang Nano 20K の LED 0・2・3 を点ける](out/22-tang-nano-led-1.svg)

LED は 1〜20 番のピンの列に沿って並び、USB-C の側が 0。FPGA の 15〜20 番につながる。

```text
IO_LOC "led[0]" 15;
IO_PORT "led[0]" IO_TYPE=LVCMOS33;
IO_LOC "led[1]" 16;
IO_PORT "led[1]" IO_TYPE=LVCMOS33;
IO_LOC "led[2]" 17;
IO_PORT "led[2]" IO_TYPE=LVCMOS33;
IO_LOC "led[3]" 18;
IO_PORT "led[3]" IO_TYPE=LVCMOS33;
IO_LOC "led[4]" 19;
IO_PORT "led[4]" IO_TYPE=LVCMOS33;
IO_LOC "led[5]" 20;
IO_PORT "led[5]" IO_TYPE=LVCMOS33;
```

## Tang Nano 9K

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図02 Tang Nano 9K の LED 0・2・3 を点ける
board: half
parts:
  U1: tang-nano-9k @ b2 led=0,2,3
  W1:
    type: usb-cable
    from: U1.USB
```

![図02 Tang Nano 9K の LED 0・2・3 を点ける](out/22-tang-nano-led-2.svg)

LED は 2 つのピンの列をまたぐ向きに並び、S1 の側が 0。FPGA の 10・11・13・14・15・16 番につながる (12 番は飛ばす)。

```text
IO_LOC "led[0]" 10;
IO_PORT "led[0]" IO_TYPE=LVCMOS18;
IO_LOC "led[1]" 11;
IO_PORT "led[1]" IO_TYPE=LVCMOS18;
IO_LOC "led[2]" 13;
IO_PORT "led[2]" IO_TYPE=LVCMOS18;
IO_LOC "led[3]" 14;
IO_PORT "led[3]" IO_TYPE=LVCMOS18;
IO_LOC "led[4]" 15;
IO_PORT "led[4]" IO_TYPE=LVCMOS18;
IO_LOC "led[5]" 16;
IO_PORT "led[5]" IO_TYPE=LVCMOS18;
```

9K の LED のピンは 1.8 V の組 (BANK3) にあるので、`IO_TYPE` は 20K と違って `LVCMOS18` にする。
Sipeed の回路図の名前は LED1〜LED6 で、図の番号より 1 つ大きい。

## 点ける番号を替える

`led=` の番号と、Verilog の `LIT` の 1 の位置をそろえる。

| 点ける LED | `led=` | `LIT` | ピンに出る信号 |
| --- | --- | --- | --- |
| 0 だけ | `led=0` | `6'b000001` | `111110` |
| 0・2・3 | `led=0,2,3` | `6'b001101` | `110010` |
| 全部 | `led=0,1,2,3,4,5` | `6'b111111` | `000000` |
| 全部消す | `led=none` | `6'b000000` | `111111` |

## 点滅も描く

点滅する LED は **`blink=2,3`** と書く。実線の筋が点灯、点線の筋が点滅、筋の無い暗い形が消灯。
図の下の凡例 (`LED の表示`) は、`led=` か `blink=` を書くと自動で付く。
下の図は 0・4 が点灯、2・3 が点滅、1・5 が消灯。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図03 Tang Nano 20K の LED 0・4 を点灯、2・3 を 1 Hz で点滅させる
board: half
parts:
  U1: tang-nano-20k @ b5 led=0,4 blink=2,3
  W1:
    type: usb-cable
    from: U1.USB
```

![図03 Tang Nano 20K の LED 0・4 を点灯、2・3 を 1 Hz で点滅させる](out/22-tang-nano-led-3.svg)

9K でも書き方は同じ。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図04 Tang Nano 9K の LED 0・4 を点灯、2・3 を 1 Hz で点滅させる
board: half
parts:
  U1: tang-nano-9k @ b2 led=0,4 blink=2,3
  W1:
    type: usb-cable
    from: U1.USB
```

![図04 Tang Nano 9K の LED 0・4 を点灯、2・3 を 1 Hz で点滅させる](out/22-tang-nano-led-4.svg)

点滅の周期は絵に出ないので、題か本文に書く。波形は [logic-fence](../../logic-fence/) か
[scope-fence](../../scope-fence/) の画面で見せる。

## RGB LED の色も描く

Tang Nano 20K には、6 つの LED とは別に RGB LED (基板の印字は `WS2812`、FPGA の 79 番) が載っている。
部品の行に **`rgb=色`** と書くと、その色で点いた絵になる。色は名前 (`red` `green` `blue` `yellow` `cyan` `magenta` `white` `orange`) か
6 桁の 16 進 (`rgb=#ff8000`)、消灯は `rgb=off`。
下の図は RGB LED が緑、LED の 1・2・3 が点灯、0 が点滅。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図05 Tang Nano 20K の RGB LED を緑で点ける
board: half
parts:
  U1: tang-nano-20k @ b5 led=1,2,3 blink=0 rgb=green
  W1:
    type: usb-cable
    from: U1.USB
```

![図05 Tang Nano 20K の RGB LED を緑で点ける](out/22-tang-nano-led-5.svg)

描くのは色あいで、明るさは描かない。何色かは凡例に字でも出る (`RGB LED 緑 (#00ff00)`) ので、白黒で刷っても読める。
9K には RGB LED が無いので、`rgb=` を書くと断る。

## LED の周りだけを描く

同じ配線の図を並べて、違うのが LED の点き方だけなら、**`view:`** で LED の周りだけを描ける。
並べるのは囲みたい物の名前 — 下の図は LED の並び (`U1.LED`) と RGB LED (`U1.WS2812`) を囲む矩形だけを、2 倍にして描く。
縁の破線は、ボードをそこで切っている印。

```bread
# ブレッドボードの実体配線図 (tommie-fence の bread フェンス)
title: 図06 LED の周りだけを描く (図05 と同じ配線)
board: half
view: U1.LED U1.WS2812
parts:
  U1: tang-nano-20k @ b5 led=1,2,3 blink=0 rgb=green
  W1:
    type: usb-cable
    from: U1.USB
```

![図06 LED の周りだけを描く (図05 と同じ配線)](out/22-tang-nano-led-6.svg)

切るのは絵だけで、`check` のネットリストは図05 と同じ。部品リストは出ない (`parts-list: below` を書けば出る)。
