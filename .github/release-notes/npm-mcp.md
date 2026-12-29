<!-- markdownlint-disable-file MD041 -->

## AI に図を描かせる (MCP サーバーを入れる)

Claude などの AI に図を描かせるには、`{{PKG}}` とは別の「MCP サーバー」を入れる。

- **Claude Desktop (Windows 11):** コマンドは使わない。[ファイルを 1 つ入れる](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/README.ja.md#claude-desktop-に入れる)
- **Claude Code:** 下のコマンドを 1 行打つ。先に [Claude Code](https://code.claude.com/docs/ja/setup) (Windows では `claude.exe`) と
  [Node.js 20 以上](https://nodejs.org/ja/download)を入れておく

Windows 11 (PowerShell):

```bat
claude mcp add -s user tommie-fence -- cmd /c npx -y tommie-fence-mcp
```

Linux・WSL:

```bash
claude mcp add -s user tommie-fence -- npx -y tommie-fence-mcp
```

`claude mcp list` で `tommie-fence` が `Connected` と出れば、「555 で LED を点滅させるブレッドボード図を描いて」と頼める。
`claude` が見つからないと出たときは [うまくいかないとき](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/README.ja.md#うまくいかないとき)。
