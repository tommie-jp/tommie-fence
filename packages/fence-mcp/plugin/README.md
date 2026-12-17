# tommie-fence plugin

日本語: [README.ja.md](README.ja.md)

A Claude plugin that pairs the **tommie-fence MCP server (public version)** with a short skill that tells
Claude how to use it: read the guide, look at an example, look up parts, write, check, compare, draw.

- `.mcp.json` — connects to the public version (`https://fence-mcp.tommie.jp/mcp`). It sends the `access_key` setting as `Authorization: Bearer <key>`. The `server_url` setting changes the address
- `skills/tommie-fence/SKILL.md` — the workflow (written in Japanese; Claude answers in your language)

## Install (Claude Code)

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

There is no address to type (the notice `userConfig option not yet set` can be ignored; the public version is used).
To use another one, install with `--config server_url=<address>`.

**The public version needs an access key** (the maintainer hands them out, one per person). Give it when you install:

```sh
claude plugin install tommie-fence@tommie-fence --config access_key=<key>
```

Without a key every request gets `401`. A server on your own machine needs no key: leave `access_key` empty.

- English tool descriptions: `https://fence-mcp.tommie.jp/mcp?lang=en`
- A server on your own machine: start it as in "Public version" of [../README.md](../README.md) and use
  `http://127.0.0.1:8787/mcp`

## For the maintainer

To change the public address, edit `default` of `server_url` in `.claude-plugin/plugin.json`.

`version` is left out on purpose. With a version written, people who installed the plugin stay on it until
the version changes. Without one, every commit of the repository is offered as a new version.

```sh
claude plugin validate packages/fence-mcp/plugin   # from the root of the repository
```
