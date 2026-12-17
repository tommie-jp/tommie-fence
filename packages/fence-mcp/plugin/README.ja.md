# tommie-fence プラグイン

English: [README.md](README.md)

**tommie-fence の MCP サーバー (公開版)** と、その使い方を Claude に教える短いスキルを 1 つにまとめたプラグイン。

- `.mcp.json` — 公開版 (`https://fence-mcp.tommie.jp/mcp`) につなぐ。設定 `access_key` を `Authorization: Bearer <キー>` として送る。アドレスは設定 `server_url` で替えられる
- `skills/tommie-fence/SKILL.md` — 段取り (読む → 例を見る → 部品を引く → 書く → 確かめる → 突き合わせる → 図にする)

## 入れ方 (Claude Code)

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

アドレスは打たなくてよい (入れたときに `userConfig option not yet set` と出ても、既定の公開版につながる)。
替えたいときは `--config server_url=<アドレス>` を付けて入れる。

**公開版はアクセスキーが要る** (管理者が 1 人に 1 本ずつ配る)。入れるときに渡す。

```sh
claude plugin install tommie-fence@tommie-fence --config access_key=<キー>
```

キーが無いと、要求はすべて `401` になる。自分の機械のサーバーならキーは要らない (`access_key` は空のまま)。

- 道具の説明を英語にする: `https://fence-mcp.tommie.jp/mcp?lang=en`
- 自分の機械のサーバーで試す: [../README.ja.md](../README.ja.md) の「公開版」で起こして `http://127.0.0.1:8787/mcp`

## 配る側がすること

公開版のアドレスを変えるときは、`.claude-plugin/plugin.json` の `server_url` の `default` を直す。

`version` はわざと書いていない。書くと、その版を変えるまで、入れた人の手元が更新されない。書かなければ、
リポジトリのコミットごとに新しい版として配られる。

```sh
claude plugin validate packages/fence-mcp/plugin   # リポジトリの直下で
```
