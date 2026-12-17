<!-- markdownlint-disable-file MD041 -->

## インストール (Claude Desktop)

下の Assets の `tommie-fence-{{VER}}.mcpb` を落とし、Claude Desktop に入れる。
**Release の URL からは直に入れられない** ので、いったん手元 (「ダウンロード」など) に置く。

1. Claude Desktop の **設定 → 拡張機能** (Settings → Extensions) を開く
2. 落とした `tommie-fence-{{VER}}.mcpb` を、その画面にドラッグする
   (または **詳細設定** の「拡張機能をインストール…」から選ぶ)
3. 確認の画面で、読んでよいフォルダ (既定は `${HOME}/Documents`) を決めて入れる

古い版が入っていれば、同じ手順で上書きされる。入ったかは、図を 1 枚描かせて結果の末尾の
「版:」の行が `fence-mcp {{VER}}` になっているかで分かる。

動く OS は Windows (x64) と macOS (arm64・x64)。Linux の Claude Desktop には無い。
詳しい入れ方と、claude.ai のコネクタ・Claude Code での使い方は
[packages/fence-mcp/README.ja.md](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md)。

## 同梱物のライセンス

`.mcpb` は依存を中に入れて配る。その中に **GPL-3.0** (dvi2html)・**LGPL-3.0-or-later** (libvips)・
**LPPL-1.3c** (node-tikzjax) などの物がある。一覧とライセンスの全文・ソースの在りかは
[README の「同梱物のライセンス」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md#同梱物のライセンス)。

落としたファイルの確かめは `sha256sum -c SHA256SUMS`。
