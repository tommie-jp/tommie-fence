import { GIVEN_LIMITS, SIM_LIMITS } from 'fence-sim';
import { LIMITS } from '../core/limits.ts';
import type { Words } from './types.ts';

const WORKFLOW = ' Workflow: fence_guide → (fence_examples, fence_parts) → write → fence_check → (fence_compare) → fence_render.';

const JAPANESE = ' The guides and the check messages are written in Japanese (the same wording as the tommie-fence CLI); read them as they are and answer the user in the user\'s language.';

export const EN: Words = {
  instructions: (simulates) => [
    'tommie-fence turns YAML written in Markdown code fences into electronics figures: schematics, breadboard layouts, perfboard layouts, copper-clad board drawings and instrument screens.',
    ' The syntax is its own, so before writing a fence read the guide with fence_guide and look at a similar example with fence_examples.',
    ' For an ordinary schematic, breadboard or perfboard diagram, the one-page quickstart that fence_guide returns for kind: circuit, breadboard or perfboard is enough; for the other kinds and for complicated figures also read doc: drawing (drawing conventions and a checklist).',
    ' After writing, verify with fence_check (netlist, unreadable lines, electrical rule check, readability tips, pin addresses); once it says nothing is left to fix, draw once with fence_render and you are done.',
    ...(simulates ? [' A schematic can be simulated with fence_simulate (operating point, gain, waveforms, distortion, noise, temperature and more, and part values swept to choose one).'] : []),
    ' Every tool is read-only and changes nothing.',
    JAPANESE,
  ].join(''),
  guide: {
    title: 'How to write tommie-fence',
    description: [
      'Returns how to write tommie-fence (YAML in Markdown code fences that draws schematics, breadboard layouts, board layouts and instrument screens).',
      ' Always read this before writing a fence: the syntax is its own and cannot be guessed.',
      ' doc: drawing holds the conventions that make a figure readable (layout, wire colors, part values) and a checklist (write it together with kind).',
      ' Without kind it returns the versions (fence-mcp and the ngspice it simulates with), the figure kinds and the workflow; with kind it returns the cheat sheet (for circuit, breadboard and perfboard, a one-page quickstart that is enough to start writing); a long guide returns its table of contents, so pick a section with section.',
      ' The guides are written in Japanese.',
    ].join(''),
    kind: 'Figure kind. Omit it to get the list of kinds and the workflow',
    doc: 'Guide name (cheatsheet, syntax, drawing, ...; drawing is the drawing conventions and checklist). Write it together with kind. Omit it for the cheat sheet (quickstart for circuit, breadboard and perfboard)',
    section: 'Heading of the section to read, as shown in the table of contents (a part of it, a key name such as wires, or an English word such as annotations also matches). For a word that is in no heading, the lines that mention it and their sections are returned. Write it together with kind',
  },
  examples: {
    title: 'tommie-fence examples',
    description: [
      'Looks up tommie-fence examples (every one is known to pass the check).',
      ' Without kind it lists all kinds; kind lists that kind\'s examples; kind and name return one example; query searches by words, in English or Japanese (several words such as LED switch return the examples that have all of them in one figure first, with the lines to copy).',
      ' When unsure how to write something, copying a similar example is the reliable way.',
    ].join(''),
    kind: 'Figure kind. Omit it to list all kinds',
    name: 'Example name as shown in the list (a number such as 05 also matches). Returns the example text',
    query: 'Words to search for (a part, the name of a circuit, a key: LED switch, low pass, analysis: tran). Words separated by spaces must all match',
    file: 'Name of a neighbouring file an example reads (.csv, .s2p, ...). Returns its contents',
  },
  doc: {
    markdown: `One Markdown document that contains fences (up to ${LIMITS.markdownChars} characters). Every fence in it is checked`,
    kind: 'Figure kind, when passing source',
    source: 'Body of one fence (YAML, without the ``` lines)',
    name: 'Name used in the result headings (a file name, for example)',
    files: `Neighbouring files that data: reads, as name → contents (up to ${LIMITS.files}). Used by vna / scope / spectrum / graph`,
    cards: `Part cards, as name (74LS00.part.yaml) → contents (up to ${LIMITS.cards}). They give pin names to part numbers missing from the built-in table. Used by circuit / breadboard / perfboard`,
    lang: 'Language of the words inside the figure (default: en on this server)',
    path: 'Path of a local file (.md, .yaml, or a KiCad schematic .kicad_sch). Neighbouring data: files and part cards (.tommie-fence/parts/) are read too. Use it instead of markdown / source',
  },
  check: {
    title: 'Check fences',
    description: [
      'Checks tommie-fence fences and returns the netlist (which pins are connected), readings, unreadable lines, notices and the electrical rule check (ERC); for schematics and breadboards also places that may not work and readability tips, and where the pins are (schematics: column,row for drawing straight wires; breadboards: the hole of each IC pin). It does not draw.',
      ' Pass one Markdown document (markdown) or one fence (kind and source).',
      ' The messages are the same as the tommie-fence CLI check command, in Japanese. Line numbers are lines of the document you passed.',
      ' After writing a fence, always check it with this before showing it to a person.',
      WORKFLOW,
    ].join(''),
    layout: 'true lists each layout problem (overlapping parts, wires crossing parts, wires crossing each other, colliding labels) with its place and how to fix it. Without it only the number of problems is given. circuit / breadboard / perfboard only',
  },
  compare: {
    title: 'Compare figures of the same circuit',
    description: [
      'Compares the netlists of figures that draw the same circuit (schematic, breadboard layout, board layout) and returns the number of matching nets, the pin groups that do not match, parts found on one side only, and what was left out of the comparison.',
      ' After writing a board layout, use this to confirm it is wired like the schematic (it finds missing wires, wrong destinations and shorts, and also different part values, parts left out and parts named differently).',
      ' Pass one Markdown document (markdown). By default figures with the same title (ignoring a leading "回路図03" / "図03") are paired and the schematic is the base. Choose figures with different titles using figures and base.',
      ' When a part is named differently between figures (U1 vs MCU) or a pin is named differently (Vout vs 3), it is left out and listed by name; tell the tool they are the same with same and it compares them.',
      ' Power symbols are compared with the supply drawn on the board. Things that exist on one side only, such as labels, are not compared. Say "the circuits are the same" only when nothing was left out.',
    ].join(''),
    figures: 'Which figures to compare, by position (1-based, the same numbers as index in fence_check). Omit it to pair figures with the same title',
    base: 'Position of the base figure. Omit it for the schematic (or the first figure if there is none)',
    same: 'Same things under different names, written as "name in the base figure=name in the compared figure". Parts as "U1=MCU", pins as "U1.Vout=U1.3". The right side is the name exactly as written in the compared figure (if the part is named differently too, "V1.1=PS.+")',
  },
  parts: {
    title: 'Look up the parts table',
    description: [
      'Looks up, by part number or by word (English or Japanese), the table of parts whose pins are named automatically when you write the part number (ICs, transistors, regulators, modules, microcontroller boards).',
      ' Returns the part numbers and aliases you can write, the kind to write in a fence (dip8, transistor, pico, ...), the pin names in order, what the part does, notes and the source that was checked.',
      ' Transistor pin order (E C B or E B C) and IC pin numbers differ by part number. Do not write them from memory; look them up here.',
      ' If the machine running the server has an index of the official KiCad library, it also returns matching symbols you can draw in a schematic (kicad 5,4 Library/Symbol).',
      ' Parts written by their kind (LED, resistor, switch, ...) come back as lines to copy into a fence. A part number with maker or package letters (SN74HC00N, LM358DR) is found too, and the result says when another spelling was used. Omit query to list the table. A part number missing from the table can be added with a part card (cards).',
    ].join(''),
    query: 'Part number or search words (NE555, 2SC1815, op-amp, NPN, pico, LED). Words separated by spaces must all match. Omit it to list the table',
  },
  render: {
    title: 'Draw fences',
    description: [
      'Checks tommie-fence fences and then draws them, returning PNG images (default) or SVG text. The check result (the same text as fence_check) is returned with it.',
      ` At most ${LIMITS.images} figures are returned per call. For a document with many figures, draw one at a time with figure.`,
      ' Schematics (circuit) draw in about 0.1 s each too.',
      WORKFLOW,
    ].join(''),
    figure: `Which figure to draw (1-based). Omit it for the first ${LIMITS.images}`,
    format: 'png (default, returned as images) or svg (returned as text, and also in figures[].svg of the structured result)',
    scale: `PNG scale factor (default ${LIMITS.scale.default}). The long side is capped at ${LIMITS.maxSide}px and one image at ${LIMITS.maxTokens} tokens (when it would exceed them the scale is lowered and the result says so)`,
    standalone: 'With format: svg, make the SVG viewable on its own (adds a backdrop and sets the line colour). Use it when the file is to be kept',
  },
  simulate: {
    title: 'Simulate a schematic (ngspice)',
    description: [
      'Runs a schematic (circuit fence) through ngspice and returns the operating point (DC voltages and currents), the gain peak and −3 dB frequencies, waveform levels and distortion, spectra, noise, temperature curves, poles and zeros, part sensitivities or S-parameters, a graph fence of the result and the netlist. Use it instead of working the circuit out in your head.',
      ' Run the simulation with this tool even if your own environment has ngspice or Python; otherwise the figure and the numbers come from different text. The ngspice version used is in the reply and in the text below the result graph.',
      ' Pass one schematic (source) or a whole Markdown document (markdown; pick one with figure when it holds several schematics).',
      ' Say what to run with analysis or in the spice: section of the fence; with neither, only the netlist is returned. The syntax is in fence_guide, kind: circuit, section: spice.',
      ' The output is the terminal (port) named out. The input is the wave source (sine and so on) when there is exactly one.',
      ' To choose part values, sweep them, compare the rows (the DC output voltage as well as the gain), then call again with the chosen values. That returns the schematic with the values replaced; draw it and the result graph with fence_render.',
      ' It can run resistors, capacitors, inductors, sources, diodes, transistors, FETs, op-amps, transformers and common ICs (LM358, LM324, TL07x, TL08x, LM741, NE5532, NJM4556A, MCP6001/2/4, the comparators LM393 and LM339, NE555, TLC555, 78xx, 78Lxx, LM317, the UJTs 2N2646 and 2N2647; simple models with typical values). KiCad symbols (kicad) of the same parts run too (write the value after the symbol: "R1: kicad 5,3 Device/R 1k"). A part number without a model runs on a standard model (pass the maker\'s .model in models if you have it). Other ICs and microcontroller boards are refused; to look at the circuit around one, write "U1: state=off" in spice: and it is left out. Whatever was added, substituted or left out is said in the notes.',
      ' The result is a calculation on models, not a measurement of a real circuit.',
    ].join(''),
    figure: 'Which figure to simulate (1-based, the same number as index in fence_check). Can be omitted when there is only one schematic',
    analysis: 'What to run: "op" (operating point), "ac dec 50 10 1M" (50 points per decade, 10 Hz to 1 MHz), "tran 1u 5m" (5 ms in 1 µs steps; the source needs a frequency), "dc V1 0 5 0.1" (V1 from 0 to 5 V; a second source may follow, and temp in place of a source sweeps temperature), "fft 1u 20m" (spectrum), "noise dec 10 10 100k" (noise), "disto dec 5 100 100k" (distortion), "sp dec 20 1M 1G" (S-parameters), "pz" (poles and zeros), "tf" (DC gain, input and output resistance), "sens" (part sensitivities). 1M means one mega. Omit it to use analysis: in the spice: section',
    values: 'Part values to replace: ID to value (R3 to "2.2k", C1 to "10u"). The schematic with the values replaced is returned too',
    sweep: `Values to sweep: ID to a list (R3 to ["1k","2.2k","4.7k"]). Up to ${SIM_LIMITS.sweepParts} parts and ${SIM_LIMITS.combos} combinations. Use values you can buy (E24, E12)`,
    models: `Part models: part number to one .model statement (BAS16 to ".model BAS16 D(IS=2.52n N=1.752 RS=0.568)") or to a .subckt ... .ends (with the .model, .param, .func and inner .subckt it uses in the same text). Use the same name as the value in the figure or model= in spice:. When the .subckt pins are not named like the pins in the figure (1 2 3, for example), write "Q1: nodes=E,B1,B2" in spice:, listing the figure's pin names in the order of the .subckt pins. Take that order from the comments in the model or the publisher's documents, never by guessing. To use a single-channel model for an IC with several channels, separate the groups with ; (nodes=1IN+,1IN-,VCC,GND,1OUT;2IN+,2IN-,VCC,GND,2OUT). Expressions are read. The .model types are D, NPN, PNP, NMOS, PMOS, NJF, PJF and VDMOS. Here, and only here, numbers are read the SPICE way (1M is one milli, 1MEG one mega). Up to ${GIVEN_LIMITS.models}. Never make up model numbers, and check that the publisher's terms allow the use and sending the model to this server`,
  },
  guideResource: (reading, kind) => `Guide for ${kind} (${reading}), in Japanese`,
  view: {
    title: 'tommie-fence figure',
    description: 'A view that shows the figures drawn by fence_render inside the conversation (view only; figures can be zoomed)',
  },
};
