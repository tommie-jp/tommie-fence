# tommie-fence

[English](README.md) | [日本語](README.ja.md)

**Write text in Markdown, get electronics diagrams.**
It draws nine kinds of figure, including schematics, breadboard and perfboard wiring diagrams, and instrument screens.
Write them yourself, or let an AI write them.

[![Write Markdown, get electronics diagrams](docs/images/social-card.png)](https://tommie-jp.github.io/tommie-fence/)

**[Try it in your browser (playground)](https://tommie-jp.github.io/tommie-fence/)** — nothing to install, no sign-up.

> **This is a beta release.** It is ready to use, but the syntax may still change before 1.0
> ([compatibility](docs/compatibility.md)).
> The reference documents and the messages from the fences are mostly in Japanese.

## What you write

A **fence** is a block of Markdown between ` ``` ` marks. Start it with a kind such as `circuit`, and its contents become
a drawing. This is all it takes to draw a battery and a resistor lighting an LED:

````markdown
```circuit
title: 図01 LED と抵抗
parts:
  B1: battery 1,1 1,3 3
  R1: resistor 1,1 3,1 330
  D1: led 3,1 3,3 red
  G1: ground 1,3
wires:
  - 1,3 -- 3,3
```
````

<img src="packages/circuit-fence/examples/out/00-led.png" alt="Schematic of a battery, a resistor and an LED" width="260">

(The title in this example is Japanese for "Fig. 01 LED and resistor". Titles can be in English too.)

- **Positions are addresses.** `3,1` is the third column from the left, first row from the top
- **You can see what connects.** Schematics and board drawings also give you a netlist: which pin goes where
- **Mistakes come back with the line number and the line itself.** Whatever could be read is still drawn

## Choose how to use it

| You want to | Use | You need |
| --- | --- | --- |
| Try it now | [The playground](https://tommie-jp.github.io/tommie-fence/) | Just a browser |
| Let an AI draw | [The MCP server](#installing-the-mcp-server) | An AI app that supports MCP, such as Claude Code or Claude Desktop |
| Draw in your own Markdown | [The VS Code extension](#installing-the-vs-code-extension) | VS Code 1.90 or later |
| Try the extension before installing it | [Codespaces](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1) | A GitHub account |

## Let an AI draw

With the MCP server connected (MCP is a way to give an AI app extra tools), the AI reads the guide before it writes and
checks its own work before it hands you the figure. It can also run a schematic through the circuit simulator ngspice and
report gains and waveforms. To set it up, see [Installing the MCP server](#installing-the-mcp-server) below.

### Benchmark: how well can AIs draw?

We give the same tasks to several AIs, and a program scores the figures they return.
This breadboard diagram is what Codex returned for the task "blink an LED with a 555". It scored 80 out of 80.

[<img src="packages/fence-mcp/benchmark/reports/2026-12-24_1403/15-codex.png" alt="Breadboard diagram drawn by Codex: a 555 blinking an LED" width="420">](packages/fence-mcp/benchmark/reports/2026-12-24_1403/sheet-2026-12-24_1403.md)

Averages over the five board-drawing tasks (2026-12-24, out of 80, two runs per task):

| AI | Average | Lowest run |
| --- | --- | --- |
| Codex CLI | 79.1 | 75 |
| GitHub Copilot CLI | 78.8 | 75 |
| Claude Code (Sonnet) | 78.6 | 75 |

With so few runs, these differences do not rank the AIs. Ranking is not the aim either: the benchmark is there to find and
fix the places where AIs stumble.

- **[All benchmarks on one page](docs/benchmarks.ja.md)** (Japanese; also covers missed mistakes, KiCad symbols and drawing speed)
- [Tasks, scoring rules and all results](packages/fence-mcp/benchmark/README.ja.md) (Japanese; also covers schematics and simulation tasks)
- [Figures the AIs drew](packages/fence-mcp/benchmark/reports/README.md) (Japanese)

## What it can draw

| Drawing | Fence | What it shows | Read |
| --- | --- | --- | --- |
| Schematic | ` ```circuit ` | Place parts by address; the netlist comes with the drawing | [examples](packages/circuit-fence/examples/README.md) · [cheat sheet](packages/circuit-fence/docs/02-cheatsheet.md) · [syntax](packages/circuit-fence/docs/01-syntax.md) |
| Breadboard | ` ```bread ` | Wiring diagram that follows the strips inside the board | [examples](packages/breadboard-fence/examples/README.md) · [cheat sheet](packages/breadboard-fence/docs/02-cheatsheet.md) · [syntax](packages/breadboard-fence/docs/01-syntax.md) |
| Perfboard | ` ```perf ` | Wiring diagram; every hole is separate, so only wires connect | [examples](packages/perfboard-fence/examples/README.md) · [cheat sheet](packages/perfboard-fence/docs/02-cheatsheet.md) · [syntax](packages/perfboard-fence/docs/01-syntax.md) |
| Copper-clad board | ` ```copper ` (experimental) | Dimension drawing in millimetres, with Z0 printed on the lines | [examples](packages/copper-fence/examples/README.md) · [cheat sheet](packages/copper-fence/docs/02-cheatsheet.md) · [syntax](packages/copper-fence/docs/01-syntax.md) |
| VNA screen (NanoVNA) | ` ```vna ` (experimental) | Log Mag, Smith chart, SWR, TDR | [examples](packages/vna-fence/examples/README.md) · [cheat sheet](packages/vna-fence/docs/02-cheatsheet.md) · [syntax](packages/vna-fence/docs/01-syntax.md) |
| Oscilloscope screen | ` ```scope ` (experimental) | Waveforms, trigger, cursors, Measurements | [examples](packages/scope-fence/examples/README.md) · [cheat sheet](packages/scope-fence/docs/02-cheatsheet.md) · [syntax](packages/scope-fence/docs/01-syntax.md) |
| Spectrum screen | ` ```spectrum ` (experimental) | FFT type (Analog Discovery) and swept type (tinySA) | [examples](packages/spectrum-fence/examples/README.md) · [cheat sheet](packages/spectrum-fence/docs/02-cheatsheet.md) · [syntax](packages/spectrum-fence/docs/01-syntax.md) |
| x-y graph | ` ```graph ` (experimental) | Textbook resonance curves, Bode plots and characteristic curves | [examples](packages/graph-fence/examples/README.md) · [cheat sheet](packages/graph-fence/docs/02-cheatsheet.md) · [syntax](packages/graph-fence/docs/01-syntax.md) |
| Logic analyser screen | ` ```logic ` (experimental) | Lanes, buses, cursors, trigger, decoded UART | [examples](packages/logic-fence/examples/README.md) · [cheat sheet](packages/logic-fence/docs/02-cheatsheet.md) · [syntax](packages/logic-fence/docs/01-syntax.md) |

Fences marked "experimental" may change how they are written even after 1.0 ([compatibility](docs/compatibility.md)).
So may the `kicad` part and the `spice:` key of the schematic fence, reading and writing KiCad schematics, part cards,
and the MCP tool `fence_simulate`.

The cheat sheets and syntax references are in Japanese; the fences themselves are not tied to a language.
If you are new here, start with **[the examples](examples/README.md)**, where fences are shown next to the drawings they produce.

- See which parts are available: [parts gallery](examples/parts-gallery.md) (schematic, breadboard, perfboard)
- Learn how to write what goes inside a fence: [Writing YAML](examples/yaml.md)
- Add a part that is not in the tables: [part cards](packages/part-card/README.md) (drop in a `*.part.yaml`; no code needed)

Instrument screens and graphs are calculated from ideal models and formulas.
On the VNA, oscilloscope, spectrum and graph fences you can overlay measured data (Touchstone or CSV).

## Details

### Playground

Open a `.md`, edit the fences inside it, and write the `.md` back. All nine kinds draw.
For figures made of parts, drag a part on the map and its address in the fence is rewritten.
A line that cannot be read does not stop the editor: it stays as you wrote it and is listed under the drawing.

### Installing the MCP server

Pick the app you use. Both ways draw the figures on your own PC.

| Your app | How | What you need first |
| --- | --- | --- |
| Claude Desktop (Windows 11) | [Install one file](#installing-in-claude-desktop) | Nothing |
| Claude Code (Windows 11, Linux, WSL) | [Run one command](#installing-from-npm) | Claude Code and Node.js 20 or later |

If you are on Windows and not sure, Claude Desktop is easier: there are no commands to type.
Neither works in claude.ai in a browser or on a phone, which cannot start a server on your PC.
The tool descriptions can be switched to English ([language settings](packages/fence-mcp/README.md#language-and-view-settings)).

#### Installing in Claude Desktop

1. Open the newest [fence-mcp release](https://github.com/tommie-jp/tommie-fence/releases?q=fence-mcp) and download `tommie-fence-<version>.mcpb` from its Assets
2. In Claude Desktop, open **≡** (top left) → **File** → **Settings** → **Desktop app** → **Manage extensions** ([more detail](packages/fence-mcp/README.md#desktop-extension-mcpb))
3. Drag the `.mcpb` file onto that screen
4. Choose the language of the descriptions (`ja` or `en`) and the folder it may read, then save
5. In a new chat, ask "**Draw a breadboard diagram of a 555 blinking an LED**". When the drawing appears, you are done

#### Installing from npm

This registers [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) from npm with Claude Code.

**1. Check what you need.** In a terminal (PowerShell on Windows; inside WSL if you use WSL), run:

```bash
node --version
claude --version
```

Go on if `node` shows `v20` or later and `claude` shows a version. If not, install what is missing and reopen the terminal.

- `node`: [download Node.js](https://nodejs.org/en/download)
- `claude`: [set up Claude Code](https://code.claude.com/docs/en/setup). On Windows this installs `claude.exe`

**2. Register it.** Run the one line for your OS.

Windows 11:

```bat
claude mcp add -s user tommie-fence -- cmd /c npx -y tommie-fence-mcp
```

Linux, WSL:

```bash
claude mcp add -s user tommie-fence -- npx -y tommie-fence-mcp
```

`-s user` makes it available whichever folder you open Claude Code in. You do not need `npm install`.

**3. Check the connection.** The `tommie-fence` line should say `Connected`. The first start downloads the package, so if it fails, wait a little and run it again.

```bash
claude mcp list
```

**4. Ask for a drawing.** Reopen Claude Code and ask "**Draw a breadboard diagram of a 555 blinking an LED**".

#### If something goes wrong

| What you see | What to do |
| --- | --- |
| `claude` is not found (`The term 'claude' is not recognized…`) | Claude Code is not installed, or it is not on your PATH. If you did install it, see "Add it to PATH" below |
| `node` is not found | Install Node.js and reopen the terminal |
| `tommie-fence` already exists | You can use it as it is. To register it again, run `claude mcp remove tommie-fence` first |
| The picture does not reach Claude | Claude Code may be too old. Run `claude update` |

**Add it to PATH (Windows).** Check that `claude.exe` is in `%USERPROFILE%\.local\bin`, then run this once in PowerShell.

```powershell
$bin = "$env:USERPROFILE\.local\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User").TrimEnd(";") + ";$bin", "User")
$env:Path += ";$bin"
```

#### Other ways to install

- **Register the npm package with Claude Desktop:** add this to `claude_desktop_config.json` and restart the app (the form for Windows 11; not tried yet)

  ```json
  {
    "mcpServers": {
      "tommie-fence": {
        "command": "cmd",
        "args": ["/c", "npx", "-y", "tommie-fence-mcp"]
      }
    }
  }
  ```

- **Other MCP clients** should work too if you register `npx -y tommie-fence-mcp` as the command
- **To use the tip of main:** [build it from the repository](packages/fence-mcp/README.md#bundling-it-from-the-repository)
- **The public server over the network** needs an access key from its administrator ([all the ways to connect](packages/fence-mcp/docs/introduction.md#ways-to-try-it))

### Installing the VS Code extension

All you need is VS Code 1.90 or later. It is not on the Marketplace yet, so you install it from a file.

1. Open the [latest release of the extension](https://github.com/tommie-jp/tommie-fence/releases/latest) and download `tommie-fence-<version>.vsix` from its Assets
2. In VS Code, open the Extensions view (`Ctrl+Shift+X`)
3. Choose **…** at the top right of that view → **Install from VSIX...**, and pick the file
4. Open a `.md` that has a fence and press `Ctrl+Shift+V`. When the fence turns into a drawing in the preview, you are done

No `.md` to try? Copy the one in [What you write](#what-you-write). From a terminal: `code --install-extension tommie-fence-<version>.vsix`.
You can also switch the `.md` tab itself to a drawing editor.

### Codespaces

[![Open in Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/tommie-jp/tommie-fence?quickstart=1)

VS Code opens in the browser with the extension installed, ready to try [examples/try-me.md](examples/try-me.md).
It installs a released version, not the tip of main. The free tier is 120 core-hours a month.

### Long spellings

` ```bread ` and ` ```perf ` can also be written ` ```breadboard ` and ` ```perfboard `. The drawing is the same.

### Supported environments

Windows 11 and Linux. macOS is not supported for now.
What has been tested, and how Japanese text is handled, is listed in
[Tested environments](docs/tested-environments.ja.md) (Japanese).

## Releases

Each package is released on its own on the [releases page](https://github.com/tommie-jp/tommie-fence/releases).
Version tags start with the package name, as in `circuit-fence-v0.3.1`.

- The extension ships as a `.vsix`, the nine libraries as `npm pack` tarballs, each with `SHA256SUMS`
- The MCP server ships as a desktop extension (`.mcpb`, with `SHA256SUMS`) and on npm ([how to install](#installing-from-npm))
- Only the MCP server (`tommie-fence-mcp`) is on the npm registry.
  To use a library in another app, download its tarball and point at it with `file:`
- The original [circuit-fence](https://github.com/tommie-jp/circuit-fence) and
  [breadboard-fence](https://github.com/tommie-jp/breadboard-fence) repositories were archived on 2026-09-01.
  Every commit came along; the releases that stay there go up to `v0.3.0`

## Development

How it works (package layout, how one drawing is made, how the extension wires the fences together) is in
[docs/architecture.ja.md](docs/architecture.ja.md), with diagrams (Japanese).

### Package layout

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

### Building and testing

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
