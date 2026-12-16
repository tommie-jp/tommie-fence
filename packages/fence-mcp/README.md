# fence-mcp

Hands the nine tommie-fence fences to an AI as an **MCP (Model Context Protocol) server**.
Japanese: [README.ja.md](README.ja.md).

An AI asked to write a fence guesses the syntax. This server gives it six tools so that it
**reads the guide before writing, checks its own work after writing, and looks at the picture**.
Every tool is read-only; none of them changes a file.

| Tool | What it does |
| --- | --- |
| `fence_guide` | Returns the writing guide (cheat sheet, syntax reference) section by section |
| `fence_examples` | Looks up examples that are known to pass the checks, or searches them for a word |
| `fence_check` | Returns the netlist, readings, lines that could not be read, notices and ERC findings |
| `fence_compare` | Compares the netlists of figures that draw the same circuit (schematic, breadboard, perfboard) |
| `fence_parts` | Looks up, by model number or word, the parts whose pins get names from a model number |
| `fence_render` | Checks, then draws: a PNG image or the SVG as text |

The text of `fence_check` is the same as each fence's CLI `check` (a test compares standard
output, standard error and the exit status over all 107 examples and the error examples).

`fence_check` adds two things after that text (the CLI has neither).

- **Pins on a breadboard figure that connect to nothing.** Pins whose strip of holes holds no other
  part and no wire are listed. Whether such a pin was forgotten or is simply unused cannot be told
  from the figure, so they are not counted as notices — they are listed as a fact
- **Layout faults, with `layout: true`.** Overlapping parts, wires through a part, wires crossing,
  colliding captions (the same checks as fence-check; circuit / breadboard / perfboard only)

## Comparing figures (`fence_compare`)

Given one Markdown document, figures **with the same title** are paired (a leading `回路図03` / `図03`
is dropped before comparing) and their netlists are compared with the schematic as the base. A missing
wire, a wire to the wrong pin and a short come back as pairs of pins that do not match.

- Figures with different titles are not paired (two different circuits would be reported as
  differences). Pick them with `figures` (which figure, counted from 1) and `base`
- Only pins present in both figures are compared. Parts in one figure only (power symbols, labels,
  off-board devices) are named and left out
- A part named differently in each figure (`U1` and `MCU`) or pins named differently (`Vout` and `3`)
  are named and left out. Write `"U1=MCU"` or `"U1.Vout=U1.3"` in `same` (the base name on the left)
  to compare them
- It says the figures are the same circuit only when nothing was left out. Otherwise it says that what
  was compared agrees, and lists what was left out

On the command line `fence-check compare` does the same ([fence-check](../fence-check/README.md)).

## Local use (stdio)

Needs Node.js 20 or later. The package is not on npm, so bundle it from the repository.

```sh
npm ci
npm run build --workspace=fence-mcp
```

Register the resulting `packages/fence-mcp/dist/server.cjs` with an MCP client.

Claude Code:

```sh
claude mcp add tommie-fence -- node /path/to/tommie-fence/packages/fence-mcp/dist/server.cjs
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "tommie-fence": {
      "command": "node",
      "args": ["/path/to/tommie-fence/packages/fence-mcp/dist/server.cjs"]
    }
  }
}
```

`node-tikzjax` (TeX) and `sharp` (PNG) in `node_modules` are not bundled. Copying `dist/`
alone somewhere else will not run, so point at it inside the repository.

## Input

`fence_check` and `fence_render` take the document in exactly one of these ways
(`fence_compare` reads two or more figures, so `markdown` or `path`).

- `markdown` — one Markdown document with fences. All nine kinds are read
- `kind` and `source` — the body of one fence (YAML)
- `path` — a local file (`.md` or `.yaml`). The neighbouring `data:` files and part cards
  (`*.part.yaml`) are found the same way the CLI finds them. **Local server only**

For fences that read a neighbouring file through `data:` (vna, scope, spectrum, graph), pass
the names and contents in `files`.

**Part cards** (`*.part.yaml`), which give pin names to models the tables do not have, are passed as
names and contents in `cards` (circuit / breadboard / perfboard). With `path` the neighbouring cards
are found the way the CLI finds them, so `cards` is not written. Passing `cards` to `fence_parts`
looks up the parts on those cards too.

`kind` is one of `circuit` `breadboard` `perfboard` `copper` `vna` `scope` `spectrum`
`graph` `logic`, or the short fence spellings `bread` `perf`.

## Limits

The amount one call can hold is capped ([src/core/limits.ts](src/core/limits.ts)).

- 400,000 characters per Markdown document, 100,000 per fence, 100 figures read
- 8 `files` (1 MB each), 50 `cards`, 50 `same` entries
- `fence_parts` returns every column for up to 8 parts. With more hits it lists names only, up to 60
- At most 4 figures returned per call. Draw a long document one figure at a time with `figure`
- PNGs are baked at a scale that keeps the longer side within 1568 px. SVG as text up to 120,000 characters
- A long guide returns its table of contents. Pick a section with `section`
- A check result is cut at 60 entries per kind of finding per figure (unreadable places, notices,
  ERC, readings), 30,000 characters per figure and 120,000 characters overall. When it is cut, it
  says so and gives the original count (an input repeating one mistake over tens of thousands of
  lines produces a result many times its own size). The summary line keeps the real counts

A schematic (circuit) runs TeX, which takes 2–3 seconds per figure. The same TeX is cached and reused.

## Text in PNGs

PNGs are baked with sharp. So that schematic text comes out in the TeX fonts (shipped inside
`node-tikzjax`), the server writes a fontconfig file to a temporary folder at start-up. Japanese
text uses whatever font the machine has (Noto Sans CJK JP if present). If `FONTCONFIG_FILE` is
already set, it is used as is.

**Verified on Linux only.** On macOS and Windows the text of a schematic PNG may fall back to a
default font (the shapes and the netlist do not change).

## Layout

```text
src/core/    pure functions that do not know the SDK (check, render, guide and example lookup)
src/host/    the parts that touch files, TeX and PNG
src/tools.ts the tool table (names, arguments, descriptions)
src/server.ts registers the table with the MCP SDK
src/stdio.ts the local entry point
```

To add an entry point (HTTP, for instance), pass a host to `createServer` and connect it to your
transport. Without `local`, the tools have no `path` argument.

```sh
npm run check --workspace=fence-mcp   # typecheck and tests (including one that starts the bundled server and talks to it)
```
