# 外の AI から fence-mcp を試す

fence-mcp を**本物のクライアントの AI** (Claude Duet、VS Code の Claude Code など) に呼ばせて、
AI から見える姿を確かめる手順。AI に貼って使うプロンプトを付けてある。
AI を通さずにサーバーの返事をそのまま見る道 (MCP Inspector と、それを順に通すスクリプト) は、
下の「[AI を通さずに試す](#ai-を通さずに試す-mcp-inspector)」。
AI に回路図を描かせて出来を点数で見るのは [ベンチマーク](../benchmark/README.ja.md)。

リポジトリの試験 (`npm run check --workspace=fence-mcp`) は、束ねたサーバーを MCP の SDK で直に叩く。
道具の中身はそれで確かめられるが、**クライアントを通った後の姿**は分からない。ここで見るのは次の 4 つ。

| 見る物 | 手元の試験で分からない理由 |
| --- | --- |
| 道具が 7 つとも AI に見え、呼べるか | つなぎ方 (コネクタ・プラグイン・`claude mcp add`) とクライアントの許可で決まる |
| 文面 (`content`) と構造化した結果 (`structuredContent`) のどちらが AI に届くか | クライアントが片方を落とすことがある (0.7.3 で直した「SVG が 1 回も届かない」はこれ) |
| **字がそのまま届くか** (日本語・記号・人名の漢字・見えない字) | AI とクライアントが、字を途中で別の字に変えることがある (下の「字を送るときに気を付けること」) |
| 図 (PNG) が AI に見えるか | 画像の受け渡しはクライアントごとに違う |

## つなぐ

つなぎ方は [README.ja.md](../README.ja.md) にある。ここには、どれを選ぶかと、つながったことの確かめ方だけを書く。

| クライアント | つなぎ方 | つながったことの確かめ方 |
| --- | --- | --- |
| Claude Duet | アカウントのコネクタに公開版を登録する ([claude.ai のコネクタに登録する](../README.ja.md#claudeai-のコネクタに登録する))。登録してあれば、チャットとタスクから同じ道具が呼べる | 「fence_guide を引数なしで呼んで、版の行を見せて」と頼む |
| VS Code の Claude Code (公開版) | ターミナルで `claude mcp add --transport http …` ([公開版](../README.ja.md#公開版-streamable-http))。またはプラグイン ([プラグイン](../README.ja.md#プラグイン)) | ターミナルで `claude mcp list`。会話では上と同じ頼み方 |
| VS Code の Claude Code (手元版) | `npm run build --workspace=fence-mcp` の後、`claude mcp add tommie-fence -- node …/dist/server.cjs` ([手元で使う](../README.ja.md#手元で使う-stdio)) | 同上 |

- **公開する前のブランチを試すなら手元版、公開した版を試すなら公開版。** 公開版は Release と別に更新するので、
  どの版を試したかは、`fence_guide` の頭の行 (`サーバー (fence-mcp) の版: 0.38.1 (2026-12-30 06:35 JST、git 37b4198d4)`) で必ず記録する
- 公開版に渡した図は、公開版のサーバーへ送られる (保存はしない)。プロンプトの入力は作り物の回路だけなので、そのまま渡してよい
- 道具の名前は、クライアントとつないだ名前で変わる (Claude Duet でコネクタの名前が `tommie-fence-mcp` なら
  `mcp__tommie-fence-mcp__fence_guide`)。プロンプトは `fence_guide` のような短い名前で書いてある
- クライアントの設定によっては、道具を呼ぶたびに許可を聞かれる。テストは 30 回ほど呼ぶ

## 進め方

1. **新しい会話を始める。** 前の会話で読んだ手引きや結果を持ち込ませない
2. 下の「プロンプト」の枠の中を全部貼る。一部だけ試すときは、「決まり」と「報告」を残して、要らないテストを消す
3. 返ってきた報告の表で、**NG と未実施**の行を見る。期待と違う文面は、入力と一緒に Issue か PR に写す
4. 字の範囲 (T5) で NG が出たら、「字を送るときに気を付けること」を読んで、サーバーの誤りか、字が届かなかっただけかを分ける

版が上がって文面が変わったら、プロンプトの「期待」も一緒に直す (期待は fence-mcp 0.9.4 の公開版で書き、0.10.0 の手元版でも同じだった)。

## プロンプト

````text
あなたは tommie-fence の MCP サーバー (fence-mcp) を、道具を実際に呼んでテストします。

# 決まり

- 使うのは fence_guide / fence_examples / fence_parts / fence_check / fence_compare / fence_render の
  7 つの道具だけ (道具を読み込むための道具は数えない)。ファイルを作らない・書き換えない。Web を調べない。
- 入力は一字も変えずに渡す。わざと間違いを入れてあるので、自分で直さない。
  「=== 入力 X ここから ===」の次の行から「=== 入力 X ここまで ===」の前の行までが、入力 X です (印の行は渡さない)。
- `\u00A0` のような字は YAML のエスケープです。字に置き換えず、`\`・`u`・4 桁のまま渡す。
- 結果は、実際に返った物だけを書く。呼べなかった・届かなかった物は「未実施」と書き、推測で埋めない。
- 判定は OK / NG / 未実施。「期待」と合えば OK。NG と未実施には、返った文面 (エラー文・お知らせ) を
  そのまま引用する。行番号は期待に入れていないので、合わなくてよい。
- 結果が JSON で見えるときの読み方: 「読めなかった所」は figures[].errors、「お知らせ」は figures[].notices、
  文書全体への知らせは一番上の notes、ネットは figures[].netlist。fence_compare の「合ったネット」は matched、
  「合わないピンの組」は mismatches、「回路図にしか無い物」は onlyBase。ネットの並び順は問わない。
- 図を描くのは T7 だけ。format: svg は T7b でだけ使う (字数が多い)。
- 道具がエラーを返すのが期待のテストがある (T1d・T3c)。エラーが返っても止めずに次へ進む。
  止めるのは、道具を呼ぶ許可を人に断られたときだけ。そこまでを報告する。

# T0 つながりと版

- T0a: 7 つの道具が見えるか。見えた名前をそのまま書く。1 つでも無ければ、ここで止めて報告する。
- T0b: fence_guide を引数なしで呼ぶ。
  期待: 「サーバー (fence-mcp) の版: … (日時、git …)」の行がある。「計算 (fence_simulate) に使う ngspice の版: …」の行もある。種類 (kind) が 9 つ並ぶ。
  版・git・ngspice の版を報告に写す。

# T1 手引き (fence_guide)

- T1a: kind: circuit。期待: 長いので目次が返る (「全体の形」「番地」「注釈 (`notes:`)」などの見出しと字数)。
- T1b: kind: circuit、section: 注釈。期待: 見出しが「注釈 (`notes:`)」の節が返る (ほかの節ではない)。
- T1c: kind: circuit、doc: drawing。期待: 頭にスキルの名前と版 (readable-schematic x.y.z) があり、点検表がある
  (目次ではなく全文が返るので長い)。
- T1d: doc: drawing だけ (kind なし)。期待: エラーになり、文面が書き方 (kind: circuit, doc: drawing) を言う。

# T2 例 (fence_examples)

- T2a: kind: breadboard。期待: 一覧に 01-led がある。
- T2b: kind: breadboard、name: 01。期待: 本文が返り、```circuit と ```bread のフェンスが 1 枚ずつある。
- T2c: query: 2SC1815。期待: 当たった例が、種類と名前つきで並ぶ。
- T2d: kind: breadboard、query: LED switch。期待: 先頭が 06-switches で、LED とボタンを置いた行が添えてある。

# T3 部品 (fence_parts)

- T3a: query: 2SC1815。期待: 種類 transistor、ピンの並び E C B、確かめた資料 (source) がある。
- T3b: query: XYZ9999。期待: 0 件。「表にありません」と、部品カードを足す手がかりを言う。
- T3d: query: LED red。期待: 種類の名前で書く部品として、写せる行 `D1: led 3,1 3,3 red` が返る (kinds)。
- T3c: query に A を 100 個並べた字。期待: 80 字までなので、入力の検査で断られる (返ったエラー文をそのまま書く)。

# T4 確かめる (fence_check)

- T4a: 入力 A を markdown に渡す。
  期待: 図 2 枚、どちらも読めなかった所なし。回路図のネットは N1 = V1.1, R1.1 / N2 = R1.2, D1.1 / GND = V1.2, D1.2, G1。
- T4b: 入力 B を markdown に渡す。
  期待: 「知らないキーです: wirez (title / points / parts / wires / notes / style / expect が使えます)」。
  D1.2 だけのネットができる (線が読まれなかったので浮く)。
- T4c: markdown に「# 図の無い文書」の 1 行だけを渡す。
  期待: 「図のフェンスが見つかりません」と、フェンスの綴りの一覧を言う。

# T5 字の範囲 (図に書ける字と長さ)

回路図 (circuit) は、書ける字を決めていて、外れた字を断る。ほかの 8 つは断らず、見えない字だけをお知らせで言う。
どのテストも fence_check。エラー文は、だめな字を名指ししているか (「볼」や (改行しない空白) のように) を見て、
名指しした字をそのまま報告に写す。

- T5a 通る字: 入力 S1 を markdown に渡す。
  期待: 読めなかった所なし、お知らせなし。ネットが 4 つ。
- T5b 断る字: 入力 S2 を markdown に渡す (図 5 枚)。
  期待: 図 1 = 値 9볼트 の「볼」「트」を断る。図 2 = l= の「Ł」「ź」を断る (ó は通る)。
  図 3 = title の「💡」を断る。図 4 = 部品 ID 抵抗 は使えません (英数字と _ - だけの 32 文字まで)。
  図 5 = 「a= は知りません」と「値 1,5k に , は書けません」の 2 件。
  図 1〜3 の文面は使える字も言い、図 4・5 の文面は書き方を言う。
- T5c 見えない字と結合文字: 入力 S3 を markdown に渡す (図 7 枚)。
  期待: 図 1 = 値 café の結合文字 (U+0301) を断る (0.9.4 は、名前ではなく字そのものを「」に入れて言う)。
  図 2 = (改行しない空白)。図 3 = (ソフトハイフン)。図 4 = (ゼロ幅の空白)。図 5 = (見えない字 U+202E)。
  図 6 = 読めなかった所なし (合成済みの é は通る)。図 7 = (BOM)。
  図 2〜5 と 7 は、字を名前か符号位置で言う (「」の中が空に見えない)。
- T5d 長さ: 入力 S4 を markdown に渡す (図 5 枚)。
  期待: 図 1 = 読めなかった所なし (値 24 字。𠮷 は 1 字に数える)。
  図 2 = 「値が長すぎます (24 文字まで)」が 2 件と「l= の字が長すぎます (24 文字まで)」が 1 件。
  図 3 = 読めなかった所なし (題と注釈が 60 字)。
  図 4 = 「title は 60 文字までです」と「注釈の文字が長すぎます (60 文字まで)」。
  図 5 = 題 (59 字 + 𠮷) は通り、33 字の部品 ID だけを断る (32 字の ID は通る)。
- T5e ほかのフェンス: 入力 S5 を kind: bread と source に渡す。3 回に分ける。
  - 1 回目: そのまま。期待: 読めなかった所なし。字についてのお知らせなし (ハングル・絵文字・東欧の字を断らない)。
    lone (どこにもつながっていないピン) は出てよい。
  - 2 回目: title を「図S5 見えない字」に替え、「見えない」と「字」の間にソフトハイフン (U+00AD) を 1 字、
    エスケープではなく字そのもので入れる。
    期待: 読めなかった所なし。お知らせ「見えない字があります: (ソフトハイフン)」
    (字が届いたことは、お知らせが引用する行で分かる)。
    お知らせが出なければ NG ではなく「字が届かなかったか、見張りが働かなかったかを決められない」と書く。
  - 3 回目: title を "図S5 見えない\u00AD字" (引用符つき、エスケープのまま) に替える。
    期待は決めていない。お知らせが出たかどうかを、そのまま書く (0.9.4 では出なかった)。

# T6 突き合わせる (fence_compare)

- T6a: 入力 A を markdown に渡す。
  期待: 回路図を基準に 1 組。合ったネット 3、合わないピンの組なし。回路図にしか無い G1 を挙げる。
- T6b: 入力 A の「  - a10 -- b12」の 1 行だけを消して渡す。
  期待: 合わない。回路図では R1.2 と D1.1 が同じネット、ブレッドボード図では R1.2 と D1 のアノードが別のネット。

# T7 図にする (fence_render)

- T7a: 入力 A を markdown に渡す (format は書かない)。
  期待: 図が 2 枚。あなたに画像が見えたかを書く。見えたら、題・「330 Ω」(Ω が化けていないか)・
  右下の版の印 (circuit-fence x.y.z) が読めるかを書く。
- T7b: 入力 D を kind: circuit と source に渡し、format: svg を付ける。
  期待: SVG の文字が届く (文面と構造化した結果 figures[].svg のどちらで届いたかを書く。区別できなければそう書く)。
  <text> の中に「髙橋①」「㏀±5％」「𠮷」「Tōkyō」「電源　基板」(間は全角の空白) がそのままある
  (JSON の中の \\ や \" は戻して読む)。
  注釈の <b> は &lt;b&gt; になっている (タグとして入っていない)。
  <text> の中の「#5」は 1 回だけ (引用符で囲んだ R2 の値。囲んでいない R3 の #5 は YAML のコメントになって消え、「#5 から後ろは YAML のコメントになり、読んでいません」とお知らせが出る)。
- T7c: 入力 E を markdown に渡す (format は書かない)。
  期待: 返る図は 4 枚まで。「この文書の図は 5 枚です。ほかの図は figure に番号 (1〜5) を書いて描きます。」と言う。
  続けて figure: 5 で呼ぶと、5 枚目 (題「図5」) だけが返る。

# 報告

次の形で、日本語で報告する。

- クライアントの名前 (分かれば版) と、道具の名前の見え方 (例: mcp__tommie-fence-mcp__fence_guide)
- サーバーの版と git (T0b)、結果に出たフェンスの版 (versions)
- 届き方: 文面 (content) と構造化した結果 (structuredContent) のどちらが見えたか (区別できなければそう書く)。画像は見えたか
- 表: 番号 (T0a〜T7c) / 判定 (OK・NG・未実施) / 返った物の要点 (NG と未実施は文面をそのまま引用)
- NG の一覧: 入力・期待・返った物・考えられる理由 (サーバーか、字が届かなかったか、期待が古いか)
- このプロンプトの分かりにくかった所

=== 入力 A ここから ===
# LED と抵抗

```circuit
title: 回路図01 LED と抵抗
parts:
  V1: vsource 1,1 1,3 5
  R1: resistor 1,1 3,1 330
  D1: led 3,1 3,3 red
  G1: ground 1,3
wires:
  - 1,3 -- 3,3
```

```bread
title: 図01 LED と抵抗
board: half
parts:
  R1: resistor a5 a10 330
  D1: led b12(A) b13(K) red
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
wires:
  - V1.+ -- +t2 red
  - V1.- -- -t3 black
  - +t5 -- a5 red
  - a10 -- b12
  - c13 -- -t13 black
```
=== 入力 A ここまで ===

=== 入力 B ここから ===
```circuit
title: 図T4 綴りの間違い
parts:
  V1: vsource 1,1 1,3 5
  R1: resistor 1,1 3,1 330
  D1: led 3,1 3,3 red
  G1: ground 1,3
wirez:
  - 1,3 -- 3,3
```
=== 入力 B ここまで ===

=== 入力 S1 ここから ===
```circuit
title: "図S1 通る字: 髙橋 𠮷野 Müller café Tōkyō ①㎑→※ A<B R&D #1, x=1"
parts:
  V1: vsource 1,1 1,3 電池9V
  R1: resistor 1,1 4,1 4k7 l=保護①
  R2: resistor 4,1 7,1 ㏀±5％ l=𠮷
  D1: led 7,1 7,3 赤色（表示） l=Müller
  G1: ground 1,3
wires:
  - 1,3 -- 7,3
notes:
  - text 4,4: '[注] {a} $5 C:\dir 電源　基板 ≒ ﾃｽﾄ Ⅳ α Я ─'
```
=== 入力 S1 ここまで ===

=== 入力 S2 ここから ===
```circuit
title: 図S2-1 ハングル
parts:
  R1: resistor 1,1 3,1 9볼트
```

```circuit
title: 図S2-2 東欧のラテン文字
parts:
  R1: resistor 1,1 3,1 10k l=Łódź
```

```circuit
title: 図S2-3 絵文字 💡
parts:
  R1: resistor 1,1 3,1 10k
```

```circuit
title: 図S2-4 日本語の ID
parts:
  抵抗: resistor 1,1 3,1 10k
```

```circuit
title: 図S2-5 値の = と ,
parts:
  R1: resistor 1,1 3,1 a=b
  R2: resistor 1,2 3,2 1,5k
```
=== 入力 S2 ここまで ===

=== 入力 S3 ここから ===
```circuit
title: 図S3-1 結合文字 (U+0301)
parts:
  R1: "resistor 1,1 3,1 10k l=cafe\u0301"
```

```circuit
title: 図S3-2 改行しない空白 (U+00A0)
parts:
  R1: "resistor 1,1 3,1 10k l=a\u00A0b"
```

```circuit
title: 図S3-3 ソフトハイフン (U+00AD)
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - text 2,2: "抵\u00AD抗"
```

```circuit
title: 図S3-4 ゼロ幅の空白 (U+200B)
parts:
  R1: "resistor 1,1 3,1 10\u200Bk"
```

```circuit
title: "図S3-5 右から左の上書き (U+202E)\u202E"
parts:
  R1: resistor 1,1 3,1 10k
```

```circuit
title: 図S3-6 合成済みの é (U+00E9)
parts:
  R1: "resistor 1,1 3,1 10k l=caf\u00E9"
```

```circuit
title: 図S3-7 BOM (U+FEFF)
parts:
  R1: "resistor 1,1 3,1 10k l=a\uFEFFb"
```
=== 入力 S3 ここまで ===

=== 入力 S4 ここから ===
```circuit
title: 図S4-1 値 24 字
parts:
  R1: resistor 1,1 3,1 ABCDEFGHIJKLMNOPQRSTUVWX
  R2: resistor 1,2 3,2 あいうえおかきくけこさしすせそたちつてとなにぬね
  R3: resistor 1,3 3,3 ABCDEFGHIJKLMNOPQRSTUVW𠮷
```

```circuit
title: 図S4-2 値 25 字
parts:
  R1: resistor 1,1 3,1 ABCDEFGHIJKLMNOPQRSTUVWXY
  R2: resistor 1,2 3,2 あいうえおかきくけこさしすせそたちつてとなにぬねの
  R3: resistor 1,3 3,3 10k l=ABCDEFGHIJKLMNOPQRSTUVWXY
```

```circuit
title: "123456789012345678901234567890123456789012345678901234567890"
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - text 2,2: "123456789012345678901234567890123456789012345678901234567890"
```

```circuit
title: "1234567890123456789012345678901234567890123456789012345678901"
parts:
  R1: resistor 1,1 3,1 10k
notes:
  - text 2,2: "1234567890123456789012345678901234567890123456789012345678901"
```

```circuit
title: "12345678901234567890123456789012345678901234567890123456789𠮷"
parts:
  R1111111111111111111111111111111: resistor 1,1 3,1 10k
  R11111111111111111111111111111111: resistor 1,2 3,2 10k
```
=== 入力 S4 ここまで ===

=== 入力 S5 ここから ===
title: 図S5 Łódź 한 💡
board: half
parts:
  R1: resistor a5 a10 330
=== 入力 S5 ここまで ===

=== 入力 D ここから ===
title: "図T7 A<B R&D #1, x=1 𠮷 Tōkyō"
parts:
  R1: resistor 1,1 3,1 ㏀±5％ l=髙橋①
  R2: "resistor 1,2 3,2 #5"
  R3: resistor 1,3 3,3 #5
notes:
  - text 2,4: '<b>"x"</b> C:\dir 電源　基板 ≒'
=== 入力 D ここまで ===

=== 入力 E ここから ===
```scope
title: 図1
ch1: sine 1kHz 1V
```

```scope
title: 図2
ch1: sine 1kHz 1V
```

```scope
title: 図3
ch1: sine 1kHz 1V
```

```scope
title: 図4
ch1: sine 1kHz 1V
```

```scope
title: 図5
ch1: sine 1kHz 1V
```
=== 入力 E ここまで ===
````

## 字を送るときに気を付けること

字の範囲 (T5) は、**字がサーバーへ届く前に変わる**と、サーバーの誤りに見える。2026-12-20 に Claude Duet のタスクから
試したとき、AI が字そのものを書いて渡した入力で、次の 2 つが起きた (どこで変わったかは確かめていない)。

- 結合文字 (`e` + U+0301) を書いた `café` が、断られずに通った (合成済みの `é` になって届いたとみられる)
- 改行しない空白 (U+00A0) を書いた `l=a b` が、「(改行しない空白)」ではなく
  「resistor は「種類 番地 番地 …」で書きます」になった (半角の空白になって届いたとみられる)

同じ会話で、ソフトハイフン (U+00AD) とゼロ幅の空白 (U+200B) は、字そのもので届いた。届くかどうかは字とクライアントで違う。

- **回路図では、見えない字と結合文字を YAML のエスケープで書く** (`"…\u00A0…"`。行か値を二重引用符で囲む)。
  回路図は読み取った後の値で字を見るので、エスケープでも字そのものと同じに断る。入力 S3 はこの書き方
- **ほかの 8 つのフェンスは、本文 (書いたままの字) で見えない字を探す。** エスケープで書いた字にはお知らせが出ない
  (0.9.4。T5e の 3 回目)。お知らせを試すには字そのものを送るしかないので、T5e の 2 回目は「届かなかった」場合を
  NG にしていない
- **結合文字は、断る文面でも字そのものが「」に入る** (0.9.4。「」の中が U+0301 の 1 字だけになり、かぎ括弧に重なってほぼ空に見える)。
  見えない字は名前か符号位置で言うが、結合文字はそうなっていない。T5c の図 1 の期待は、今の動きに合わせてある
- 長さは符号位置で数える (`𠮷` は 1 字)。入力 S4 の字は、数えなくても長さが分かる並びにしてある
  (`A`〜`X` は 24 字、`1234567890` の 6 回は 60 字)
- 空白のあとの `#` は YAML のコメントになり、何も言わずに消える (T7b の R3)。文法のとおりの動きだが、
  AI は気づけないので、テストでは SVG の字で見ている

## AI を通さずに試す (MCP Inspector)

MCP Inspector (`@modelcontextprotocol/inspector`) は、MCP のサーバーにつないで、道具の一覧・スキーマ・返事を
そのまま見る公式の道具。AI もクライアントも通さないので、**上のプロンプトで NG が出たときに、サーバーの返事なのか、
AI やクライアントが途中で変えたのかを分けられる**。文面 (`content`) と構造化した結果 (`structuredContent`) の両方が見える。

Inspector 2 は Node.js 22.23.4 以上が要る (fence-mcp そのものは 20 以上)。下のコマンドは Inspector 2.20.0 で確かめた。

### スクリプトで順に通す

```sh
npm run inspector                                                    # 手元版 (束ね直してから起こす)
npm run inspector -- --url http://127.0.0.1:8787/mcp                 # 自分で動かしている公開版
npm run inspector -- --url "https://fence-mcp.tommie.jp/mcp/<キー>"  # 公開版
npm run inspector -- --strict                                        # スキーマの指摘が警告でも 1 件あれば落とす
```

[scripts/inspector.mjs](../scripts/inspector.mjs) が、Inspector の CLI を呼び出し 1 つごとに起こして、次の 16 個を確かめる。
全部通れば終了コード 0、1 つでも違えば、違った所を言って 1 で終わる。

| 確かめる物 | 見ている所 |
| --- | --- |
| 道具の一覧 | 名前が `mcpb/manifest.json` の 7 つと同じ。どれにも説明と引数のスキーマがある |
| スキーマの移植性 | Inspector の `--strict` が誤りを言わない (型を 1 つしか受けない相手に渡せる形か) |
| `fence_guide` | 版の行 (手元版は `package.json` の版と同じ)、`drawing` の点検表、`kind` なしの `doc` を書き方つきで断る、`--tool-arg` の `key=value` で節を引ける |
| `fence_examples` `fence_parts` | 例の本文にフェンスがある。2SC1815 のピンが E C B |
| `fence_check` | 読める回路図のネットリスト (文面と構造化した結果の両方)。綴りの間違いを直し方つきで言う |
| 字の範囲 | 見えない字・結合文字・ハングルを断る。値は 24 字 (`𠮷` は 1 字)、題は 60 字まで |
| `fence_simulate` | 分圧の出口が手計算の 3 V になる。差し替えた値が回路図に入る |
| `fence_compare` | 回路図とブレッドボード図が合う。線を 1 本抜くと合わない |
| `fence_render` | PNG が返る。会話の中に図を出す画面 (MCP Apps) が付いている。SVG の字がそのまま入っている |

- Inspector は `npx` が取ってくる (初めの 1 回はダウンロードが入る)。版はスクリプトの `INSPECTOR` に決めてある。
  手元に入れた物を使うなら、環境変数 `FENCE_MCP_INSPECTOR` に `mcp-inspector` の場所を書く
- かかる時間は、`npx` 経由で 40 秒ほど (2026-12-20、Linux で測った)
- **CI には入れていない。** Inspector を毎回取ってくるのと、公開版はアクセスキーが要るため
- 公開版のキーはアドレスに入れて渡す (`…/mcp/<キー>`)。**シェルの履歴とプロセスの一覧に残る**ので、共用の機械では使わない。
  スクリプトはアドレスを画面に出さない。Inspector 2.20.0 の CLI は、渡したアドレスを `~/.mcp-inspector` に書かなかった
- Windows のコマンドプロンプトでは試していない (WSL・macOS・Linux で回す)

### 1 つずつ呼ぶ (CLI)

スクリプトが落ちた所や、プロンプトで NG が出た入力を、1 つだけ呼んで見る。先に `npm run build --workspace=fence-mcp` か
`npm run inspector` で `dist/` を作っておく (`npm run build` は版の末尾を上げるので、上げたくなければ `npm run inspector`)。

```sh
# 道具の一覧 (--format json は 1 行の JSON、--quiet はサーバーの起動の知らせなどを消す)
npx -y @modelcontextprotocol/inspector@2.20.0 --cli node packages/fence-mcp/dist/server.cjs --method tools/list --format json --quiet

# 引数を key=value で渡す
npx -y @modelcontextprotocol/inspector@2.20.0 --cli node packages/fence-mcp/dist/server.cjs \
  --method tools/call --tool-name fence_guide --tool-arg kind=circuit section=番地

# 引数を JSON で渡す (改行や引用符のあるフェンスはこちら)
npx -y @modelcontextprotocol/inspector@2.20.0 --cli node packages/fence-mcp/dist/server.cjs \
  --method tools/call --tool-name fence_check \
  --tool-args-json '{"kind":"circuit","source":"parts:\n  R1: resistor 1,1 3,1 330\n"}' --format json --quiet

# HTTP の相手 (道の終わりが /mcp でないアドレスには --transport http --server-url <アドレス> と書く)
npx -y @modelcontextprotocol/inspector@2.20.0 --cli http://127.0.0.1:8787/mcp \
  --method tools/call --tool-name fence_parts --tool-arg query=NE555
```

終了コードで結果が分かる (Inspector 2.20.0。6 だけはヘルプの記述で、ほかは実際に見た)。

| 終了コード | 意味 |
| --- | --- |
| 0 | 返事が返った (`fence_check` の `ok: false` も 0。道具としては成功) |
| 2 | `--app-info` を付けた道具に、画面 (MCP Apps) が無い |
| 5 | 道具が `isError` を返した (`fence_guide` に `doc` だけ、など)。無い名前の道具も 5 |
| 6 | `--strict` でスキーマに誤りがある (警告だけなら 0) |
| 14 | サーバーが起きなかった (`dist/server.cjs` が無い、など) |

### 画面で見る (Web)

```sh
npx -y @modelcontextprotocol/inspector@2.20.0 node packages/fence-mcp/dist/server.cjs                           # 手元版
npx -y @modelcontextprotocol/inspector@2.20.0 --transport http --server-url http://127.0.0.1:8787/mcp           # HTTP の相手
```

起こすと `MCP Inspector Web is up and running at:` の次の行にアドレス (`http://127.0.0.1:6274?MCP_INSPECTOR_API_TOKEN=…`) が
出るので、ブラウザで開く。見る所は、道具が 7 つ並ぶか、説明と引数が読めるか、`fence_render` を呼んで図が出るか。
起動の表示には MCP Apps の置き場 (Sandbox) のアドレスも出る。

**ここは、起動してアドレスが出る所までしか確かめていない** (画面の中の操作と、`fence_render` の画面が Sandbox に出るかは見ていない)。
公開版のキーを画面に入れたときに Inspector がそれを保存するかも確かめていない。Inspector は、秘密を OS のキーチェーンか、
無ければ `~/.mcp-inspector/secrets.json` (暗号化なし) に置くと起動時に言う。

## 確かめた所と、確かめていない所

- プロンプトの入力は全部、2026-12-20 に公開版 (fence-mcp 0.9.4、git 530407596。circuit-fence 0.68.0、
  breadboard-fence 0.91.1、scope-fence 0.13.0) へ、Claude Duet のタスクからコネクタ (`tommie-fence-mcp`) を
  通して渡した。「期待」は、そのとき返った物から書いた
- そのクライアントでは、`fence_check`・`fence_compare`・`fence_parts`・`fence_render` は構造化した結果 (JSON) と PNG が、
  `fence_guide`・`fence_examples` は文面が AI に届いた。構造化した結果のある道具の文面 (`content`) は見えなかった
- プロンプトの全体は、同じクライアントで、前の会話を持たない別の AI に 1 回通した (道具を 29 回呼んだ)。
  T5c の図 1 (結合文字の言い方) だけが初めの期待と合わず、期待のほうを直した。ほかは全部 OK。
  そのとき分かりにくいと言われた所 (止める条件、JSON の欄の名前、数える範囲) は、プロンプトに書き足してある。
  **書き足した後のプロンプトは、もう一度は通していない**
- **VS Code の Claude Code では確かめていない。** つなぎ方は README のとおりに書いた
- 2026-12-21 に、回路図を TeX なしで描くようになった main (fence-mcp 0.10.0、circuit-fence 0.71.0) の手元版 (stdio) へ、
  プロンプトの T4〜T7 の入力を Inspector の CLI から渡し直した。返った物は「期待」と同じだった (画像は枚数だけを見た)
- 会話の中に図を出す画面 (MCP Apps) は、プロンプトでは見ない (Inspector のスクリプトは、付いていることだけを見る)
- Inspector のスクリプトは、2026-12-20 に手元版 (stdio) と、自分で起こした公開版 (`dist/http.cjs`、`--url`) の両方で
  16 個とも通した (0.9.4)。2026-12-21 に 0.10.0 の手元版でも 16 個とも通った。**公開版 (`fence-mcp.tommie.jp`) には通していない** (キーを持たない所で作ったため)
