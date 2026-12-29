<!-- markdownlint-disable-file MD041 -->

## インストール

使っているアプリで選ぶ。どちらも、図は自分の PC の中で描く。

| 使うアプリ | 入れ方 | 先に要る物 |
| --- | --- | --- |
| Claude Desktop (Windows 11) | ファイルを 1 つ入れる (下の A) | 無し |
| Claude Code (Windows 11・Linux・WSL) | コマンドを 1 行打つ (下の B) | Claude Code と Node.js 20 以上 |

Windows で迷ったら、コマンドを使わない A のほうが簡単。

### A. Claude Desktop に入れる

1. このページの下の Assets から `tommie-fence-{{VER}}.mcpb` を落とす
2. Claude Desktop の左上の **≡** → **ファイル** → **設定** → **デスクトップアプリ** → **拡張機能の管理** を開く
3. 落とした `tommie-fence-{{VER}}.mcpb` を、その画面にドラッグする
4. 説明の言葉 (`ja` か `en`) と、読んでよいフォルダを決めて保存する
5. 新しい会話で「**555 で LED を点滅させるブレッドボード図を描いて**」と頼む。図が出れば完了

画面の名前は、アプリの版で少し違うことがある。ドラッグで入らなければ、**詳細設定 (Advanced settings)** → **Install Extension…** からファイルを選ぶ。
古い版が入っていれば、同じ手順で入れ替わる。

### B. Claude Code に入れる

**1. 要る物を確かめる。** ターミナル (Windows はスタートメニューの「PowerShell」、WSL で使うなら WSL の中) で、次の 2 行を打つ。

```bash
node --version
claude --version
```

`node` が `v20` 以上で、`claude` も版の番号が出れば、次へ進む。出なければ、先に入れてターミナルを開き直す。

- `node`: [Node.js のダウンロード](https://nodejs.org/ja/download)
- `claude`: [Claude Code の入れ方](https://code.claude.com/docs/ja/setup)。Windows では `claude.exe` が入る

**2. 登録する。** 自分の OS のほうを 1 行だけ打つ。

Windows 11:

```bat
claude mcp add -s user tommie-fence -- cmd /c npx -y tommie-fence-mcp
```

Linux・WSL:

```bash
claude mcp add -s user tommie-fence -- npx -y tommie-fence-mcp
```

`-s user` は「どのフォルダで Claude Code を開いても使う」の意味。`npm install` は要らない。

**3. つながったかを確かめる。** `tommie-fence` の行に `Connected` と出ればよい。初回はダウンロードがあるので、だめなら少し待ってもう一度打つ。

```bash
claude mcp list
```

**4. 描かせる。** Claude Code を開き直して「**555 で LED を点滅させるブレッドボード図を描いて**」と頼む。

この版に固定するときは、`tommie-fence-mcp` を `tommie-fence-mcp@{{VER}}` と書く (npm に出るのは、この Release の数分後)。

### うまくいかないとき

| 出たこと | すること |
| --- | --- |
| `claude` が見つからない (`The term 'claude' is not recognized…`) | Claude Code が入っていないか、PATH が通っていない。入れたのに出るなら、下の「PATH を通す」 |
| `node` が見つからない | Node.js を入れて、ターミナルを開き直す |
| `tommie-fence` は登録済みと言われる (`already exists`) | そのまま使える。登録し直すなら、先に `claude mcp remove tommie-fence` |
| 図の画像が Claude に届かない | Claude Code が古いことがある。`claude update` で新しくする |
| Claude Desktop で `.mcpb` が断られる | 「プラグイン」の画面に置いている。**拡張機能の管理** の画面に置く |

**PATH を通す (Windows)。** `%USERPROFILE%\.local\bin` に `claude.exe` があるのを確かめてから、PowerShell で次を 1 回打つ。

```powershell
$bin = "$env:USERPROFILE\.local\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User").TrimEnd(";") + ";$bin", "User")
$env:Path += ";$bin"
```

### 入った版を確かめる

デスクトップ拡張なら、**拡張機能の管理** の画面の下のほうの **ローカル MCP サーバー** で `tommie-fence` を選び、**ログを表示** を押す。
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
