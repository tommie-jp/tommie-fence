# Security

[English](SECURITY.md) | [日本語](SECURITY.ja.md)

## Reporting a vulnerability

**Please do not open a public issue. Use GitHub's [private report form](https://github.com/tommie-jp/tommie-fence/security/advisories/new).**
Japanese and English are both fine. These details help us confirm the problem quickly:

- What you were using (VS Code extension, CLI, MCP server or playground) and its version
- Steps to reproduce it, with the smallest fence or file that shows the problem
- What an attacker could do with it

This is a one-person project, so we cannot promise a deadline for a reply or a fix. Fixes are described in the changelog and
the release that contains them.

## Supported versions

Only **the latest release** gets fixes. They are not backported, so please update.

## What is in scope

Problems triggered by opening Markdown, YAML, part cards, KiCad files or measurement data written by someone else, such as:

- A script runs in a drawing, the preview, the editor or the playground
- A file that should be out of reach is read, or a file that is not the output is written
- A small input hangs or crashes the app or the server for a long time
- On the public MCP server, authentication is bypassed, or another person's drawings or keys can be seen

Please do not load-test the public MCP server. Use a server you run yourself.

A wrong drawing, or a fence that will not draw, is not a security problem. Please open
[an ordinary issue](https://github.com/tommie-jp/tommie-fence/issues/new/choose) for those.
