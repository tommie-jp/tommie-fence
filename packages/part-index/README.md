# part-index

KiCad の公式の記号ライブラリ (約 23,000 個) を全文検索するパッケージです。**npm には出しません** (`part-card` コマンド・
VS Code 拡張・手元版の MCP・playground に束ねて使います)。使い方は [part-card の説明](../part-card/README.ja.md#kicad-の記号を探す)。

- `part-index` — 検索の言葉と SQL の組み立て。SQLite の実装を知らない
- `part-index/node` — ライブラリを取る・索引を作る・開く・記号を取り出す (`node:sqlite`、Node.js 22.13 以上)
- `part-index/web` — 同じ索引をブラウザで開く (`@sqlite.org/sqlite-wasm`)

## 決めごと

- **図を描く経路はここを通らない。** 描くのは写した `.kicad_sym` だけで、SQLite が無い環境でも図は変わらない
- **ライブラリの版は固定**で、取った中身を要約値で確かめる (`KICAD_PIN`)。版を上げるときは `packages/kicad-symbols` と一緒に上げる
- 取った `tar.gz` は開かずに持ち、索引は隣の `index.sqlite`。どちらも捨ててよい控えで、作り直せる。
  置き場は `TOMMIE_FENCE_CACHE`、無ければ OS のふつうの場所 (`~/.cache/tommie-fence` など)
- 日本語の言葉は、手で書いた対訳の表 (`src/japanese.ts`) で英語にする。表に無い言葉は、無いと言って断る
- 3 字より短い言葉は全文検索 (trigram) に掛からないので `LIKE` で探す

ソースは MIT ([LICENSE](LICENSE))。**KiCad 由来の字はソースにも試験にも入れない** — 記号そのものは CC-BY-SA 4.0 (KiCad の例外つき)。
