# tommie-fence プラグイン

English: [README.md](README.md)

**tommie-fence の MCP サーバー (公開版)** と、その使い方を Claude に教える短いスキルを 1 つにまとめたプラグイン。

- `.mcp.json` — プラグインを有効にするときに入れたアドレスのサーバーにつなぐ
- `skills/tommie-fence/SKILL.md` — 段取り (読む → 例を見る → 部品を引く → 書く → 確かめる → 突き合わせる → 図にする)

## 入れ方 (Claude Code)

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

聞かれるのはサーバーのアドレス (`/mcp` で終わる) だけ。道具の説明を英語にするなら `?lang=en` を足す。
自分の機械のサーバーで試すなら、[../README.ja.md](../README.ja.md) の「公開版」で起こして
`http://127.0.0.1:8787/mcp` を入れる。

## 配る側がすること

**公開版のアドレスが決まったら**、`.claude-plugin/plugin.json` の `server_url` に `"default": "https://…/mcp"` を
1 行足す。入れる人はアドレスを打たずに済む (プラグイン 1 つで試せる)。

`version` はわざと書いていない。書くと、その版を変えるまで、入れた人の手元が更新されない。書かなければ、
リポジトリのコミットごとに新しい版として配られる。

```sh
claude plugin validate packages/fence-mcp/plugin   # リポジトリの直下で
```
