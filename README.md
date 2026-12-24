# tommie-fence

[English](README.md) | [日本語](README.ja.md)

> **This project is currently an alpha release.** It mostly works, but the
> finer behaviour is still unstable. You can try it right away in the
> [playground](https://tommie-jp.github.io/tommie-fence/).

[![Write Markdown, get electronics diagrams](docs/images/social-card.png)](https://tommie-jp.github.io/tommie-fence/)

A family of Markdown fence languages that draw electronics, kept in one
monorepo: schematic, breadboard, perfboard, copper-clad board, the screen of a
vector network analyser (NanoVNA), the screen of an oscilloscope, the
screen of a spectrum analyser, the x-y graphs of a textbook, and the screen of
a logic analyser.

| Package | Fence | Draws |
| --- | --- | --- |
| circuit-fence | ` ```circuit ` | Schematics — parts placed by grid address, netlist derived |
| breadboard-fence | ` ```bread ` | Breadboard wiring diagrams — netlist derived from the strips inside the board |
| perfboard-fence | ` ```perf ` | Perfboard layouts — every hole independent, connections made only by wires |
| copper-fence | ` ```copper ` | Copper-clad board drawings — positions in millimetres, connections made by the copper itself, Z0 printed on every line |
| vna-fence | ` ```vna ` | The screen of a VNA (NanoVNA) — Log Mag, Smith chart, SWR, TDR, computed from an ideal model and overlaid with a measured Touchstone file |
| scope-fence | ` ```scope ` | The screen of an oscilloscope — waveforms, trigger, cursors, Measurements, computed from generator waves passed through operations (RC, clipping) and overlaid with a measured CSV (WaveForms) |
| spectrum-fence | ` ```spectrum ` | The screen of a spectrum analyser — FFT (Analog Discovery's Spectrum) or swept (tinySA), chosen by `device:`. Computed from generator waves through a window and an FFT, or through a receiver (RBW, attenuator, noise floor) |
| graph-fence | ` ```graph ` | Textbook x-y graphs — frequency responses (resonance curves, Bode plots) and characteristic curves, from expressions or the table's points, with log axes and a measured CSV plotted as circles. Not an instrument screen |
| logic-fence | ` ```logic ` | The screen of a logic analyser — lanes, buses with their values, a time axis, cursors, a checked trigger mark and UART decode (WaveForms / Analog Discovery 3). Computed from clocks, patterns and counters |

` ```bread ` and ` ```perf ` are the short spellings. The long ones
(` ```breadboard ` / ` ```perfboard `) draw just the same, so documents written
with them need no rewriting.

The languages are separate; the manners are shared: YAML-hosted fences,
positions written as addresses, and mistakes reported with Markdown line
numbers and the content of the offending line. (vna, scope, spectrum, graph and logic draw no board:
their "positions" are frequencies, times or axis values, and they have no netlist or
drag-to-edit map.)

## Try it without installing anything

**[Open the playground](https://tommie-jp.github.io/tommie-fence/)** — no
account, no sign-up. **Open a `.md`, edit the fences inside it, write the `.md`
back** — the same steps the extension takes, in a browser alone.
**All nine fences draw** — schematics included, drawn on the spot like the others.
**It opens on the map**: drag a part and the address in the fence is
rewritten, the same editor the extension carries. The `.md` text and the drawn
figure sit behind the "Markdown" button. It carries the 74 `.md`
files from each package's `examples/`, unchanged. Open your own file (button,
drop, or `?doc=`), edit it, and write it back.

**The editor does not stop when the YAML does.** A fence with a line it cannot
read still draws what it could read, and you can keep placing parts; the lines
it could not read stay exactly as you wrote them and are listed under the
drawing with their line numbers. An empty fence works too, and a `.md` with no
fence at all gets one written at the end the moment you place something. What
the editor refuses is what it cannot write: a hole off the board, two legs in
one hole, a body it cannot add a line to.

[![Open in Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1)

**For all nine for real, use Codespaces.** VS Code opens in the browser with
the extension installed and [examples/try-me.md](examples/try-me.md) in
front of you. Open the Markdown preview (`Ctrl+Shift+V`) and the fences turn
into drawings; you can also turn the `.md` tab itself into a drawing editor. A
GitHub account is needed (the free tier is 120 core-hours a month).

Fences are written in YAML; the essentials are in [Writing YAML](examples/yaml.md).

The extension comes from the `.vsix` on the releases page. **Nothing is
built from source there** — the demo shows a released version, not the tip of
main.

## Status

**This is the new home of circuit-fence and breadboard-fence.** The two
original repositories ([circuit-fence](https://github.com/tommie-jp/circuit-fence)
and [breadboard-fence](https://github.com/tommie-jp/breadboard-fence)) were
archived on 2026-09-01. Every commit came along, so
`git log packages/circuit-fence` reaches back to the first one.

**Releases come from here.** Version tags are prefixed with the package name
(`breadboard-fence-v0.4.0`, `circuit-fence-v0.3.1`). The archived repositories
keep their releases up to `v0.3.0`; everything after that is on the
[releases page](https://github.com/tommie-jp/tommie-fence/releases).
**The extension ships a `.vsix`, the nine libraries ship an `npm pack`
tarball**, each with `SHA256SUMS`. They are not on the npm registry, so an
app that wants one downloads the tarball and points at it with `file:`.

The packages build, test and package from the repository root through npm
workspaces.

```text
tommie-fence
├── packages/fence-kit          shared: newline normalisation, fence extraction, markup escaping
├── packages/part-card         reads part cards (*.part.yaml)
├── packages/part-index        full-text search over the official KiCad symbols
├── packages/kicad-symbols     bundled KiCad symbols (verbatim copies; CC-BY-SA 4.0)
├── packages/circuit-fence     library + CLI
├── packages/breadboard-fence  library + CLI
├── packages/perfboard-fence   library + CLI
├── packages/copper-fence      library + CLI
├── packages/vna-fence         library + CLI
├── packages/scope-fence       library + CLI
├── packages/spectrum-fence    library + CLI
├── packages/graph-fence       library + CLI
├── packages/logic-fence       library + CLI
├── packages/tommie-fence      the VS Code extension: all nine folded into one
├── packages/fence-mcp         MCP server: the nine for an AI (guide, examples, check, compare, parts, render)
└── packages/playground        one page that runs all nine in a browser
```

`fence-kit` only holds code that was **already duplicated** — nothing is put
there in advance. The packages that use it bundle its source with esbuild, so it
has no runtime dependency of its own. The only parts shipped on their own are
two entry points that run the drag-to-edit map outside VS Code
([packages/fence-kit](packages/fence-kit/README.md)).

A part that is not in the tables can be added without code by dropping in a **part card**
(`*.part.yaml`) ([packages/part-card](packages/part-card/README.md)).

## Documentation

Each package carries its own reference and a set of worked examples. The prose
is Japanese; the fences themselves are language-neutral. **[examples/](examples/README.md)
is the gallery** — every fence next to the drawing it produces. Every part the fences can draw is
one click away in the **[parts gallery](examples/parts-gallery.md)** (breadboard, perfboard, schematic).

[![RC low-pass](packages/circuit-fence/examples/out/01-rc-lowpass.png)](examples/README.md)

[![An LED and a resistor on a breadboard](packages/breadboard-fence/examples/out/01-led.png)](examples/README.md)

| Package | Reference | Cheatsheet | Examples |
| --- | --- | --- | --- |
| circuit-fence | [docs/01-syntax.md](packages/circuit-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/circuit-fence/docs/02-cheatsheet.md) | [examples/](packages/circuit-fence/examples/) — 15 circuits, 5 error cases |
| breadboard-fence | [docs/01-syntax.md](packages/breadboard-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/breadboard-fence/docs/02-cheatsheet.md) | [examples/](packages/breadboard-fence/examples/) — 13 circuits, 2 error cases |
| perfboard-fence | [docs/01-syntax.md](packages/perfboard-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/perfboard-fence/docs/02-cheatsheet.md) | [examples/](packages/perfboard-fence/examples/) — 17 examples, 1 error case |
| copper-fence | [docs/01-syntax.md](packages/copper-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/copper-fence/docs/02-cheatsheet.md) | [examples/](packages/copper-fence/examples/) — 9 fixtures, 1 error case |
| vna-fence | [docs/01-syntax.md](packages/vna-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/vna-fence/docs/02-cheatsheet.md) | [examples/](packages/vna-fence/examples/) — 5 measurements, 1 error case |
| scope-fence | [docs/01-syntax.md](packages/scope-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/scope-fence/docs/02-cheatsheet.md) | [examples/](packages/scope-fence/examples/) — 5 screens, 1 error case |
| spectrum-fence | [docs/01-syntax.md](packages/spectrum-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/spectrum-fence/docs/02-cheatsheet.md) | [examples/](packages/spectrum-fence/examples/) — 6 screens, 1 error case |
| graph-fence | [docs/01-syntax.md](packages/graph-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/graph-fence/docs/02-cheatsheet.md) | [examples/](packages/graph-fence/examples/) — 7 graphs, 1 error case |
| logic-fence | [docs/01-syntax.md](packages/logic-fence/docs/01-syntax.md) | [docs/02-cheatsheet.md](packages/logic-fence/docs/02-cheatsheet.md) | [examples/](packages/logic-fence/examples/) — 5 screens, 1 error case |

Every example is followed by the drawing it produces (`examples/out/`), so the
files read as documentation in the Markdown preview. Rebuild them with
`npm run examples --workspace=<package>`.

Which OSes and hosts (CLI, VS Code extension, playground, MCP server) have been tested, and how
Japanese text is supported, is listed in [docs/tested-environments.ja.md](docs/tested-environments.ja.md) (Japanese).

How well AIs draw with the MCP server, scored figure by figure, is in the
**[MCP benchmark](packages/fence-mcp/benchmark/README.ja.md)** (Japanese); the figures they drew are in the
[list of results](packages/fence-mcp/benchmark/reports/README.md) (Japanese).

## Development

How it works (package layout, how one drawing is made, how the extension wires
the fences together) is in [docs/architecture.ja.md](docs/architecture.ja.md),
with PlantUML diagrams (in Japanese).

One `npm install` at the root covers every package, and there is a single
lockfile.

```bash
npm install
npm run check                                # typecheck + tests, all packages
npm run check --workspace=circuit-fence      # just one
npm run examples --workspace=circuit-fence   # rebuild the drawings
npm run build --workspace=playground         # build the try-it page into dist/
./doBuild.sh                                 # build the .vsix, reinstall into VS Code
./doVersion.sh circuit-fence minor           # bump the version
```

**Do not call `vsce` directly.** Workspaces hoist dependencies to the root
`node_modules`, and `vsce package` then walks outside the package and picks up
the same file by two routes, refusing to pack. `doBuild.sh` copies the package
out and installs it on its own first, which is why it is the only supported way
to build a `.vsix`.

The `Makefile` holds the steps; `doBuild.sh` only translates its arguments into
make goals. **Packages you have not touched are not rebuilt.** You can call make
directly:

```bash
make                  # build the .vsix (if it changed)
make install          # the above, plus reinstalling into VS Code
make tommie-fence     # the extension only
make CHECK=0 install  # skip the typecheck and the tests
make clean            # drop the rebuild marks, the staging area, the .vsix files
make help             # list the goals
```

## License

MIT

**`packages/kicad-symbols` is the one exception**: it holds verbatim copies of selected symbols from the
[KiCad Symbol Libraries](https://gitlab.com/kicad/libraries/kicad-symbols), licensed under CC-BY-SA 4.0 with the KiCad
library exception. The circuit fence's `kicad` part uses them, and they are bundled into the extension, the CLI, the MCP
server and the playground. Source and attribution: [packages/kicad-symbols/NOTICE.md](packages/kicad-symbols/NOTICE.md).
Under the KiCad exception, drawings rendered from these symbols are not required to carry that license.

Raspberry Pi is a trademark of Raspberry Pi Ltd. The Debug Probe and Pico drawings depict function only and do not reproduce the logo.
