# Compatibility

[English](compatibility.md) | [日本語](compatibility.ja.md)

> **Draft.** These promises start with version 1.0.0 of each package. During 0.x, the way you write things may change.

**A fence that draws in 1.x keeps drawing the same thing in every later 1.x.** Changes that would make you rewrite a fence wait
for 2.0.

## What is covered

The promises apply to packages at version 1.0 or later. **Packages at 0.x are experimental.** Even after the VS Code extension
reaches 1.0, the 0.x fences inside it may change.

| Covered from 1.0 | Still experimental |
| --- | --- |
| The VS Code extension | ` ```copper ` ` ```vna ` ` ```scope ` ` ```spectrum ` ` ```graph ` ` ```logic ` |
| ` ```circuit ` (except what the right column lists) | In circuit: the `kicad` part, the `spice:` key, and reading and writing KiCad schematics |
| ` ```bread ` | Part cards (`*.part.yaml`) |
| ` ```perf ` | `fence_simulate` in the MCP server |
| The MCP server | |

## What stays the same

- **Fence syntax:** fence names, keys, part names, how addresses are written, and the defaults for what you leave out
- **Connections:** the same fence gives the same netlist
- **CLI:** the names and arguments of `render` and `check`. `check` exits with a non-zero code if any line cannot be read
- **MCP:** the names of the tools and the arguments they take
- **Extension settings:** their names and meanings

## What may change

These can change within 1.x:

- How drawings look: colours, text positions, wire routes and sizes. We do not promise byte-identical SVGs or PNGs
- The wording of errors, notices and findings, and how many checks there are. In CI, use the exit code, not the text
- The API of the libraries in the `npm pack` tarballs, and `fence-kit`
- The oldest supported versions of VS Code and Node.js

## Exceptions

- **Bug fixes:** a drawing that disagrees with the documents, or a wrong netlist, is fixed within 1.x
- **Security fixes:** limits on input size, for example, may be added within 1.x

The changelog says what changes in both cases.

## When a spelling has to change

1. The new spelling is added in 1.x. The old one still draws
2. The old spelling gets a notice that shows the new one
3. The old spelling is removed in 2.0, and the changelog explains how to rewrite it

The version that made a drawing is printed at its bottom right. The CLI's `--version` shows it too.
