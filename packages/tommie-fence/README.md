# tommie-fence

Write text in Markdown, get electronics diagrams. Nine kinds of fence draw
**schematics**, **breadboard and perfboard wiring**, **instrument screens** and
more in the Markdown preview. For the schematic and the boards, an editor lets
you drag the parts while the fence text stays the source of truth.

> **Beta.** It is ready to use, but the syntax may still change before 1.0
> ([compatibility](https://github.com/tommie-jp/tommie-fence/blob/main/docs/compatibility.md)).
> 日本語の説明は [README.ja.md](https://github.com/tommie-jp/tommie-fence/blob/main/README.ja.md) にあります。

![An RC low-pass, drawn from a circuit fence](https://raw.githubusercontent.com/tommie-jp/tommie-fence/main/packages/circuit-fence/examples/out/01-rc-lowpass.png)

![An LED and a resistor on a breadboard, drawn from a breadboard fence](https://raw.githubusercontent.com/tommie-jp/tommie-fence/main/packages/breadboard-fence/examples/out/01-led.png)

## What it does

| Fence | Draws |
| --- | --- |
| ` ```circuit ` | Schematics — parts placed by grid address, netlist derived |
| ` ```bread ` | Breadboard wiring — the strips inside the board make the nets |
| ` ```perf ` | Perfboard layouts — every hole independent, only wires connect |
| ` ```copper ` (experimental) | Copper-clad boards — dimensions in mm, with the line impedance Z0 |
| ` ```vna ` (experimental) | VNA (NanoVNA) screens — Log Mag, Smith chart, SWR, TDR |
| ` ```scope ` (experimental) | Oscilloscope screens — waveforms, trigger, cursors, measurements |
| ` ```spectrum ` (experimental) | Spectrum screens — FFT (Analog Discovery) and swept (tinySA) |
| ` ```graph ` (experimental) | Textbook x-y graphs — resonance curves, Bode plots, characteristic curves |
| ` ```logic ` (experimental) | Logic analyser screens — lanes, buses, cursors, trigger, UART decoding |

Fences marked "experimental" may change how they are written even after 1.0
([compatibility](https://github.com/tommie-jp/tommie-fence/blob/main/docs/compatibility.md)). So may importing and exporting KiCad schematics.

The long spellings ` ```breadboard ` and ` ```perfboard ` keep working as aliases.

- **Preview.** Open the Markdown preview (`Ctrl+Shift+V`) and each fence turns
  into its drawing. A line it cannot read is listed under the drawing with its
  line number and the line itself.
- **Fence Editor.** Drag a part, a wire end or a note, and the address in the
  fence is rewritten. Click the circuit-board button at the top right of a
  `.md` tab that has a fence, or reopen the tab with **Reopen Editor With… →
  Fence Editor**. It works on `circuit`, `bread`, `perf` and `copper`; the
  other five have no parts to drag.
- **Measured data.** `vna`, `scope`, `spectrum` and `graph` can overlay a
  Touchstone or CSV file that sits next to the `.md` (desktop only).
- **Problems.** Lines a fence cannot read get a squiggle and a row in the
  Problems panel (`Ctrl+Shift+M`).
- **Snippets.** On an empty line type `circuit`, `bread`, `perf`, `copper`,
  `vna`, `scope`, `spectrum`, `graph` or `logic` and press `Ctrl+Space` for a fence that draws right away.

## Install

Requires VS Code 1.90 or later. The extension is not on the Marketplace yet.
Download the `.vsix` from the
[releases page](https://github.com/tommie-jp/tommie-fence/releases) (tags
`tommie-fence-v…`, with `SHA256SUMS`) and install it:

```bash
code --install-extension tommie-fence-<version>.vsix
```

If you had the earlier single-fence extensions, remove them first — otherwise
every drawing appears twice:

```bash
code --uninstall-extension tommie.circuit-fence
code --uninstall-extension tommie.breadboard-fence
code --uninstall-extension tommie.perfboard-fence
```

To try it without installing anything, use the
[playground](https://tommie-jp.github.io/tommie-fence/) (all nine fences in a
browser) or open the repository in
[Codespaces](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1).

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `tommieFence.problems.erc` | `false` | Also list ERC findings (places that would not work as built) in the Problems panel. Off by default: a board still being wired reports every unconnected leg. The Fence Editor shows them behind its **検査** (check) button either way. |
| `tommieFence.preview.imageAfterFence` | `collapse` | What the preview does with an image right after a fence, usually a copy of the same figure for GitHub: fold it (`collapse`), leave it out (`hide`) or show it (`show`). |
| `tommieFence.map.noteFrame` | `false` | Draw a frame around `notes: text` in the Fence Editor. |

The command titles and messages follow VS Code's display language (English or
Japanese). The fences' own messages are in Japanese.

## Learn the fences

- [circuit syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/circuit-fence/docs/01-syntax.md)
- [breadboard syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/breadboard-fence/docs/01-syntax.md)
- [perfboard syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/perfboard-fence/docs/01-syntax.md)
- [copper syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/copper-fence/docs/01-syntax.md)
- [vna syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/vna-fence/docs/01-syntax.md)
- [scope syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/scope-fence/docs/01-syntax.md)
- [spectrum syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/spectrum-fence/docs/01-syntax.md)
- [graph syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/graph-fence/docs/01-syntax.md)
- [logic syntax](https://github.com/tommie-jp/tommie-fence/blob/main/packages/logic-fence/docs/01-syntax.md)
- [examples](https://github.com/tommie-jp/tommie-fence/blob/main/examples/README.md) — every fence next to the drawing it produces
- [Compatibility](https://github.com/tommie-jp/tommie-fence/blob/main/docs/compatibility.md) — what will stay the same from 1.0
- [CHANGELOG](CHANGELOG.md)

The syntax documents and the changelog are in Japanese.

Found a problem? [Open an issue](https://github.com/tommie-jp/tommie-fence/issues/new/choose).

## Development

This package is only the entry point: the drawing is done by the nine core
packages of the monorepo (`circuit-fence`, `breadboard-fence` and so on). Build and reinstall from the repository root:

```bash
./doBuild.sh           # build the .vsix and reinstall it (removes the old three first)
```

Do not call `vsce` directly — the workspaces layout makes it pick up the same
files twice. `scripts/vsix.sh` copies the package into a staging area first.

## Third-party data

The `kicad` part of the circuit fence draws symbols from the
[KiCad Symbol Libraries](https://gitlab.com/kicad/libraries/kicad-symbols). Verbatim copies of the selected symbols are
bundled; they are licensed under CC-BY-SA 4.0 with the KiCad library exception
([notice](https://github.com/tommie-jp/tommie-fence/blob/main/packages/kicad-symbols/NOTICE.md)).
Under that exception, drawings rendered from them are not required to carry the license.

The command **Find a KiCad Symbol and Insert It** (desktop only) searches the full official library (about 23,000 symbols). On first use
it asks before downloading the library (about 12 MB, a fixed version, from gitlab.com) and keeps it in the user cache directory;
if KiCad is installed, it can use that instead. The symbol you pick is copied into `.tommie-fence/kicad/` in the workspace.
Once that index exists, the preview also draws official symbols that are not copied yet, and lists them in the Problems panel as
information: such a figure draws only on this machine, so copy the symbols to keep the document.
Nothing you type is sent anywhere.

**Import a KiCad Schematic** and **Export the Circuit as a KiCad Schematic** (desktop only) convert between `.kicad_sch` files and
circuit fences. Import writes a `.md` next to the schematic (in the first workspace folder if the schematic is outside the workspace) and copies its symbols into `.tommie-fence/kicad/`; symbols copied from
the official library keep their license (CC-BY-SA 4.0 with the KiCad exception). Neither command overwrites a file you saved in KiCad.
