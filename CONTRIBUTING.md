# Contributing

[English](CONTRIBUTING.md) | [日本語](CONTRIBUTING.ja.md)

Bug reports and suggestions for parts or syntax are welcome, in Japanese or English.

## Reporting a bug

Open an [issue](https://github.com/tommie-jp/tommie-fence/issues/new/choose) with **the whole fence** and the version, which is
printed at the bottom right of the drawing. A picture of the drawing is not enough to reproduce a bug.

Do not report vulnerabilities in an issue. Follow [Security](SECURITY.md) instead.

## Suggesting a change

- **Typos and small fixes:** send a pull request straight away
- **Syntax, parts and new features:** open an issue first. Syntax is hard to change once it has shipped, so we settle how it is
  written before building it ([Compatibility](docs/compatibility.md))
- **You only need one more part:** a [part card](packages/part-card/README.md) adds it on your side without any code

When you add a part, say in the pull request where the pin order comes from, such as the manufacturer's datasheet.

## Running it locally

You need Node.js 20 or later, on Linux or Windows 11.

```bash
git clone https://github.com/tommie-jp/tommie-fence.git
cd tommie-fence
npm ci
npm run check --workspace=circuit-fence      # typecheck and test the package you touched
npm run examples --workspace=circuit-fence   # rebuild the examples if drawings change
npm run check                                # everything, before you send it
```

Making PNGs on Linux needs a Japanese font (`fonts-noto-cjk` on Ubuntu).
Building the `.vsix` is covered in [Building and testing](README.md#building-and-testing), and how the packages fit together in
[the architecture notes](docs/architecture.ja.md) (Japanese).

## Before you send a pull request

- [ ] There is a test for the fix or the new behaviour
- [ ] `npm run check` passes
- [ ] If drawings change, the rebuilt example SVGs are included
- [ ] Changes users can see are listed under `[Unreleased]` in that package's `CHANGELOG.md`
- [ ] If the syntax changed, the fence's `docs/01-syntax.md` and `docs/02-cheatsheet.md` are updated

Changelogs and syntax documents are in Japanese. If you do not write Japanese, write them in English and we will translate.

Commit titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), as in `fix(circuit): …`.
History stays a straight line, so if main has moved on, rebase instead of merging.
Please leave version numbers alone. They are raised at release time.

## License

Your changes are published under the same [MIT](LICENSE) license as this repository.
The symbols in `packages/kicad-symbols` are verbatim copies of the official KiCad library, so we cannot accept edits to them.
