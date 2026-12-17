<!-- markdownlint-disable-file MD041 -->

## インストール (Claude Desktop)

Claude Desktop (macOS・Windows のアプリ) に入れるデスクトップ拡張。図は手元の機械の中で描き、外へは何も送らない。
**Release の URL からは直に入れられない** ので、いったんファイルを落としてから入れる。
画面の名前は、アプリの版と言語で少し違うことがある。

1. 下の Assets の `tommie-fence-{{VER}}.mcpb` を落とし、手元の分かりやすい場所 (「ダウンロード」など) に置く
2. Claude Desktop で **設定 (Settings) → デスクトップアプリ (Desktop app)** を開き、
   **拡張機能 (Extensions)** の横の **管理 (Manage)** を押す。古い画面では **設定 → 拡張機能**
3. この画面に `tommie-fence-{{VER}}.mcpb` をドラッグする。または **詳細設定 (Advanced settings)** を押し、
   **Extension Developer** の欄の **Install Extension…** からファイルを選ぶ
4. 説明の言葉 (`ja` か `en`) と、読んでよいフォルダ (既定は書類のフォルダ) を決めて保存する

古い版が入っていれば、同じ手順で入れ替わる。

**「プラグイン」の画面には入らない。** Skills とプラグインを入れる画面に `.mcpb` を置くと
「.zip、.plugin、.skill、.md ファイルのみ使用できます。」と断られる。

### 入った版を確かめる

同じ画面の下の **ローカル MCP サーバー** で `tommie-fence` を選び、**ログを表示** を押す。
起きるたびに `fence-mcp {{VER}} (Node …)` の行が出る。会話の中で図を 1 枚描かせ、結果の末尾の
「版:」の行が `fence-mcp {{VER}}` になっているかでも分かる。

### 動く所

Windows (x64) と macOS (arm64・x64)。Linux 版の Claude Desktop は無い。
claude.ai のコネクタ (公開版) と Claude Code での使い方は
[packages/fence-mcp/README.ja.md](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md)。

## 同梱物のライセンス

`.mcpb` は依存を中に入れて配る。その中に **GPL-3.0** (dvi2html)・**LGPL-3.0-or-later** (libvips)・
**LPPL-1.3c** (node-tikzjax) などの物がある。一覧とライセンスの全文・ソースの在りかは
[README の「同梱物のライセンス」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md#同梱物のライセンス)。

落としたファイルの確かめは `sha256sum -c SHA256SUMS`。
