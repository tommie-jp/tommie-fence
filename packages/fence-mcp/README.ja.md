# fence-mcp

tommie-fence の 9 つのフェンスを、**MCP (Model Context Protocol) のサーバー**として AI に渡す。
英語は [README.md](README.md)。

AI にフェンスを書かせると、文法を推測で書いてしまう。このサーバーは、AI が**書く前に手引きを読み、
書いた後に自分で確かめ、図にして目で見る**ための道具を 6 つ渡す。どの道具も読むだけで、
ファイルを書き換えない。

| 道具 | すること |
| --- | --- |
| `fence_guide` | 書き方の手引き (早見表・文法リファレンス) を節ごとに返す |
| `fence_examples` | 検査を通ることを確かめてある例を引く・語で探す |
| `fence_check` | ネットリスト・読み取り値・読めなかった所・お知らせ・検査 (ERC) を返す |
| `fence_compare` | 同じ回路を描いた図 (回路図・ブレッドボード図・基板図) のネットリストを突き合わせる |
| `fence_parts` | 型番を書くとピンの名前が付く部品の表を、型番か言葉で引く |
| `fence_render` | 確かめた上で図にして、PNG の画像か SVG の文字で返す |

`fence_check` の文面は、各フェンスの CLI の `check` と同じ (例 107 本とエラー例の全部で、
標準出力・標準エラー・終了コードが一致することを試験で見ている)。

`fence_check` は、文面の後ろに次の 2 つを足す (CLI には無い)。

- **ブレッドボード図の、どこにもつながっていないピン。** その列にほかの部品も線も来ていないピンを並べる。
  つなぎ忘れか、使わないピンかは図からは決まらないので、お知らせの数には入れず、事実として並べるだけ
- **`layout: true` で、図の崩れ。** 部品の重なり・線が部品を横切る・線どうしの十字・名札の衝突を数える
  (fence-check と同じ検査。circuit / breadboard / perfboard だけ)

## 図どうしを突き合わせる (`fence_compare`)

Markdown 1 本を渡すと、**題が同じ図**を組にして (頭の「回路図03」「図03」は落として比べる)、
回路図を基準にネットリストを突き合わせる。線の抜け・行き先の違い・ショートが、合わないピンの組として返る。

- 題の違う図は組まない (別の回路どうしを比べて食い違いを言わないため)。`figures` (何枚目か) と `base` で選ぶ
- 比べるのは両方の図にあるピンだけ。片方にしか無い部品 (電源の記号・ラベル・基板の外の機器) は、名前を挙げて比べから外す
- 部品の名前が図で違う (`U1` と `MCU`)、ピンの呼び名が違う (`Vout` と `3`) ときは、比べから外して名前を挙げる。
  `same` に `"U1=MCU"` や `"U1.Vout=U1.3"` (左が基準の名前) と書くと比べる
- 「同じ回路です」と言うのは、比べなかった物が無いときだけ。あれば「比べた所は合いました」と言い、外した物を並べる

CLI では `fence-check compare` が同じことをする ([fence-check](../fence-check/README.md))。

## 手元で使う (stdio)

Node.js 20 以上が要る。npm には載せていないので、リポジトリから束ねる。

```sh
npm ci
npm run build --workspace=fence-mcp
```

できた `packages/fence-mcp/dist/server.cjs` を、MCP のクライアントに登録する。

Claude Code:

```sh
claude mcp add tommie-fence -- node /path/to/tommie-fence/packages/fence-mcp/dist/server.cjs
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "tommie-fence": {
      "command": "node",
      "args": ["/path/to/tommie-fence/packages/fence-mcp/dist/server.cjs"]
    }
  }
}
```

`node_modules` の `node-tikzjax` (TeX) と `sharp` (PNG) は束に入れていない。
`dist/` だけを別の場所へ写すと動かないので、リポジトリの中のまま指す。

## 渡し方

`fence_check` と `fence_render` は、次のどれか 1 つで文書を受ける
(`fence_compare` は図を 2 枚以上読むので、`markdown` か `path`)。

- `markdown` — フェンスを含む Markdown 1 本。9 種類のフェンスを全部読む
- `kind` と `source` — フェンス 1 枚の中身 (YAML)
- `path` — 手元のファイル (`.md` か `.yaml`)。隣の `data:` のファイルと部品カード
  (`*.part.yaml`) も、CLI と同じ探し方で読む。**手元版だけ**

`data:` で隣のファイルを読むフェンス (vna・scope・spectrum・graph) には、`files` で
名前と中身を渡す。

表に無い型番にピンの名前を付ける**部品カード** (`*.part.yaml`) は、`cards` で名前と中身を渡す
(circuit / breadboard / perfboard)。`path` で渡したときは、CLI と同じ探し方で隣のカードを読むので書かない。
`fence_parts` に `cards` を渡すと、そのカードの部品も一緒に引ける。

`kind` に書けるのは `circuit` `breadboard` `perfboard` `copper` `vna` `scope` `spectrum`
`graph` `logic` と、フェンスに書く短い綴りの `bread` `perf`。

## 上限

1 回の呼び出しで抱える量を切ってある ([src/core/limits.ts](src/core/limits.ts))。

- Markdown 1 本は 40 万字、フェンス 1 枚は 10 万字、読む図は 100 枚まで
- `files` は 8 個 (1 つ 1 MB)、`cards` は 50 枚、`same` は 50 個まで
- `fence_parts` が全部の欄を返すのは 8 個まで。それより多く当たったら名前だけを 60 個まで並べる
- 1 回に返す図は 4 枚まで。図の多い文書は `figure` で 1 枚ずつ描く
- PNG は長い辺が 1568 px に収まる倍率で焼く。SVG を文字で返すのは 12 万字まで
- 長い手引きは目次を返す。節は `section` で選ぶ
- 確かめた結果は、1 枚の図の 1 種類の指摘 (読めなかった所・お知らせ・検査・読み値) を 60 件まで、
  1 枚ぶんの文面を 3 万字まで、全体の文面を 12 万字までで切る。切ったときは、切ったことと元の数を言う
  (同じ誤りを何万行も繰り返した入力は、入力の何倍もの結果になる)。まとめの行の数は、切る前の本当の数

回路図 (circuit) は TeX を回すので、1 枚に 2〜3 秒かかる。同じ TeX は覚えておいて使い回す。

## PNG の字

PNG は sharp で焼く。回路図の字は TeX のフォント (`node-tikzjax` に入っている) で出るように、
起動のときに fontconfig の設定を一時フォルダへ書く。日本語の字は、その機械にあるフォントで出る
(Noto Sans CJK JP があればそれ)。`FONTCONFIG_FILE` を自分で決めてあれば、それをそのまま使う。

**Linux でしか確かめていない。** macOS と Windows では、回路図の PNG の字が既定のフォントに
落ちるかもしれない (図の形とネットリストは変わらない)。

## 作り

```text
src/core/    SDK を知らない純関数 (確かめる・図にする・手引きと例を引く)
src/host/    ファイル・TeX・PNG に触る所
src/tools.ts 道具の表 (名前・引数・説明)
src/server.ts 表を MCP の SDK に登録する
src/stdio.ts 手元版の入口
```

入口を足すとき (HTTP など) は、`createServer` に宿主を渡して自分の伝え方につなぐ。
`local` を渡さなければ、道具の引数に `path` は現れない。

```sh
npm run check --workspace=fence-mcp   # 型チェックと試験 (束ねたサーバーを起こして話す試験を含む)
```
