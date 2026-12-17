# 注釈の直し方

`notes:` でよくつまずくのは、字の `:` を引用符なしで書いたとき。
YAML は `:` のあとに空白が続くとマップの区切りとして読むので、
**エラーにならずマップになってしまう**。
yaml 自身の言い分は英語で「Nested mappings are not allowed」だけなので、
直し方を添えて返す。

**この例もわざと壊してある。**

写しの先頭に付けた数字は、分かりやすくするために添えた行番号。
**ソースに行番号はない**。

```circuit
title: 図01 注釈の直し方
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - text 1,2: R1: resistor 10k
```

書いたのはこれ。

```text
15 title: 図01 注釈の直し方
16 parts:
17   R1: resistor 1,1 3,1 10k
18 notes:
19   - text 1,2: R1: resistor 10k
```

帯にはこう出る。

```text
circuit: 19 行目: YAML の構文エラー: Nested mappings are not allowed in compact mappings (`:` を含む文字は "…" で囲みます)
circuit: 19 行目: 注釈の文字は文字列で書きます (数だけのときは引用符で囲みます)
```

**図は出る。** 読めなかったのは 19 行目だけなので、`title:` と `R1` は読めていて、
図はその 2 つで組み上がる。読めなかった行は帯に出る。

字は YAML の値なので、`"R1: resistor 10k"` と囲めば通る。

## 指し先と色と字

印の指し先は部品 ID か番地。どちらでもない名前は行番号つきで返る。
色はパレットの 4 つと、図の線と同じ色の `ink`。字に使えない字も、使える字を添えて返す。

```circuit
title: 図02 指し先と色と字
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - circle Rload
  - circle R1 rainbow
  - text 1,2: gain = 10
```

書いたのはこれ。

```text
50 title: 図02 指し先と色と字
51 parts:
52   R1: resistor 1,1 3,1 10k
53 notes:
54   - circle Rload
55   - circle R1 rainbow
56   - text 1,2: gain = 10
```

帯にはこう出る。

```text
circuit: 55 行目: 注釈の色 rainbow は知りません (red / blue / green / orange / ink が使えます)
circuit: 56 行目: 注釈の文字に使えない文字があります: 「=」 (英数字と . , + - / ( ) _ % : < > & "、日本語、全角の英数字と記号、日本語の文書でよく使う記号 (° µ Ω ± × ① ㎑ → ※ など) が使えます)
circuit: 54 行目: 注釈の指す先 Rload がありません (部品 ID か番地で書きます)
```

読めた注釈は描き、読めなかった 1 つだけを落とす。行番号が前後しているのは、
読む段階ごとにまとめて出しているため (1 行ずつ読む → 図に組む、の順)。
`=` が通らないのは値と同じ理由で、**注釈から任意の TeX を作らせない**ため。

## 字の見た目と、印に書けない言葉

字に添える言葉は色・大きさ・寄せ・太字の 4 種類。知らない言葉は書ける言葉を
添えて返る。同じ種類を 2 回書いたときも、**後に書いたほうが黙って勝たない**。

印・枠・指し棒には字が無いので、字にだけ効く言葉を書くと、そう書いて返る。
指し棒の起点と終点が同じところだと向きが決まらないので、これも返る。

```circuit
title: 図03 字の見た目と印に書けない言葉
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - text 1,2 enormous: ここ
  - text 2,2 tiny huge: ここ
  - circle R1 huge
  - arrow R1 R1
```

書いたのはこれ。

```text
92 title: 図03 字の見た目と印に書けない言葉
93 parts:
94   R1: resistor 1,1 3,1 10k
95 notes:
96   - text 1,2 enormous: ここ
97   - text 2,2 tiny huge: ここ
98   - circle R1 huge
99   - arrow R1 R1
```

帯にはこう出る。

```text
circuit: 96 行目: 注釈の言葉 enormous は知りません (色: red / blue / green / orange / ink、大きさ: tiny / small / normal / large / huge、寄せ: left / center / right、太字: bold が使えます)
circuit: 97 行目: 注釈の大きさが二重に書かれています (tiny と huge)
circuit: 98 行目: circle は 「- circle 部品IDか番地 [色]」 で書きます (huge は字の注釈にだけ書けます)
circuit: 99 行目: 指し棒の起点と終点が同じところです (R1)
```

読めた注釈は描き、読めなかったものだけを落とすのは印のときと同じ。
