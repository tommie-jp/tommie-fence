<!-- markdownlint-disable-file MD041 -->

## インストール

- **Claude Code など:** npm から入れる。下の「npm から入れる」
- **Claude Desktop (Windows):** npm でも入るが、ファイル 1 つで入るデスクトップ拡張のほうが手軽。下の「デスクトップ拡張を入れる」

### npm から入れる

Node.js 20 以上が要る。npm の [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) を MCP のクライアントに登録する。
`npm install` は要らない。登録しておくと、アプリが `npx` でサーバーを取ってきて起こす。

**Claude Code (Linux・WSL)**:

```bash
claude mcp add tommie-fence -- npx -y tommie-fence-mcp@{{VER}}
```

**Claude Code (Windows 11)** — PowerShell かコマンドプロンプトで打つ:

```bat
claude mcp add tommie-fence -- cmd /c npx -y tommie-fence-mcp@{{VER}}
```

- 上の行は、この版に固定する。版を決めずに使うときは `@{{VER}}` を外す
- 前の版を登録してあれば、`claude mcp remove tommie-fence` で外してから打つ
- npm には、この Release ができた後に出る。`@{{VER}}` が見つからないと言われたら、数分待つ
- 設定ファイルに書く形は [README の「npm から入れる」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/README.ja.md#npm-から入れる)

### デスクトップ拡張を入れる (Claude Desktop)

Claude Desktop (Windows のアプリ) に入れるデスクトップ拡張。図は手元の機械の中で描き、外へは何も送らない。
**Release の URL からは直に入れられない** ので、いったんファイルを落としてから入れる。
画面の名前は、アプリの版と言語で少し違うことがある。

1. 下の Assets の `tommie-fence-{{VER}}.mcpb` を落とし、手元の分かりやすい場所 (「ダウンロード」など) に置く
2. Claude Desktop で **≡** (左上のメニューのアイコン) → **ファイル** → **設定** → **デスクトップアプリ** →
   **拡張機能の管理** を開く
3. この画面に `tommie-fence-{{VER}}.mcpb` をドラッグする。または **詳細設定 (Advanced settings)** を押し、
   **Extension Developer** の欄の **Install Extension…** からファイルを選ぶ
4. 説明の言葉 (`ja` か `en`) と、読んでよいフォルダ (既定は書類のフォルダ) を決めて保存する

古い版が入っていれば、同じ手順で入れ替わる。

**「プラグイン」の画面には入らない。** Skills とプラグインを入れる画面に `.mcpb` を置くと
「.zip、.plugin、.skill、.md ファイルのみ使用できます。」と断られる。

### 入った版を確かめる

デスクトップ拡張なら、同じ画面の下の **ローカル MCP サーバー** で `tommie-fence` を選び、**ログを表示** を押す。
起きるたびに `fence-mcp {{VER}} (Node …)` の行が出る。
どの入れ方でも、会話の中で図を 1 枚描かせ、結果の末尾の「版:」の行が `fence-mcp {{VER}}` になっているかで分かる。

### 動く所

デスクトップ拡張は Windows (x64)、npm は Linux と Windows 11。macOS は当分サポートの対象外 (束に中身は入っているが、動くことは確かめていない)。Linux 版の Claude Desktop は無い。
claude.ai のコネクタ (公開版) などの使い方は
[packages/fence-mcp/README.ja.md](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md)。

## 同梱物のライセンス

`.mcpb` は依存を中に入れて配る。その中に **LGPL-3.0-or-later** (libvips) などの物がある。一覧とライセンスの全文・ソースの在りかは
[README の「同梱物のライセンス」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/packages/fence-mcp/README.ja.md#同梱物のライセンス)。

落としたファイルの確かめは `sha256sum -c SHA256SUMS`。
