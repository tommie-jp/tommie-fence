# tommie-fence を AI から使う

English: [introduction.md](introduction.md)

**tommie-fence** は、電子回路の図を Markdown の中に文字で書くための 9 つのフェンス
(回路図・ブレッドボード図・ユニバーサル基板図・銅箔・測定器の画面・波形・ロジック)。
**fence-mcp** は、その 9 つを AI から使えるようにする MCP サーバー。

AI にフェンスを書かせると、文法を推測で書いてしまう。このサーバーをつなぐと、AI は
**書く前に手引きを読み、書いた後に自分で確かめ、図にして目で見る**。人が見る前に、AI が自分で直せる。

## AI ができるようになること

| すること | 道具 |
| --- | --- |
| 書き方の手引きと、読みやすい図にする描き方の流儀を読む | `fence_guide` |
| 検査を通っている例を引く | `fence_examples` |
| 型番からピンの名前を引く | `fence_parts` |
| 書いた物を確かめる (ネットリスト・読めなかった所・検査) | `fence_check` |
| 回路図と基板図が同じ回路かを突き合わせる | `fence_compare` |
| 図にして見る (PNG か SVG) | `fence_render` |
| 回路図を ngspice で回す | `fence_simulate` |

どの道具も読むだけで、ファイルを書き換えない。

## 例

AI が書いたフェンスを `fence_check` に渡すと、ネットリストが返る。

```text
入力 (6 行目): 読めました
  ネットリスト:
    N1  : B1.1, R1.1
    GND : B1.2, D1.2, G1
    N2  : R1.2, D1.1

図 1 枚を確かめました。読めなかった所はありません。
```

キーの綴りを 1 つ間違えると (`wires:` を `wirez:`)、どの行の何が読めなかったかと、
その結果どのピンが浮いたか (`N3 : D1.2`) が返る。AI はこれを読んで自分で直す。

```text
入力 (6 行目): 1 件読めませんでした
  ネットリスト:
    N1  : B1.1, R1.1
    GND : B1.2, G1
    N2  : R1.2, D1.1
    N3  : D1.2
  circuit: 14 行目: 知らないキーです: wirez (title / points / parts / wires / notes / style / expect が使えます)
      wirez:
      ^^^^^

図 1 枚を確かめました。読めなかった所が 1 件あります。
```

文面は、各フェンスのコマンド (`check`) が出す物と同じ日本語。道具の説明は英語にもできる
(`FENCE_MCP_LANG=en`、公開版ならアドレスに `?lang=en`)。

## 試し方

| 道 | すること |
| --- | --- |
| 公開版のアドレス | claude.ai のコネクタや MCP のクライアントに `https://fence-mcp.tommie.jp/mcp` を登録する ([claude.ai での手順](../README.ja.md#claudeai-のコネクタに登録する)) |
| プラグイン | `claude plugin marketplace add tommie-jp/tommie-fence` の後、`claude plugin install tommie-fence@tommie-fence` |
| デスクトップ拡張 | `tommie-fence-<版>.mcpb` を Claude Desktop の設定から入れる ([入れ方](../README.ja.md#デスクトップ拡張-mcpb)。図は自分の機械の中で描く) |
| npm (**予定**。まだ公開していない) | 公開した後は `claude mcp add tommie-fence -- npx -y tommie-fence-mcp` (Node.js 20 以上。[ほかのクライアント](../README.ja.md#手元で使う-stdio)。図は自分の機械の中で描く) |
| リポジトリから | [README.ja.md](../README.ja.md) の「手元で使う」 |

## 公開版が持たない物

- **サインインが無い。** 名前もメールアドレスも聞かない
- **ディスクに何も残さない。** 回路図だけは、同じ図を描き直さないように、描いた結果を 100 枚まで
  メモリーに覚えておく (誰が渡した図かは覚えない。サーバーを止めれば消える)。記録に書くのは、要求ごとの 1 行
  (時刻・道具の名前・かかった時間など) で、図の中身は書かない
- **手元のファイルを読まない。** `path` の引数は手元版にしか無い
- 1 回に受ける量と、1 分に呼べる回数に上限がある ([README.ja.md](../README.ja.md) の「上限」)

## まだ無い物・確かめていない所

- 会話の中に図を出す画面は**見るだけ**。画面の中で図を直す道具は、まだ無い
  (直すのは AI に頼むか、「プレイグラウンドで開く」の先で)
- 画面は Windows の Claude Desktop で出ることを確かめた。ほかのクライアントでは、公式の実装を相手にした試験まで
- デスクトップ拡張は Windows の Claude Desktop で動くことを確かめた。macOS は当分サポートの対象外 (確かめていない)
