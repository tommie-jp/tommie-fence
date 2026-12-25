<!-- markdownlint-disable-file MD041 -->

## AI に図を描かせる (MCP サーバーを npm から入れる)

Claude Code などの AI に図を描かせるときは、MCP サーバーを使う。`{{PKG}}` とは別のパッケージで、
npm の [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) にある。Node.js 20 以上が要る。
`npm install` は要らない。登録しておくと、アプリが `npx` でサーバーを取ってきて起こす。

**Claude Code (Linux・WSL)**:

```bash
claude mcp add tommie-fence -- npx -y tommie-fence-mcp
```

**Claude Code (Windows 11)** — PowerShell かコマンドプロンプトで打つ:

```bat
claude mcp add tommie-fence -- cmd /c npx -y tommie-fence-mcp
```

MCP サーバーの版は、この Release の版とは別に付く。ほかのアプリでの入れ方は
[README の「MCP サーバーを入れる」](https://github.com/tommie-jp/tommie-fence/blob/{{TAG}}/README.ja.md#mcp-サーバーを入れる)。
