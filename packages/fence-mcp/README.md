# fence-mcp

Hands the nine tommie-fence fences to an AI as an **MCP (Model Context Protocol) server**.
Japanese: [README.ja.md](README.ja.md).

An AI asked to write a fence guesses the syntax. This server gives it seven tools so that it
**reads the guide before writing, checks its own work after writing, and looks at the picture**.
Every tool is read-only; none of them changes a file.

| Tool | What it does |
| --- | --- |
| `fence_guide` | Returns the writing guide (the one-page `quickstart` for schematics, the cheat sheet for the other kinds, and the syntax reference) and the drawing conventions with a checklist (`drawing`) |
| `fence_examples` | Looks up examples that are known to pass the checks, or searches them by words (English or Japanese) |
| `fence_check` | Returns the netlist, readings, lines that could not be read, notices and ERC findings |
| `fence_compare` | Compares the wiring and part values of figures that draw the same circuit (schematic, breadboard, perfboard) |
| `fence_parts` | Looks up, by model number or word, the parts whose pins get names from a model number. For an LED or a resistor it returns lines to copy |
| `fence_render` | Checks, then draws: a PNG image or the SVG as text |
| `fence_simulate` | (Experimental) Runs a schematic through ngspice and returns the operating point, gain or waveform figures and a `graph` fence of the result. Part values can be swept or replaced |

The text of `fence_check` is the same as each fence's CLI `check` (a test compares standard
output, standard error and the exit status over all the examples, including the error examples).

`fence_check` adds seven things after that text (the CLI has neither).

- **Pins on a breadboard figure that connect to nothing.** Pins whose strip of holes holds no other
  part and no wire are listed. Whether such a pin was forgotten or is simply unused cannot be told
  from the figure, so they are not counted as notices — they are listed as a fact
- **Labels on a schematic that overlap or read as one word.** When a part's value sits right next to
  the next part's name, the figure reads them as one word (`240 µH` and `VC1` become `240 µHVC1`).
  Pairs of labels that overlap, and pairs on one line closer than a word space (under 4 px), are listed
  (`L1 の値 と VC1 の名前 (間 0.5px)`; `figures[].labels` in the structured result). The netlist is
  right, so a client that cannot see the picture would never notice. These too are listed as a fact:
  neither `ok` nor the count of notices changes. Label widths are estimates (a reader's font moves
  them by about 1 px)
- **Pin addresses on a schematic.** For every IC, transistor and the like, the address (`column,row`) where
  each pin lands (`U1 (5,5): 左 CLK(10) 3.25,5 / 右 QA(9) 6.75,2.5 …`; `figures[].pins` in the structured
  result). The width of a box depends on the type and `pitch`, so the source alone does not tell. Without
  this, an AI draws again and again to read the positions off the picture
- **Places on a schematic that may not work as drawn.** An IC whose supply or ground pin is not connected,
  a part shorted by the wiring, LEDs in parallel that share one resistor, **an LED placed backwards**, and
  **a supply shorted to ground**, each with how to fix it (`figures[].doubts`). The last two are also reported on
  breadboards and perfboards. An LED fed by a signal or AC is left alone. **Missing and
  misplaced wires** are reported on schematics and breadboards: a wire that ends on an empty address or column, a transistor
  with one pin open, an open input on an op amp or gate that is in use. Name the spot under `points:`, or point a note at it,
  to say it is open on purpose. When there is one, the text ends by saying that the figure is not finished. A ground symbol placed
  on the address of an IC pin touches it in the picture but does not connect to it. Some figures only show
  labels, so neither `ok` nor the count of notices changes
- **Tips that make a schematic easier to read.** Three of them — parts too far apart, a supply drawn as a
  battery, a leftover grid — each with the exact change to make (`figures[].tips`). A suggested `pitch` is
  tried first, so it never adds layout faults. The circuit is right either way, so neither `ok` nor the
  count of notices changes
- **A clear end, when a schematic has nothing left to fix.** It says that one call to `fence_render`
  finishes the job. Without it, some AIs keep redrawing a finished figure
- **Layout faults, with `layout: true`.** Overlapping parts, wires through a part, wires crossing,
  colliding captions (the same checks as fence-check; circuit / breadboard / perfboard only). Each
  fault comes with a plain sentence, and the end of the list says how to fix each kind. Without
  `layout`, one line gives **only the number** of faults when there are any (they are not listed every
  time, because a correct figure can have crossings that cannot be avoided). Neither changes `ok`

`fence_render` returns the same text. When it returns an image, it adds one line at the end of the
text: **some clients do not show the image to the user**, so when it is not visible the AI should put
the playground link in its reply or call again with `format: svg` (a custom app in Gemini did not
show the image in the conversation; 2026-12-21).

## Drawing conventions (`drawing` in `fence_guide`)

Rules, and a checklist to go through while looking at the picture, that keep a figure readable even
when its syntax and connections are right. Read them per kind with `doc: drawing`; no separate skill
has to be installed. The text is Japanese.

The originals are the skills in
[electronics-drawing-skills](https://github.com/tommie-jp/electronics-drawing-skills), and no copy is
kept here: the text is taken in while bundling, from a development dependency pinned to one commit in
`package.json` ([src/host/drawing.ts](src/host/drawing.ts)). To move to a newer version, change that
commit and run `npm install`. Only the measured spacing for the circuit fence comes from this
repository's [readable-schematic](../../.claude/skills/readable-schematic/SKILL.md).

| Kind | Skill |
| --- | --- |
| `circuit` | readable-schematic |
| `breadboard` | breadboard-wiring |
| `perfboard` | perfboard-wiring |
| `copper` | copper-board |
| `vna` `scope` `spectrum` `logic` | instrument-screen |
| `graph` | readable-graph |

## Comparing figures (`fence_compare`)

Given one Markdown document, figures **with the same title** are paired (a leading `回路図03` / `図03`
is dropped before comparing) and their netlists are compared with the schematic as the base. A missing
wire, a wire to the wrong pin and a short come back as pairs of pins that do not match.

- Figures with different titles are not paired (two different circuits would be reported as
  differences). Pick them with `figures` (which figure, counted from 1) and `base`
- Besides the wiring it reports **part values that differ** (`330` and `3.3k`), **parts left out of the board**,
  **parts named differently** and **supply voltages that differ**. A value made of two parts in parallel is compared as
  the combined value. A lowercase `m` on a resistor (`100m`) is not compared: it can mean milli or mega
- Power symbols (`vcc`, `ground`, a battery) are compared with the supply drawn on the board, the GND of an
  instrument and the supply pins of an IC. Parts without polarity, and the two ends of a potentiometer or a switch,
  count as the same when they are placed the other way round
- Labels and instruments in one figure only are named and left out
- A part named differently in each figure (`U1` and `MCU`) or pins named differently (`Vout` and `3`)
  are named and left out. Write `"U1=MCU"` or `"U1.Vout=U1.3"` in `same` (the base name on the left)
  to compare them
- It says the figures are the same circuit only when nothing was left out. Otherwise it says that what
  was compared agrees, and lists what was left out

On the command line `fence-check compare` does the same ([fence-check](../fence-check/README.md)).

## Simulating a schematic (`fence_simulate`)

Turns one schematic into a netlist and runs it through ngspice. What to run comes from the `analysis` argument or the
`spice:` section of the fence (the table below). The place to look at is the port
named `out`. The syntax is in [circuit-fence](../circuit-fence/docs/01-syntax.md) (Japanese).

| `analysis` | What it tells you |
| --- | --- |
| `op` / `ac dec 50 10 1M` / `tran 1u 5m` | operating point / gain and phase / waveforms |
| `dc V1 0 5 0.1` / `dc V1 0 5 0.1 I1 0A 50u 10u` | a source swept / one curve per value of a second source (transistor curves) |
| `dc temp -40 85 5` | temperature swept |
| `fft 1u 20m` | harmonic levels (dBV, RMS) and distortion |
| `noise dec 10 10 100k` | output noise, input-referred noise and each part's share |
| `pz` / `tf` / `sens` | poles and zeros / DC gain and input and output resistance / which parts move the DC output most |
| `disto dec 5 100 100k` | small-signal second- and third-harmonic distortion |
| `sp dec 20 1M 1G` | S-parameters (50 Ω ports) |

- Returns the operating voltages and currents, the gain peak and −3 dB frequencies, the size and distortion of a waveform,
  the netlist, and a `graph` fence of the result (pass it straight to `fence_render`)
- **Some answers are checked before they are returned.** ngspice's `pz` can silently miss poles, so poles that do not match the
  frequency response are refused instead of returned. `sens` is DC only (in ngspice 42 the AC sensitivities did not match
  the difference between two runs)
- **Transistors and FETs that are cut off at the operating point are named** (except in `tran`, `fft` and `dc`), so an amplifier with a
  wrong bias does not go unnoticed. A switch that is meant to be off is named too
- `sweep` tries several part values and returns a table. Put the chosen value in `values` and call again to get the
  schematic with the value replaced
- The `ngspice` installed on the machine does the work (tested with 47), or else the bundled WebAssembly build (47).
  `FENCE_MCP_SIM` selects one (see "Language and view settings"). The result says which one ran,
  and the text below the result graph names the ngspice version. To ask for the version without running anything, call `fence_guide` with no arguments
- R, C, L, sources, diodes, transistors, FETs, op amps and transformers can be run, and so can common ICs (`LM358` `LM324` `TL071` `TL072`
  `NE555` `TLC555`, the 78xx and 78Lxx series and `LM317`) and unijunction transistors (`2N2646` `2N2647`, drawn with the KiCad symbols). These models are simple ones written here from typical datasheet values,
  not the manufacturers' models. Other ICs and microcontrollers are refused; write `U1: state=off` in `spice:` to leave one out and run the rest.
  A model number without a model falls back to a standard one, and the result says so. **Results are computed from models,
  not measured**
- Waveforms include the current through every ammeter in the figure (up to 4), in a frame of its own
- **Part models can be passed in `models`** (`{ "BAS16": ".model BAS16 D(IS=2.52n N=1.752 RS=0.568)" }`), under the same name as the value in the
  figure or `model=`. Only plain numeric `.model` statements are accepted (`D` `NPN` `PNP` `NMOS` `PMOS` `NJF` `PJF` `VDMOS`, up to 16). **A `.subckt` ... `.ends` is accepted as well** (expressions are read; code models, digital parts and `LAPLACE` are refused).
  Here, and only here, numbers are read the SPICE way (`1M` is one milli). **Check that the publisher's terms allow the use**
  (passing a model to the public server sends it to the author's machine)
- **No SPICE text reaches ngspice as written.** The fence, the analysis words, part values and the `.model` and `.subckt` text above are all that is accepted.
  It is read into types, keys and numbers and rebuilt from the known ones only, so types that read files or start programs are refused. When `ngspice` is started, the netlist
  is written to a throwaway temporary folder that is removed afterwards

## Local use (stdio)

Needs Node.js 20 or later. Register [`tommie-fence-mcp`](https://www.npmjs.com/package/tommie-fence-mcp) from npm with an MCP
client. Figures are drawn on your machine.

Claude Code:

```sh
claude mcp add tommie-fence -- npx -y tommie-fence-mcp
```

Claude Desktop (`claude_desktop_config.json`) and others:

```json
{
  "mcpServers": {
    "tommie-fence": {
      "command": "npx",
      "args": ["-y", "tommie-fence-mcp"]
    }
  }
}
```

- On Windows, start it through `cmd`: `claude mcp add tommie-fence -- cmd /c npx -y tommie-fence-mcp` for Claude Code, or
  `"command": "cmd"` with `"args": ["/c", "npx", "-y", "tommie-fence-mcp"]` in the file
- On Windows, 0.33.1 may draw Latin letters and digits in PNGs in a serif font (fixed in 0.34.0; see "Text in PNGs"). For Claude Desktop, the desktop extension below is easier
- Which files `path` may read is described under "Which files can be read (local version)"
- To pin a version, write `tommie-fence-mcp@<version>`

### Bundling it from the repository

To use the tip of main, bundle it from the repository.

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

`sharp` (PNG) in `node_modules` is not bundled. Copying `dist/`
alone somewhere else will not run, so point at it inside the repository (for a single file with
the dependencies inside, see "Desktop extension" below).

## Language and view settings

Three environment variables that work for both the local and the public version. If a value cannot
be read, the server names the variable and does not start.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FENCE_MCP_LANG` | `ja` | The language the AI reads (tool and argument descriptions). `ja` or `en` |
| `FENCE_MCP_VIEW` | `1` | Whether to offer the in-conversation figure view. `0` turns it off (the tools work the same) |
| `FENCE_MCP_SIM` | `auto` | How `fence_simulate` computes: `auto` (the machine's `ngspice`, else WebAssembly), `process` (the machine's `ngspice` only), `wasm`, or `off` (the tool is not offered) |

With `en`, **the text of a check result stays Japanese** (it is the same text the CLI `check`
prints, returned as is). Tool names, argument names and the shape of the returned JSON do not
change either. What changes is the language of the descriptions and the default language of the
words inside a figure (without `lang`, figures are drawn in English: the parts list headings, for
example). The guides and examples themselves stay Japanese.

The public version can also choose by address. A client that registers
`https://<your public name>/mcp?lang=en` gets English (`?lang=` in the address wins, then
`FENCE_MCP_LANG`, then Japanese).

## Which files can be read (local version)

The local version reads the `.md`, `.markdown`, `.yaml`, `.yml` and `.kicad_sch` files it is given as `path`. It
only reads files inside the folder the server was started in (the open project, for Claude Code),
and symbolic links that lead outside are refused. This default keeps an AI that has read a hostile
document from being talked into reading configuration files elsewhere on the machine. To change the
range, set `FENCE_MCP_ROOT` to one folder (`"$HOME"` to allow the whole home folder). When an app
starts the server in the filesystem root (`/`) or in the home folder, as can happen with a server
registered by hand in a configuration file, there is no sensible range, so `path` is not read at
all until `FENCE_MCP_ROOT` is set.

```sh
claude mcp add tommie-fence -e FENCE_MCP_ROOT="$PWD" -- node /path/to/tommie-fence/packages/fence-mcp/dist/server.cjs
```

The desktop extension asks for the folder when it is installed (the Documents folder by default).
The public version does not accept `path`.

## The in-conversation figure view

A view that shows the figures `fence_render` drew right inside the conversation (MCP Apps; one
HTML page, about 23 KB). A client that supports MCP Apps opens it together with the tool result.
A client that does not ignores it and receives the PNG and the text as before.

- **View only.** Zoom in, zoom out and fit (with the buttons, or by pinching on a phone); show it
  full screen (press “Full screen”, then “Exit full screen” to return; only in clients that
  support it); switch
  between figures when there are several. Lines that could not be read,
  inspection results (ERC) and notices are listed under the figure
- The “Layers” buttons under the figure hide and show the board, copper, grid, wires, parts, solder,
  parts list and text one by one. Text is the front layer. They appear for schematics and board figures
  (breadboard, perfboard, copper-clad board), once the view has received the SVG
- With the phone held sideways, the figure frame fits the height of the screen. Turning the phone
  keeps the zoom and the place you were looking at
- On a computer, turn the mouse wheel over the figure to zoom, and drag a zoomed figure to move it
- "Open in the playground" opens the same figure in the
  [playground](https://tommie-jp.github.io/tommie-fence/) (if the client refuses to open it, the
  address is shown as text). **Edit the figure there.** It cannot be edited inside the view
- "Copy figure" puts the figure on the clipboard as a PNG. A client may refuse clipboard access;
  then right-click the figure (long-press on a phone) and copy it
- "Copy URL" copies a URL to share. It opens the same figure in the playground. The figure itself is
  inside the URL and nothing is stored on a server, so **anyone with the URL can read the figure**.
  The button is not shown when the figure is too long for a URL
- The stamp at the lower right of a figure drawn by `fence_render` shows the fence version, the
  `fence-mcp` version and the name of the calling AI app (`circuit-fence 0.96.0 · fence-mcp 0.38.1 ·
  Claude Code`). The name is what the app calls itself; it is left out when unknown. MCP does not
  tell the server the model name. `stamp: off` under `style:` removes the whole stamp
- The view loads nothing from outside (script, text and pictures are all in the one page). Colours
  and light or dark follow the client. The view speaks Japanese when the client's language is
  Japanese, English otherwise
- When the client does not pass images to the view, the view calls `fence_render` once more itself

How the view talks to the client is tested against the official implementation (`AppBridge` in
`@modelcontextprotocol/ext-apps`) and by running the bundled page in jsdom. The view is verified in
Claude Desktop on Windows (2026-12-17).

## Public version (Streamable HTTP)

**Running at `https://fence-mcp.tommie.jp/mcp`, for permitted users only.** It needs an access key, which the
maintainer hands out one per person (ask them for one). Without a key every request gets `401`. The key is a
48-character hex string; treat it like a password. Two ways to pass it:

- In the address: `https://fence-mcp.tommie.jp/mcp/<key>` (for claude.ai and any client that cannot set headers)
- In a header: `Authorization: Bearer <key>` against `https://fence-mcp.tommie.jp/mcp`

For Claude Code:

```sh
claude mcp add --transport http tommie-fence https://fence-mcp.tommie.jp/mcp --header "Authorization: Bearer <key>"
```

For English tool descriptions, add `?lang=en` to the address (`…/mcp?lang=en` with a header, or `…/mcp/<key>?lang=en`). The figures you pass are sent to this server (they are not stored). Use the local version
for figures you do not want to send out, or if you have no key.

### Registering it as a connector in claude.ai

Register it once and it works in chats in claude.ai, Claude Desktop and the mobile apps on the same
account ([official instructions](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)).
`fence_guide` returns both the syntax and the drawing conventions, so no skill has to be installed.
The names on screen can differ slightly with the version and language.

1. Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors)
2. Press **+ Add**, then **Add custom connector**
3. Enter `https://fence-mcp.tommie.jp/mcp/<key>` as the URL (add `?lang=en` for English tool descriptions) and
   press **Continue**
4. Check the name, choose **No sign-in** under **Sign-in method** and press **Add**
5. In a new chat, press **+** in the message box, then **Connectors**, and see that it is on

To check it, ask: "Call fence_guide of tommie-fence with kind circuit and doc drawing, and show me the
beginning." If the name and version of the skill appear (such as `readable-schematic 0.8.1`), it is connected.

- The Free plan allows one custom connector
- On Team and Enterprise plans an administrator first adds it under Organization settings → Connectors
- With the desktop extension (.mcpb) also installed, Claude Desktop shows the same tools twice. Turn one
  of them off: keep the extension to read local files with `path`, the connector to use it on any device

### Running it yourself

It is an entry point that serves the same seven tools over HTTP. **No sign-in, nothing stored** (a server
is created and thrown away per request; there are no sessions; only `fence_simulate` writes to disk, temporary files removed when the run ends. Up to
100 drawn schematics are remembered in memory, not who sent them). It cannot read local files, so
the tools have no `path` argument.

```sh
npm ci
npm run build --workspace=fence-mcp
node packages/fence-mcp/dist/http.cjs      # listens on http://127.0.0.1:8787/mcp
```

If you host it yourself, register `https://<your public name>/mcp` with the MCP client.

Settings come from environment variables only.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FENCE_MCP_HOST` | `127.0.0.1` | Address to listen on. By default only the same machine can reach it |
| `FENCE_MCP_PORT` (or `PORT`) | `8787` | Port to listen on |
| `FENCE_MCP_ALLOWED_HOSTS` | (empty = accept any) | Accepted `Host` header names, comma separated. Others get 403 |
| `FENCE_MCP_TRUST_PROXY` | `0` | With `1`, the client address is read from the rightmost `X-Forwarded-For` entry. Set it **only behind a reverse proxy** |
| `FENCE_MCP_RATE_PER_MINUTE` | `120` | Calls one client may make per minute. Beyond that, 429 |
| `FENCE_MCP_LANG`, `FENCE_MCP_VIEW`, `FENCE_MCP_SIM` | `ja`, `1`, `auto` | See "Language and view settings" above |
| `FENCE_MCP_KICAD` | (empty = bundled symbols only) | Folder (absolute path) that holds the official KiCad symbols (about 23,000). Make it with `node dist/kicad-library.cjs <folder>`. If it is set but cannot be read, the server does not start |

**It does not speak HTTPS.** To expose it, put an HTTPS reverse proxy (Caddy, nginx) in front and
forward to `127.0.0.1:8787`. With Caddy that is three lines (use your own name).

```text
fence-mcp.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

Pass `FENCE_MCP_TRUST_PROXY=1` and `FENCE_MCP_ALLOWED_HOSTS=fence-mcp.example.com` in that setup
(otherwise the rate limit applies to the proxy as a single client).

### Routes

| Route | Returns |
| --- | --- |
| `POST /mcp` | MCP (JSON-RPC). The answer is one JSON body |
| `GET /healthz` | `ok` (liveness; the `Host` check is skipped) |
| `GET /` | One line saying what this server is |
| Anything else | `GET` and `DELETE` on `/mcp` get 405, other paths 404 |

Every response carries `access-control-allow-origin: *` so that in-browser clients can call it
(there is no sign-in and no cookie, so restricting origins would protect nothing).

### Limits of the public version

Set on the assumption that unknown callers send as much as they like
([src/host/config.ts](src/host/config.ts)). The tool-argument limits (see "Limits" below) apply
unchanged.

- 4 MiB per request body (413 beyond that)
- 120 calls per minute per client (429 with `retry-after`). A batch counts once per entry
- 16 requests in flight (503 beyond that), counted once the body has arrived. Requests still being
  received are counted separately: 64 in total, 16 per client (so a slow sender cannot take the slots
  of everyone else)
- Clients are told apart by address. For IPv6 the first 64 bits count as one client
- The tools run on a thread of their own. If it goes silent for 20 seconds, the thread is stopped, the
  call answers "cut off", and the next call starts a new one (`/healthz` keeps answering meanwhile). Up to 32 calls may wait; beyond that a call
  answers "busy"
- One `fence_simulate` run at a time, 4 calls accepted including the running one, 2 per client; beyond that a call answers "busy"
- 30 seconds to receive a whole request, 10 seconds for its headers (cuts off slow senders)

### What is logged

One JSON line per request on standard output. **Never the figure content, the client address, or
any text the client wrote.**

```json
{"time":"2026-12-16T16:53:18.497Z","method":"POST","path":"/mcp","status":200,"ms":819,"bytesIn":246,"rpc":"tools/call","tool":"fence_render"}
```

`path` is one of `/mcp`, `/healthz`, `/`, `other`; `rpc` is one of a fixed list (anything else is
`other`); `tool` is only ever one of this server's tool names. On an unexpected failure the error
type and up to three stack frames are added (not the message, which may contain input). Start and
stop notices go to standard error.

### Container

Build the [Dockerfile](Dockerfile) from the repository root.

```sh
docker build -f packages/fence-mcp/Dockerfile -t fence-mcp \
  --build-arg GIT_HASH="$(git rev-parse --short=9 HEAD)" \
  --build-arg GIT_DATE="$(git show -s --format=%cI HEAD)" .
docker run -d --name fence-mcp --restart unless-stopped --memory=1536m \
  -p 127.0.0.1:8787:8787 \
  -e FENCE_MCP_TRUST_PROXY=1 -e FENCE_MCP_ALLOWED_HOSTS=fence-mcp.example.com \
  fence-mcp
```

It runs as the unprivileged `node` user and writes only to a temporary folder (a fontconfig file and cache, and the
netlist and result of a simulation while it runs). Noto Sans CJK is installed for Japanese text.

**The image also holds the official KiCad symbols (about 23,000).** The build downloads the pinned official library (about 12 MB)
from gitlab.com, checks its digest, unpacks it into one file per symbol and builds the index (the build fails if it cannot be
downloaded or read back). The image grows by about 310 MB. The folder is `/app/kicad` (`FENCE_MCP_KICAD`). The symbols are
CC-BY-SA 4.0 (with the KiCad exception); the source and the license sit in the same folder. Memory measured with these symbols
(2026-12-28, fence-mcp 0.35.1, x86-64 Linux): about 100 MB right after start, about 290 MB after drawing 1,000 official symbols in
a row, and about 520 MB with 16 concurrent requests for drawings of FPGAs with many units.

Memory was about 95 MB right after start. The rest was measured before TeX was removed (x86-64 Linux): about 430 MB
after the first schematic, about 760 MB after 120 different schematics in a row, and about 880 MB right after
drawing every example. It should be smaller now that no TeX engine is loaded, but it has not been measured again.
Use 1.5 GB as a guide for `--memory`.

## Ways to hand it out

Four ways to let someone try it.

| Way | What they do | What it holds |
| --- | --- | --- |
| The public address | Register one address ([steps in claude.ai](#registering-it-as-a-connector-in-claudeai)) | "Public version" above |
| Plugin | Install one plugin | The public address and a skill that explains the workflow |
| Desktop extension (.mcpb) | Install one file from the settings of Claude Desktop | The local version and all of its dependencies |
| npm (`tommie-fence-mcp`) | Register one line, `npx -y tommie-fence-mcp` ([steps](#local-use-stdio)) | The local version. npm installs its dependencies |

### Plugin

[plugin/](plugin/) is a Claude plugin: how to connect to the public version (`.mcp.json`) and a
short skill that teaches the workflow (`skills/tommie-fence/SKILL.md`). The
`.claude-plugin/marketplace.json` at the root of the repository is the marketplace that offers it.

```sh
claude plugin marketplace add tommie-jp/tommie-fence
claude plugin install tommie-fence@tommie-fence
```

It connects to the public version (`https://fence-mcp.tommie.jp/mcp`) by default, which needs an access key
(see [Public version](#public-version-streamable-http)). Without one, use the local version, or change `server_url` to
use another server ([plugin/README.md](plugin/README.md)).

```sh
claude plugin validate packages/fence-mcp/plugin   # validate the plugin
claude plugin validate .                           # validate the marketplace
```

### Desktop extension (.mcpb)

A bundle that installs the local version into Claude Desktop from one file. It holds
`manifest.json` ([mcpb/manifest.json](mcpb/manifest.json)), `server/server.cjs` and everything
that is not bundled (`sharp` and its own dependencies). Figures are drawn on the
user's machine; nothing is sent out.

#### Installing it

**Install it from the settings of Claude Desktop (the Windows app)**
([official instructions](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)).
The names on screen can differ slightly with the version and language of the app.

1. In the [list of Releases](https://github.com/tommie-jp/tommie-fence/releases), open the newest
   `fence-mcp-v<version>` and click `tommie-fence-<version>.mcpb` under **Assets** to download it (somewhere easy
   to find, such as Downloads). **Claude Desktop cannot install from the Release URL directly**, so always
   download the file first. If you built it yourself (see "Building it" below), put that file there instead.
   If you built it inside WSL, open `\\wsl$` in Explorer and copy it to the Windows side
2. In Claude Desktop, open **≡** (the menu icon at the top left) → **File** → **Settings** → **Desktop app** →
   **Manage extensions**
3. Drag `tommie-fence-<version>.mcpb` onto that screen. Or press **Advanced settings**, find the
   **Extension Developer** section, press **Install Extension…** and select the file
4. Choose the language of the tool descriptions (`ja` or `en`) and the folder that may be read (the
   Documents folder by default)

![The Extensions screen (in Japanese): tommie-fence installed, and the hint to drag a .mcpb here](docs/images/claude-desktop-extensions.png)

#### Checking which version is running

Lower on the same screen, under the local MCP servers, select `tommie-fence` and open its log. Every
start writes two lines: the running version, and the versions of the drawing skills inside (from 0.2.0
on; if they are missing, an older version is running).

```text
fence-mcp 0.2.0 (Node v24.14.0, win32 x64, lang ja)
fence-mcp drawing skills: readable-schematic 0.8.1, breadboard-wiring 0.11.0, …
```

Asking in a conversation for the beginning of `fence_guide` with kind `circuit` and doc `drawing` also
shows the name and version of the skill.

#### The screen that is easy to mistake

**The "Plugins" screen does not take it.** The screen below is for Skills and plugins. It refuses a
`.mcpb`, saying that only `.zip`, `.plugin`, `.skill` and `.md` files can be used.

![The screen that is easy to mistake: the plugin upload screen (in Japanese) refusing a .mcpb](docs/images/claude-plugin-upload.png)

If the settings show neither "Desktop app" nor "Extensions", check that you are not in claude.ai in a
browser and that the app is up to date. On Team and Enterprise plans an administrator may have turned
extensions off.

#### Building it

```sh
npm ci
npm run build --workspace=fence-mcp -- --production
npm run mcpb --workspace=fence-mcp                                      # stages the contents in .build/mcpb/tommie-fence
npx @anthropic-ai/mcpb pack .build/mcpb/tommie-fence "tommie-fence-<version>.mcpb"   # zips it (npm run mcpb prints this line with the version filled in)
```

`sharp` has a separate build per OS and CPU. [scripts/mcpb.mjs](scripts/mcpb.mjs) chooses them
with `--targets` (default `darwin-arm64,darwin-x64,win32-x64`). A build that is not installed on
this machine is fetched **at the version written in `package-lock.json`, and only used after its
hash matches the one written there**. The version (`version`) and the supported systems
(`compatibility.platforms`) are filled in while staging, from `package.json` and `--targets`.

The result is about 40 MB (about 100 MB unpacked).

On Windows (x64), CI ([mcpb.yml](../../.github/workflows/mcpb.yml)) unpacks
that same `.mcpb` and checks that it starts from its own contents, draws a schematic and a board to
PNG, and that it refuses files outside the allowed folder
([scripts/mcpb-smoke.mjs](scripts/mcpb-smoke.mjs)). Text is drawn with the OS's own fonts, so check the PNGs
from each OS (the `png-*` artifacts) by eye. The `.mcpb` can be downloaded from the run's
artifacts (`tommie-fence-mcpb`). A versioned `.mcpb` is attached to a
[Release](https://github.com/tommie-jp/tommie-fence/releases) when a `fence-mcp-v<version>` tag is pushed (release.yml packs it the same way). Installed in Claude Desktop on Windows, it drew
a schematic, a breadboard layout, a perfboard layout and a Smith chart (2026-12-17). **macOS is not
supported for now.** The bundle still contains the macOS builds of `sharp`, but they are not tested.

### npm

These are the steps for the publisher.

`packages/fence-mcp` is not published as is. [scripts/npm.mjs](scripts/npm.mjs) stages only what goes out, under the name
`tommie-fence-mcp` (the local bundle, the documents and the notices for bundled works; not the public entry point). The original
`package.json` stays `private: true`.

```sh
npm run build --workspace=fence-mcp -- --production
npm run npm:stage --workspace=fence-mcp             # stages the contents in .build/npm/tommie-fence-mcp
npm pack --dry-run ./.build/npm/tommie-fence-mcp    # lists what would be published
```

Pushing a `fence-mcp-v<version>` tag makes [release.yml](../../.github/workflows/release.yml) publish the same version after it
creates the Release. It does so only while the repository variable `NPM_PUBLISH` is `true`. No key is stored: it authenticates with
npm Trusted Publishing. Set this up once:

1. Stage as above and run `npm publish ./.build/npm/tommie-fence-mcp` by hand to take the name
2. In the package settings on npmjs.com, register `tommie-jp/tommie-fence` and `release.yml` as the Trusted Publisher,
   and allow `npm publish` (otherwise only `npm stage publish` is accepted)
3. In the GitHub repository variables (Settings → Secrets and variables → Actions → Variables), add `NPM_PUBLISH` = `true`

### Licences of what is bundled

fence-mcp itself is MIT ([LICENSE](LICENSE)). The desktop extension (`.mcpb`), however, **ships its dependencies
inside it**, and some of those carry licences with more conditions than MIT.

| Bundled | Licence | Used for |
| --- | --- | --- |
| libvips ([`@img/sharp-libvips-*`](https://github.com/lovell/sharp-libvips); inside `@img/sharp-win32-x64` on Windows) | LGPL-3.0-or-later | Baking PNGs. Used by sharp |
| [`sharp`](https://sharp.pixelplumbing.com/) | Apache-2.0 | Baking PNGs |

- `server/sim-worker.mjs`, which runs simulations, contains eecircuit-engine (MIT) and, inside it, ngspice 47 (modified BSD;
  `numparam` and KLU are LGPL-2). The foundry model files, which a fence cannot use, are left out. The notices are in
  `server/THIRD_PARTY.md`
- The other dependencies are under permissive licences such as MIT, Apache-2.0, ISC and BSD. So are
  the ones compiled into the bundle (`server/server.cjs`), such as `yaml`, `zod` and the MCP SDK.
- Every bundled package is included **unmodified**, with its own licence file, under `node_modules/`.
  The full licence texts are the `LICENSE` (`LICENCE`) files in `node_modules/<name>/` inside the `.mcpb`.
- The exact versions are in [package-lock.json](../../package-lock.json). The source is what npm
  serves for that version (`npm pack <name>@<version>`); the GPL and LGPL packages also publish the
  source of the same version in their repositories.
- libvips (LGPL) is not compiled into the bundle. It is a separate file (a shared library;
  `libvips-42.dll` on Windows) that sharp loads.
- Because **a GPL-3.0 component is shipped along**, anyone who redistributes the `.mcpb` follows the terms of GPL-3.0 as well (keep the licence text, keep the source obtainable).

If you only install the local version with `npm ci`, or build and run the container of the public
version yourself, npm puts the dependencies on your own machine, and the conditions for distributors
written here do not apply.

## Input

`fence_check` and `fence_render` take the document in exactly one of these ways
(`fence_compare` reads two or more figures, so `markdown` or `path`).

- `markdown` — one Markdown document with fences. All nine kinds are read
- `kind` and `source` — the body of one fence (YAML)
- `path` — a local file (`.md` or `.yaml`). The neighbouring `data:` files and part cards
  (`*.part.yaml`) are found the same way the CLI finds them. **Local server only**
- `path` with a KiCad schematic (`.kicad_sch`) — it is turned into one circuit fence, then checked or drawn. `fence_check`
  also returns the fence. No file is written: to keep the result in a document, or to turn a fence into a `.kicad_sch`, use
  the CLI (`circuit-fence from-kicad`, `to-kicad`) or the VS Code commands. The public server does not accept schematics:
  they run to hundreds of thousands of characters, too much to pass through the model

For fences that read a neighbouring file through `data:` (vna, scope, spectrum, graph), pass
the names and contents in `files`.

**Part cards** (`*.part.yaml`), which give pin names to models the tables do not have, are passed as
names and contents in `cards` (circuit / breadboard / perfboard). With `path` the neighbouring cards
are found the way the CLI finds them, so `cards` is not written. Passing `cards` to `fence_parts`
looks up the parts on those cards too.

The local version can also search the **official KiCad symbols** (about 23,000) through `fence_parts`. Build the index first
with `part-card kicad-fetch` or `part-card kicad-index`
([guide, in Japanese](https://github.com/tommie-jp/tommie-fence/blob/main/packages/part-card/README.ja.md#kicad-の記号を探す)).
With an index, symbols that are not copied into the workspace are drawn too, and the result names them.
The public server does the same when the library is placed on it (`FENCE_MCP_KICAD`; the [container](#container) image includes it).
A local server without an index, and a public server without the library, say that the KiCad symbols were not searched when a search finds nothing.
**The symbols are drawn only inside that MCP server.** To keep a document, copy them into `.tommie-fence/kicad/` (the VS Code preview and the CLI draw copied symbols only).

`kind` is one of `circuit` `breadboard` `perfboard` `copper` `vna` `scope` `spectrum`
`graph` `logic`, or the short fence spellings `bread` `perf`.

## Limits

The amount one call can hold is capped ([src/core/limits.ts](src/core/limits.ts)).

- 400,000 characters per Markdown document, 100,000 per fence, 100 figures read
- 8 `files` (1 MB each), 50 `cards`, 50 `same` entries
- `fence_examples` lists up to 30 examples for a search (the first 8 with lines to copy)
- `fence_parts` returns every column for up to 8 parts. With more hits it lists names only, up to 60
- At most 4 figures returned per call. Draw a long document one figure at a time with `figure`
- PNGs are baked at a scale that keeps the longer side within 2576 px and one image within 4784 tokens
  (a 28 px square is one token), the size Claude reads without downscaling. SVG as text up to 120,000 characters
  (600,000 with `standalone`, which adds a backdrop and sets the ink colour so the SVG can be viewed on its own).
  The in-conversation view shows the PNG first and then swaps in the standalone SVG, so zooming stays sharp
- A long guide returns its table of contents. Pick a section with `section`. For a word that is in no heading, the lines that mention it are shown, from up to 6 sections
- A check result is cut at 60 entries per kind of finding per figure (unreadable places, notices,
  ERC, readings), 30,000 characters per figure and 120,000 characters overall. When it is cut, it
  says so and gives the original count (an input repeating one mistake over tens of thousands of
  lines produces a result many times its own size). The summary line keeps the real counts
- `fence_simulate` runs for up to 10 seconds per call, 500,000 points, 4 million steps and 300 parts per run, and sweeps up to 4 parts and
  64 combinations ([limits.ts of fence-sim](../fence-sim/src/core/limits.ts))
- The layout check (`layout`) returns up to 200 findings. Once it reaches that, it does not look at the
  remaining figures and says how many are left (findings grow with the square of the number of wires)

## Testing from an outside AI

[docs/testing.ja.md](docs/testing.ja.md) (Japanese) is a procedure for having the AI in a real client
(Claude Duet, Claude Code in VS Code and so on) call the tools, with a prompt to paste into that AI. It makes
the AI report, in a numbered table, whether the tools are visible, whether results and pictures reach the AI,
and the range of characters and lengths a figure accepts (accepted and refused characters, invisible
characters, the 24- and 60-character boundaries).

To look without an AI in between, use MCP Inspector. `npm run inspector` runs the tool list and the main calls
(16 checks) through the Inspector CLI (`-- --url <address>` for the public version). The same document has the
commands for single calls and for starting the web UI. It is not part of CI.

## Scoring what AIs draw (benchmark)

The same tasks are given to AI command-line tools (Claude Code, GitHub Copilot, Codex and others), and the figures
they return are scored by a program. The tasks, scoring rules and results are in
[benchmark/](benchmark/README.ja.md) (Japanese); the figures are in the
[list of results](benchmark/reports/README.md) (Japanese). The aim is not to rank AIs but to find and fix
the places where they stumble (the guide, the examples, the error messages).

## Measuring speed

All measurements start from one command, `npm run bench` in the repository root. Without arguments it lists the
kinds; `npm run bench -- all` runs every one that uses no AI quota (drawing speed, memory, bundle size, all KiCad symbols).

```sh
npm run bench -- speed                          # local version (rebuilds, starts and measures it)
npm run bench -- speed --public                 # public version (about 2 minutes)
npm run bench -- speed --url http://127.0.0.1:8787/mcp # a public version you run yourself
npm run bench -- speed --size large --runs 1    # the large figures only, once
```

It passes 27 bundled examples (9 kinds × 3 sizes) to `fence_render` one at a time and reports the time
until the whole reply has arrived. No AI is involved. `--json` prints JSON. If any figure fails to
draw, the exit code is 1.

- **Times for the public version include the network.** The time of an empty round trip is printed below the table
- The public version has a rate limit, so the calls are kept to 90 per minute

Local version, measured on 2026-12-25 (fence-mcp 0.23.1, ms, median of 3) in WSL2 on the development PC while
other work was running. The numbers can double with the machine and its load, so measure again on the same machine
when comparing. The public version has not been measured since TeX was removed from schematics.

| Kind | small | medium | large |
| --- | ---: | ---: | ---: |
| circuit | 21 | 101 | 193 |
| breadboard | 104 | 282 | 548 |
| perfboard | 36 | 71 | 1029 |
| the other 6 kinds | 35–49 | 39–77 | 46–138 |

## Load testing

```sh
FENCE_MCP_RATE_PER_MINUTE=100000 FENCE_MCP_PORT=8788 node packages/fence-mcp/dist/http.cjs   # a server just for the test
npm run bench -- load --url http://127.0.0.1:8788/mcp                         # 1 → 2 → 4 → 8 → 16 → 32 users, 3 minutes each
npm run bench -- load --url http://127.0.0.1:8788/mcp --users 1,4 --duration 30 --think 0
```

Finds how many people can use a public version at the same time. Each simulated user holds its own MCP
session and repeats what an AI does when it draws one figure — `fence_guide` (sometimes with
`doc: drawing`), `fence_examples`, `fence_check` 2–4 times, `fence_render` 1–2 times — on a random
one of the 27 bundled examples, with 2–10 seconds of "thinking" between calls (`--think`). Schematics get
a different title each time so the server cannot return a figure it has already drawn. No AI is involved.

The number of users goes up step by step. After each step it prints the calls, the p95 wait, the
failures by kind (`429`, `503`, `busy`, `timeout`, `5xx`, `tool`, `render`, `other`, with the first
message of each kind) and stops at the first step whose p95 is over `--p95` (3000 ms) or whose failure
rate is over `--error-rate` (1 %); `--keep-going` runs every step. `--json` prints JSON.

- **Point it at a server just for the test, not at one people are using.** It refuses the public
  version's address unless `--production` is given
- **Lift the rate limit on that server** (`FENCE_MCP_RATE_PER_MINUTE`). All users come from one address,
  so the per-address limit would otherwise be what is measured
- If the server needs a key, put it in the environment variable `FENCE_MCP_KEY` (sent as `Authorization: Bearer`)
- Run it on the same machine (and with the same container limits) as the real server. Watch memory with
  `docker stats` while it runs: a container near its memory limit is about to be killed
- After a failed call it waits 1 second before going on, so a refusing server is not flooded

## Text in PNGs

PNGs are baked with sharp. At start-up the server writes a fontconfig file to a temporary folder that
points `sans-serif` to Noto Sans CJK JP (if the machine lacks it, whatever font it has is used).
If `FONTCONFIG_FILE` is already set, it is used as is.

**On Windows, a `FONTCONFIG_FILE` set after start-up has no effect.** Text then comes out in another font,
so whoever starts the server has to pass it. The desktop extension
and the npm package (from 0.34.0) do this themselves ([mcpb/fonts.conf](mcpb/fonts.conf)). When starting from the repository,
register `dist/start.cjs` instead of `dist/server.cjs` to get the same settings. To use other fonts, set `FONTCONFIG_FILE`
in the `env` of the MCP client to your own configuration.
SVG output is not affected.

## Layout

```text
src/core/    pure functions that do not know the SDK (check, render, guide and example lookup)
src/host/    the parts that touch files and PNG
src/tools.ts the tool table (names, arguments, descriptions)
src/server.ts registers the table with the MCP SDK
src/stdio.ts the local entry point
src/start.ts the npm entry point (on Windows it starts the local version with the font settings)
src/http.ts  the public entry point (reads the settings and starts listening, nothing more)
src/httpServer.ts the public listener (routes, limits, rate, log)
src/toolWorker.ts the thread the tools run on in the public version (src/host/toolThread.ts starts and stops it)
src/words/   what the AI reads (tool and argument descriptions), in Japanese and English
src/view/    the in-conversation figure view (bundled into one HTML page; only main.ts touches the DOM)
plugin/      the plugin (connection to the public version and the workflow skill)
mcpb/        the desktop extension definition (manifest.json)
scripts/mcpb.mjs stages the contents of the desktop extension
scripts/npm.mjs stages the contents of the npm package
scripts/bench.mjs measures drawing speed (the list of figures is in bench-lib.mjs)
```

An entry point passes a host to `createServer` and connects it to its transport. Without `local`,
the tools have no `path` argument (the public version passes none).

```sh
npm run check --workspace=fence-mcp   # typecheck and tests (including one that starts the bundled server and talks to it)
```

## Third-party data

The `kicad` part of the circuit fence (rendered by this server) draws symbols from the
[KiCad Symbol Libraries](https://gitlab.com/kicad/libraries/kicad-symbols). Verbatim copies of the selected symbols are
bundled; they are licensed under CC-BY-SA 4.0 with the KiCad library exception
([notice](https://github.com/tommie-jp/tommie-fence/blob/main/packages/kicad-symbols/NOTICE.md)).
Under that exception, drawings rendered from them are not required to carry the license.
