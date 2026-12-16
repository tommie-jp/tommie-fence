# tommie-fence plugin

日本語: [README.ja.md](README.ja.md)

A Claude plugin that pairs the **tommie-fence MCP server (public version)** with a short skill that tells
Claude how to use it: read the guide, look at an example, look up parts, write, check, compare, draw.

- `.mcp.json` — connects to the server address you enter when you enable the plugin
- `skills/tommie-fence/SKILL.md` — the workflow (written in Japanese; Claude answers in your language)

## Install (Claude Code)

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

You are asked for the server address (it ends in `/mcp`). Add `?lang=en` to get English tool descriptions.
To try it against a server on your own machine, see "Public version" in [../README.md](../README.md) and
enter `http://127.0.0.1:8787/mcp`.

## For the maintainer

**Once the public address is decided**, add one line, `"default": "https://…/mcp"`, to `server_url` in
`.claude-plugin/plugin.json`. Nobody has to type the address then (one plugin is enough to try it).

`version` is left out on purpose. With a version written, people who installed the plugin stay on it until
the version changes. Without one, every commit of the repository is offered as a new version.

```sh
claude plugin validate packages/fence-mcp/plugin   # from the root of the repository
```
