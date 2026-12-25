# Using tommie-fence from an AI

日本語: [introduction.ja.md](introduction.ja.md)

**tommie-fence** is a set of nine Markdown code fences for writing electronics figures as text
(schematics, breadboard layouts, perfboard layouts, copper, instrument screens, waveforms, logic).
**fence-mcp** is the MCP server that lets an AI use the nine.

An AI asked to write a fence guesses the syntax. With this server connected, the AI
**reads the guide before writing, checks its own work after writing, and looks at the picture**.
It can fix its own mistakes before a person ever sees them.

## What the AI can do

| What | Tool |
| --- | --- |
| Read the guide, and the conventions that make a figure readable | `fence_guide` |
| Find examples that are known to pass the checks | `fence_examples` |
| Look up pin names from a part number | `fence_parts` |
| Check what it wrote (netlist, unreadable lines, inspection) | `fence_check` |
| Compare a schematic with its board layout: are they the same circuit? | `fence_compare` |
| Draw it and look (PNG or SVG) | `fence_render` |
| Run a schematic through ngspice | `fence_simulate` |

Every tool is read-only; none of them changes a file.

## Example

Hand a fence the AI wrote to `fence_check` and the netlist comes back. The text is Japanese: it is
the same text each fence's command line (`check`) prints. The first line says "read without problems".

```text
入力 (6 行目): 読めました
  ネットリスト:
    N1  : B1.1, R1.1
    GND : B1.2, D1.2, G1
    N2  : R1.2, D1.1

図 1 枚を確かめました。読めなかった所はありません。
```

Misspell one key (`wirez:` for `wires:`) and the result names the line and what could not be
read ("unknown key: wirez"), and shows which pin was left floating (`N3 : D1.2`). The AI reads
this and fixes the fence itself.

```text
入力 (6 行目): 1 件読めませんでした
  ネットリスト:
    N1  : B1.1, R1.1
    GND : B1.2, G1
    N2  : R1.2, D1.1
    N3  : D1.2
  circuit: 14 行目: 知らないキーです: wirez (title / points / parts / wires / notes / style / expect が使えます)
      wirez:
      ^^^^^

図 1 枚を確かめました。読めなかった所が 1 件あります。
```

The tool descriptions can be English (`FENCE_MCP_LANG=en`, or `?lang=en` on the address of the
public version). The result text, the guides and the examples stay Japanese.

## Ways to try it

| Way | What to do |
| --- | --- |
| The public address | Register `https://fence-mcp.tommie.jp/mcp` as a connector in claude.ai or with any MCP client ([steps in claude.ai](../README.md#registering-it-as-a-connector-in-claudeai)) |
| Plugin | `claude plugin marketplace add tommie-jp/tommie-fence`, then `claude plugin install tommie-fence@tommie-fence` |
| Desktop extension | Install `tommie-fence-<version>.mcpb` from the settings of Claude Desktop ([how](../README.md#desktop-extension-mcpb); figures are drawn on your own machine) |
| npm (**planned**, not published yet) | The steps will be added when it is published. **Until then, do not install a package named `tommie-fence-mcp`** (the name is not registered yet. Node.js 20 or later; [other clients](../README.md#local-use-stdio); figures are drawn on your own machine) |
| From the repository | "Local use" in [README.md](../README.md) |

## What the public version does not have

- **No sign-in.** It asks for no name and no email address
- **Nothing is written to disk.** Schematics alone are remembered in memory, up to 100 drawn
  results, so that the same figure is not drawn twice (not who sent it; gone when the server
  stops). The log holds one line per request (time, tool name, how long it took and the like) and
  never the contents of a figure
- **It does not read local files.** Only the local version has the `path` argument
- There are limits on how much one call may carry and how many calls a minute one client may make
  ("Limits" in [README.md](../README.md))

## Not there yet, not verified yet

- The in-conversation figure view is **view only**. There is no tool yet for editing a figure
  inside the view (ask the AI, or follow "Open in the playground")
- The view is verified in Claude Desktop on Windows. For other clients it is only tested against the official implementation
- The desktop extension is verified in Claude Desktop on Windows. macOS is not supported for now (untested)
