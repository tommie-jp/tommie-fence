# Part cards — add a part without writing code

[English](README.md) | [日本語](README.ja.md)

> **Experimental.** The card format may change even after the VS Code extension reaches 1.0
> ([compatibility](../../docs/compatibility.md)).

Write a model number in a fence (`U1: dip14 e5 74LS00`) and the pin names are looked up in the parts table and printed
on the figure. A part that is not in the table can be added with one **part card** (`*.part.yaml`) — no code, no build.

A card carries no drawing. Its look is one the fences already have (DIP, single row, TO-92, TO-220, an off-board
device box, a two-row board).

```yaml
# .tommie-fence/parts/74LS00.part.yaml
models: [74LS00, SN74LS00, SN74LS00N]   # the first spelling is the canonical one
package: dip14                          # dipN / sipN / transistor/to92 / regulator/to220 / device / board
role: quad 2-input NAND                 # shown in the parts list
pins: [1A, 1B, 1Y, 2A, 2B, 2Y, GND, 3Y, 3A, 3B, 4Y, 4A, 4B, VCC]
source: TI SN74LS00 (SDLS025), pin diagram (N)   # required: where the order was checked
```

- Put cards in `.tommie-fence/parts/` in the workspace. The VS Code preview redraws on save, and mistakes in a card
  show in the Problems panel with their line.
- `part-card check <dir>` checks the fields and the pin-name rules and builds the part in all three fences;
  `part-card preview <card>` writes the SVGs. **Compare them with the data sheet's pin diagram** — no tool can tell
  whether the order is right.
- `part-card vendor-kicad <library/symbol>` copies a KiCad symbol (and its parent) into `.tommie-fence/kicad/`, so a circuit
  figure can draw it with `U1: kicad 5,4 Sensor_Temperature/LM75B`. On a machine that has the index (`part-card kicad-fetch`),
  the VS Code desktop extension, the `circuit-fence` and `fence-check` CLIs and the MCP server draw symbols that are not copied too,
  and say which ones they read; copy them to keep the document drawable elsewhere.
- `part-card search <words>` finds symbols in the official KiCad libraries (about 23,000) by model number, English
  description, pin name or common Japanese terms. Build the index once with `part-card kicad-fetch` (downloads about 12 MB
  from gitlab.com) or `part-card kicad-index` (uses an installed KiCad). Needs Node.js 22.13 or later.
- The fence CLIs read the cards too (`--cards <dir>`, `--no-cards`, `--strict-cards`).
- Local cards are read only by desktop VS Code and the CLIs. To make a part available everywhere (the web extension,
  the playground), move the card to `packages/fence-kit/parts/` and run `npm run cards` and `npm run rows`.

The full guide (fields, pin order per package, the naming rules) is in Japanese: [README.ja.md](README.ja.md).
Worked examples are the bundled cards in [packages/fence-kit/parts/](../fence-kit/parts/) (`chips/`, `discretes/`, `modules/`, `boards/`).
