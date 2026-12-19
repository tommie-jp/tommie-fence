# Circuit Fence

[English](README.md) | [日本語](README.ja.md)

A VS Code extension that renders ` ```circuit ` fences (YAML) in Markdown
as circuit diagrams.

```yaml
parts:
  IN:  port 1,1
  R1:  resistor 1,1 2,1 10k
  C1:  capacitor 2,1 2,2 100n
  OUT: port 3,1
  G1:  ground 2,2
wires:
  - 2,1 -- 3,1
```

![RC low-pass](examples/out/01-rc-lowpass.png)

No coordinate arithmetic, no `\coordinate`, no `\node[circ]`.
Junction dots appear on their own.

## Why it exists

Drawing circuits from text is a solved problem
(CircuiTikZ / Schemdraw / Lcapy). This extension competes on two points only.

1. **Positions are written directly as addresses** — write
   `R1: resistor 1,1 3,1 10k` and that is where it goes. No constraint graph,
   no dummy nodes for layout. Fixing the diagram doesn't move the node names
   in the netlist.
2. **Mistakes come back as line numbers and line content** — the parts that
   parsed are drawn, and the lines that failed are listed under the diagram
   with their Markdown line numbers, **the content of that line**, and **a mark
   under the spelling that could not be read**. The preview replaces the fence
   with the drawing, so a number alone leaves nothing to check it against.
   This is what pays off when an LLM writes the fence and corrects itself.

   ```text
     circuit: 4 行目: 種類 resistr は知りません (resistor のことですか?)
         R1: resistr 1,1 3,1 10k
             ^^^^^^^
   ```

If you need circuit analysis (transfer functions, transient response), use
[Lcapy](https://lcapy.readthedocs.io/). We don't compete there.

## Usage

Open a Markdown file and show the preview (`Ctrl+Shift+V`).
The syntax is in [docs/01-syntax.md](docs/01-syntax.md) (Japanese), and a
one-screen cheatsheet in [docs/02-cheatsheet.md](docs/02-cheatsheet.md)
(Japanese) — hand that single page to an LLM when you have it write the fence.

While you are laying things out, `style: grid: on` marks every address a part
can sit on with a dot. Rows are numbered down the left and columns across the
top, the same numbers as an address `x,y` (column,row).

![Grid](examples/out/10-grid.png)

Colors follow the editor by default (readable under both light and dark
themes). `style: theme:` pins them to `light` / `dark` / `mono` instead.

`notes:` overlays marks and text on the diagram. There are five: circle a part
(`circle`), frame a corner of the diagram (`box`), draw a pointer (`arrow`),
rule a line or a divider (`line`), and write a caption at any address
(`text`). **Note text and part values render Japanese even in the preview** —
the text is never handed to the fence's TeX; it is laid into the finished drawing. Size (five steps from tiny to
huge), alignment, and bold are all selectable.

`- source <address>` **lays the fence's own text into the diagram**. The
preview replaces the fence with the picture, so the YAML you wrote is off
screen; this puts it back, side by side with the result.

![Notes](examples/out/12-notes-1.png)

A textbook schematic settles less about symbols than about which current is
called i and which end counts as +. Append `i=<label>` or `v=<label>` to a
two-terminal part's line to get the current arrow and the voltage signs
(`R: resistor 2,2 3,2 i=i`). **The direction is measured from the address
written first**; to reverse it, swap the addresses or write `i<=`. To give a
part a drawn label separate from its ID, write `l=<label>`
(`l=$\dot{E}$` puts the phasor dot on).

![Current arrows and voltage signs](examples/out/15-arrows-1.png)

Multi-terminal parts and `ground` can be turned: write `r90`, `r180` or `r270`
(clockwise) and `mirror` (left to right) after the address (`Q1: npn 5,3 r90`).
There is no word for a vertical flip — write `mirror` and `r180` together.
**Pins turn with the symbol**, so a wire that names one (`Q1.B`) needs no
edit. Two-terminal parts carry no such word: **the order of their two
addresses is the direction**.

![Turning a symbol](examples/out/16-orientation-1.png)

When several places point at the same node, naming the address under `points:`
makes moving it a one-line edit (write `vin: 1,1` and `vin` works anywhere an
address does). To sit between two grid points, write a decimal (`1.5,1` sits
half a cell to the right of `1,1`, `1,1.5` half a cell below it).

Diagrams are drawn straight as SVG, so there is no LaTeX to install and they
appear as you type. Only a diagram with something the drawer cannot draw yet
(european or jis voltage arrows and the like) goes to TeX (WASM): it takes about
a second, and a "drawing the diagram…" placeholder stands in until it lands.
Finished diagrams are remembered, so you don't wait the second time.

### From the command line

```bash
node dist/cli.cjs render examples --out examples/out
```

Writes a `.tex` and an `.svg` per diagram. The `.tex` goes straight to LaTeX.
The netlist goes to stdout.

When you don't need the picture, `check` prints just the unreadable lines and
the netlist. It skips the one-second-per-diagram rendering, which is what you
want while writing and in CI.

```bash
node dist/cli.cjs check examples
```

For diagrams that go into a LaTeX document, or that need units typeset by siunitx,
`--emit-tex` writes a `.tex` for your local xelatex.

```bash
node dist/cli.cjs render notes.md --emit-tex --out tex
xelatex -output-directory tex tex/notes.tex
```

It differs from the preview in exactly three ways: text is set by TeX's
own fonts, units are typeset by siunitx, and the op-amp
becomes the real symbol. Addresses and wires are identical, so you can settle
the layout in the preview and then emit. Details in
[docs/01-syntax.md](docs/01-syntax.md) (Japanese).

The text of a drawing (part values, IDs, notes) goes into the SVG as Unicode text, so a written `.svg` opens as it is.
Only the text inside symbols (DIP pin numbers, the `−` of a voltage) is drawn with TeX fonts; if those turn into other
characters outside the preview (a browser, GitHub), add `--embed-fonts` (it embeds the TeX fonts; each drawing grows by about 150 KB).

```bash
node dist/cli.cjs render notes.md --embed-fonts --out out
```

`--version` prints the version of the toolchain.

```bash
node dist/cli.cjs --version
```

The version is also stamped at the bottom right of every diagram; write
`style: stamp: off` to leave it out. **Don't write the text yourself** — the
toolchain fills the number in, so the stamp is renewed whenever you update.
Even an unstamped diagram always carries the version on
the root of the `.svg`, as `data-circuit-fence`.

### From your own code (`circuit-fence/core`)

The core (YAML → validation → circuitikz TeX) stays a synchronous pure
function and loads as a library. Use it when you are feeding the output into
your own rendering queue on a server.

```js
import { compileCircuit, VERSION } from 'circuit-fence/core'

const { tex, errors } = compileCircuit(source)
// Hand tex to node-tikzjax and you get SVG (the path the CLI takes).
// errors carry line numbers. The rendering engine is not part of this entry point
```

It is not published to the npm registry, so hand consumers a tarball. A
tarball per version, with `SHA256SUMS`, is on the [releases page](https://github.com/tommie-jp/tommie-fence/releases).

```bash
npm pack   # builds, emits the type definitions, and makes circuit-fence-<version>.tgz
```

## Moving parts and nodes

Parts and nodes can be moved to another address while you look at the drawing.
Because the fence **writes positions as grid addresses**, moving something comes
down to swapping the address spelling inside a line.

- **circuit Editor** — pick it from the editor picker at the top of a `.md` tab
  (`Text Editor ▾`, or `View: Reopen Editor With...`) and the tab itself becomes
  the map. **The interaction follows KiCad and is the same in all three
  fences** — keys act on what is under the cursor: `M` lifts a part and a click
  puts it down (dragging works too), `A` places a part, `W` draws a wire, `R` /
  `X` turn and flip, `Esc` backs out. Tools sit in a column on the right,
  properties on the left, a status row at the bottom. See fence-kit's
  [docs/01-図を掴んで動かす.md](../fence-kit/docs/01-図を掴んで動かす.md).
  When the document holds several fences, a list at the top picks one. The grid
  draws **part shapes and wires** (the drawing stays the authority on symbols;
  the map is a likeness for seeing what sits where). Open the same document
  beside it as a text editor or Markdown preview: edits show up at once, and
  the map and the editor **point at each other** — what you select lights up
  where it is written, and what the cursor sits on lights up on the map
- `Circuit Fence: 図を掴んで動かす (マップ)` — opens the same map in a panel beside the editor
- `Circuit Fence: 部品を動かす` — pick a part, type the address to move it to
- `Circuit Fence: 節点を動かす` — pick a node, type the address to move it to

**What you grab decides what the move means.** A part moves on its own and the
connections change with it; a node takes everything written at that crossing, so
the connections are kept. When `points:` has named the node, the rewrite is
usually **that one line** (bare spellings of the same address come along too).

**Nothing stops you before the move.** It compares the netlist before and after
and lists the connections the move broke and the ones it made **after** applying
it. Undo with `Ctrl+Z` or the map's own button (when the tab itself is the map,
VS Code's undo applies as usual; the side panel keeps its own history, because
VS Code's undo cannot reach the editor while the panel has focus). Your
comments and formatting survive: only the address spelling is replaced. The
drawing catches up a few seconds after the edit.

**Edit fields.** Selecting a part (or pressing `E`) opens a form on the left
(name, type, value, label). It applies on `Enter` or when the field loses focus, and renaming
carries the wires that point at its pins and the notes that point at it.

**Place parts.** `A` opens a chooser over the canvas; pick a type and a ghost
follows the cursor. Set its orientation with `R` / `X` and **place it with one
click** (a two-terminal part spans two cells to the right; drag to choose the
span). The same type stays on the cursor until `Esc`. Ids are numbered per
prefix from the smallest unused number (`R1`, then `R2`); `port` / `vcc` /
`vee`, whose id is drawn as a net name, get a default name (`IN` / `VCC` /
`VEE`) to be fixed in the form. Search by type name, short form or Japanese name.

**Draw wires.** `W`, click one crossing, click another (or drag) and a line is
added to `wires:` (hold `Shift` on the second click to bend sideways first).

**Delete or turn.** With the cursor on a part, `Delete` removes, `R` turns a
quarter clockwise and `X` flips (a selected part takes precedence). Removal takes whole lines: deleting
a part takes the wires that point at its pins with it, and the band says how
many. **What gets rewritten depends on what you grabbed** — a two-terminal part
has its far end moved (the order of its two addresses *is* its orientation),
while a multi-terminal part or `ground` has its orientation word (`r90`,
`mirror`) rewritten. Symbols that carry no orientation (`port`, `vcc`, `vee`)
are refused with the reason.

**What could not be read is listed under the map.** Clicking a row lights up
that line in the editor (opening one beside the map if none is showing the
document), and the parts and wires written on an unreadable line
turn red on the map as well. The band under the drawing shows only in the
preview, which is usually hidden while you drag.

More in [docs/03-部品と節点を動かす.md](docs/03-部品と節点を動かす.md) (Japanese).

## Development

This package lives in a monorepo, so **run the commands from the repository
root** (one `npm install` covers every package).

```bash
npm install
npm run check --workspace=circuit-fence      # typecheck + tests
npm run examples --workspace=circuit-fence   # rebuild the diagrams under examples (commit the output too)
./doBuild.sh                                 # build the extension (tommie-fence, which bundles this core) and reinstall it into VS Code
./doVersion.sh circuit-fence minor           # bump the version (package.json and its copy together)
```

Design commitments and working rules are in [CLAUDE.md](CLAUDE.md) (Japanese).

## Status

Phase 3. 112 parts in all (5 one-terminal symbols, 48 two-terminal parts,
59 multi-terminal parts, USB connectors among them), plus off-board devices
(the `type: device` map form). Done so far: `--` / `-|` / `|-` wires, pin
references (`U1.out`), junction dots, T connections, overlap detection,
`points:` (names for addresses), addresses between grid points (`1.5,1`),
orientation for multi-terminal parts and `ground` (`r90` / `r180` / `r270` /
`mirror`), `l=` (the drawn label) and `i=` / `v=` (current arrows and voltage signs) on
two-terminal parts, `title:` (a title above the diagram), `style:` (grid
display, theme, size, version stamp), `notes:` (marks, frames, pointers,
lines, text, and dumping the fence source), and `.tex` output via
`--emit-tex`.

![Non-inverting amplifier](examples/out/04-non-inverting-amp.png)
