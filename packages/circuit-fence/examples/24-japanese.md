# 日本語の値とラベル

部品の値、`l=` `i=` `v=` の字、機器 (`device`) の `label:` には日本語が書ける。

フェンスの TeX には日本語のフォントが無いので、日本語の字は TeX に渡さない。
TeX には**字の幅ぶんの場所だけ**を取らせ、描き上がった図にその字を差し込む
(注釈 `notes:` の字と同じ道)。字の形は読み手の環境のフォント
(Noto Sans CJK JP・ヒラギノ・Yu Gothic など) で出る。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図01 日本語の値とラベル
parts:
  V1: vsource 1,1 1,3 電池9V
  R1: resistor 1,1 4,1 1k l=保護 i=電流
  D1: led 4,1 4,3 赤色 l=表示
  G1: ground 1,3
wires:
  - 1,3 -- 4,3
```

![図01 日本語の値とラベル](out/24-japanese-1.png)

| 書いたもの | 図に出るもの |
| --- | --- |
| `V1: vsource … 電池9V` | 値の側に「電池9V」 |
| `R1: resistor … 1k l=保護 i=電流` | ID の側に「保護」、値の側に 1 kΩ、電流の矢に「電流」 |
| `D1: led … 赤色 l=表示` | ID の側に「表示」、光の矢の先に「赤色」 |

ラベルを日本語で書いても、**配線から指す名前とネットリストの名前は ID のまま** (`R1` `D1`)。
ID そのものには日本語を書けない。

## 機器の名前

`device` の箱の幅は名前の長さで決まる。日本語は 1 字を英数字の 2 字ほどに数えるので、
長い名前でもピンの名前に重ならない。

```circuit
# 回路図 (tommie-fence の circuit フェンス)
title: 図02 機器の名前
parts:
  DUT:
    type: device
    at: 2,5
    label: クラップ発振器
    pins: [VCC, OUT, GND]
    turn: mirror
```

![図02 機器の名前](out/24-japanese-2.png)

## 使える字

値・ラベルに使えるのは、英数字と `. + - / ( ) _ %`、日本語、`µ` `Ω` `°`。
`,` と `=` は circuitikz がオプションの区切りとして読むので使えない。
ハングルや絵文字のように、どちらのフォントにも無い字は行番号つきで返し、値だけを落とす。

## 書き出すと LaTeX で組める

同じフェンスを `--emit-tex` に通すと、手元の xelatex で組める `.tex` が出る。

```bash
circuit-fence render examples/24-japanese.md --emit-tex --out tex
xelatex -output-directory tex tex/24-japanese-1.tex
```

書き出したほうは日本語を TeX のフォントで組む。フォントは `\newfontfamily` の 1 行に
書いてある (既定は `Noto Sans CJK JP`)。手元に無ければその 1 行だけを書き換える。
値が全部 ASCII のときは、その行を書かない — **落ちうる 1 行を、要らないときにまで置かない**ため。

フェンスと書き出した `.tex` で違うのは次の所だけ。番地も配線も黒丸も同じなので、
プレビューで位置を確かめてから書き出せる。

| | プレビュー (フェンス) | `--emit-tex` |
| --- | --- | --- |
| 日本語の字 | 描いた図に差し込む (読み手のフォント) | TeX が組む (`\newfontfamily` のフォント) |
| 単位 | `100 uF` (字のまま) | `100 µF` (siunitx) |
| オペアンプ | 三角形 + 手描きの ± | 本物の `op amp` |
