# fence-check

Counts layout faults in `circuit` / `breadboard` / `perfboard` fences — the things a
reader trips over but a parser never sees:

1. `overlap` — two part bodies overlap
2. `wire-part` — a wire runs through a part body (wires that end on one of the part's pins are fine)
3. `crossing` — two wires cross mid-way; `junction4` — four arms meet at one point (schematics only).
   At the tip of an IC pin the short line into the box is an arm too
4. `caption` — a part's caption overlaps a body (its own or another), a wire, or another caption;
   `caption-gap` — two captions sit on one line less than 4 px apart, so they read as one word
   (the amount is the gap in px, 0 when they touch). On a schematic the value `240 µH` followed
   straight away by the next part's name reads as `240 µHVC1`
5. `wire-pin` — a wire runs over a hole that holds something else: a pin of a part, or the end of another wire
   (breadboard; the amount is the number of holes). A wire routed half a hole aside is fine.
   On a schematic: a wire runs over the tip of an IC pin of another net (or a pin nothing is wired to),
   named `U1.TRIG`. It reads as a joint and is not one. A wire over a pin of its own net is a T, and fine.
   Perfboards are left out: a bare wire running along the pins of its own net is normal there,
   and the scene does not carry nets yet
6. `device-side` — a wire from an off-board device box crosses the ravine in the middle of the breadboard,
   i.e. the box sits on the far side from the holes it goes to. Put the box on the side of its holes.
   One finding per wire; when the same box also has wires that stay on its side, the box serves both
   halves and the finding is `?` (split the box in two, or move an end — a person decides)
7. `wire-overlap` — two wires run on top of each other: parallel, at most 2 px apart, for 10 px or more
   (the amount is the shared length). One line hides the other, which `crossing` cannot see.
   Wires that share an end are left out (they meet at the same hole or node, so they are one net).
   Lanes the breadboard router lays side by side are 4 px apart and read as two wires, so they are fine.
   Wires on the same net (into the same strip of holes) are left out too, where the scene knows the nets
8. `power-branch` — a power or GND wire between a hole and a rail bends (breadboard only; the amount is
   the number of bends). Run it as one vertical line from the pin's column to the rail. Wires from an
   off-board supply or instrument, and wires joining two rails, may bend

It draws nothing itself. Each fence's core returns the geometry it drew with
(`scenesOfCircuit` / `scenesOfBreadboard` / `scenesOfPerfboard`, type `Scene` in fence-kit),
so the check measures exactly what the picture shows.

```bash
npm run build -w fence-check
node packages/fence-check/dist/cli.cjs <markdown or directory...> [--json] [--only circuit,breadboard,perfboard] [--min <px>] [--top <n>]
    [--baseline <json> [--allow <json>] [--write]]
```

One line per finding:

```text
01-circuits/01-basics/03-rc-charge.md:84 breadboard 図2 スイッチで充電・放電を切り替える wire-part wire(d16-g16) × S1 32px
```

- A wire is named by its two ends as written (`wire(d16-g16)`, `wire(3,1-Q1.collector)`, `wire(AD.1+-a3)`);
  a second wire with the same ends is `wire(d16-g16)#2`. Adding a wire does not rename the others.
  `caption:ID` is a caption (on a schematic, the part's name); `value:ID` is a part's value on a
  schematic; `ID(body)` is the caption's own part.
- A trailing `?` marks an uncertain finding — on a schematic, or a `device-side` box serving both halves.
  On a schematic, positions come from the address grid and two-terminal symbol sizes are estimated.
  Schematic captions (names and values) are checked where the schematic's drawer placed them; their
  widths are estimated from an advance table, and a caption is not held against its own estimated body.
- Wires to pins of multi-terminal parts (`Q1.C`) and the bodies of those parts take their positions from
  the schematic's own drawer (the same anchors it ends the wires at). A wire whose end the drawer does
  not know is counted as `skipped wires`, not checked.
- Without `--baseline` the exit code is 0 whatever is found (a fault makes a figure hard to read, not unreadable).
  Bad arguments or unreadable baseline files exit 2.

`--json` prints `{ summary, findings, failures }` with the same fields as the text line.

## Baseline: fail only on new faults

A book with hundreds of known faults cannot wait until they are all fixed before the check guards
new figures. Record today's findings once and fail only on findings that are not in that record:

```bash
fence-check . --json > fence-check.json                # once: today's findings are the baseline
fence-check . --baseline fence-check.json --write      # once more: rewrite it one finding per line
fence-check . --baseline fence-check.json              # from then on: only new findings, exit 1 if any
fence-check . --baseline fence-check.json --write      # after fixing figures: drop what has gone
```

- A finding is matched by **file, figure title, sheet, kind, a and b** — not by line number or amount,
  so adding a paragraph above a figure or a 1 px change in drawing does not make a finding new.
  Keys are counted: if the same two wires now cross twice instead of once, the second crossing is new.
- `--write` only removes. It writes the current lines (current line numbers and amounts) of the findings
  still present, sorted by key, one per line, so `git diff` reads as the list of fixed findings.
  A finding is never added to the baseline this way.
- A new finding that is meant to stay goes in the allow list, with a reason:

  ```json
  { "allow": [
    { "file": "a.md", "title": "図3 比較", "sheet": null, "kind": "crossing", "a": "wire(a1-a9)", "b": "wire(c3-g3)", "reason": "the crossing is the point of the figure" }
  ] }
  ```

- New findings marked `?` (estimated positions on schematics) are listed but never fail the run.
- When a new kind of check is added, take the baseline again with `--json` (the only time it grows).

## compare: do the figures draw the same circuit?

A schematic, a breadboard figure and a perfboard figure of one circuit should have the same netlist.
`compare` reads one Markdown file, takes the netlists the cores derive (`circuit` / `breadboard` /
`perfboard` / `copper`), and says where they differ: a missing wire, a wire that goes to the wrong
pin, two nets shorted together.

```bash
node packages/fence-check/dist/cli.cjs compare <markdown> [--figures <line,line,...>] [--base <line>]
    [--same <base name=this figure's name>]... [--json]
```

- With no options, figures **with the same title** are paired (a leading `回路図03` / `図03` is dropped
  before comparing), and the schematic is the base. Figures with different titles are never paired by
  guessing — comparing two different circuits would report differences that are not faults.
  Pick them with `--figures` (the line of each fence's opening mark) and `--base`.
- Only pins present in both figures are compared. A part that exists in one figure only (a power
  symbol, a label, an off-board supply) is listed, not counted as a mismatch.
- A two-pin part drawn the other way round is recognised and reported as flipped. Pin names that differ
  only by convention are read across (`+ -` and `1 2`, `A K` and `1 2`, transistor pin names and their
  initials). Pins that connect to nothing in both figures agree.
- A part with a different name in each figure (`U1` and `MCU`), or pins named differently (`Vout` and
  `3`), are left out and named. Tell it they are the same with `--same U1=MCU` or
  `--same U1.Vout=U1.3` (the base figure's name on the left).
- It says "同じ回路です" (the same circuit) only when nothing was left out. Otherwise it says the compared
  part agreed and lists what was not compared.

Exit code: 0 when no pair has a mismatch, 1 when a pair has one or there is no pair at all,
2 for bad arguments or an unreadable file. The messages are in Japanese, like the cores'.
`--json` prints the pairs with the same fields.
