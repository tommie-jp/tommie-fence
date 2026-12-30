import { describe, expect, it } from 'vitest';
import { checkDocument } from '../check.ts';
import { perfFlawsOf, tidiedPerfOf } from './perf.ts';
import { route, runsOf } from './route.ts';

/** つなぎ方は正しいが、線が IC と抵抗の上を通る図。 */
const TANGLED = `# 点滅する LED
title: 図01 混んだ基板
board: {size: 5x7cm, slots: on}
points:
  GND: a1
  VCC: a2
  TIMING: g11
parts:
  V1:
    type: device
    at: -c1
    label: 電源 5V
    pins: "- +"
  U1: dip8 j9 NE555
  RA: resistor c4 c8 10k
  RB: resistor e4 e8 68k
  C1: capacitor/electrolytic g14 g18 10u
  C2: capacitor g4 g8 10n
  R3: resistor q4 q8 330
  D1: led q10 q12 red
wires:
  - V1.+ -- VCC red
  - V1.- -- GND black
  - a2 -- b2 red
  - b2 -- b7 red
  - b7 -- c7 red
  - c7 -- c4 red
  - b7 -- j7 red
  - j7 -- j9 red
  - j7 -- m7 red
  - m7 -- m12 red
  - a1 -- b1 black
  - b1 -- b18 black
  - b18 -- m18 black
  - m18 -- m9 black
  - j10 -- d10 yellow
  - d10 -- d8 yellow
  - d8 -- c8 yellow
  - d8 -- e4 yellow
  - e8 -- f8 green
  - f8 -- f11 green
  - f11 -- g11 green
  - g11 -- j11 green
  - g11 -- m10 green
  - g11 -- g14 green
  - m11 -- p11 blue
  - p11 -- p4 blue
  - p4 -- q4 blue
  - q8 -- q10 yellow
  - q12 -- r12 black
  - r12 -- r18 black
  - r18 -- m18 black
  - g4 -- j4 purple
  - j4 -- j12 purple
  - g8 -- g9 black
  - g9 -- g18 black`;

const check = (source: string) => checkDocument({ whole: false, name: '図', markdown: ['```perf', source, '```'].join('\n') });
const netsOf = (source: string): string[] => check(source).report.figures[0]!.netlist.map(({ refs }) => [...refs].sort().join(' ')).sort();

describe('線の道', () => {
  const grid = { rows: 8, cols: 8 };

  it('ほかのネットの穴と部品の胴を避け、曲がり角で切った線にする', () => {
    const terminals = [{ row: 4, col: 2, net: 0 }, { row: 4, col: 7, net: 0 }, { row: 4, col: 4, net: 1 }];
    const routed = route(grid, terminals, [{ top: 3, left: 5, bottom: 5, right: 5 }], [0, 1]);
    const runs = runsOf(grid, terminals, routed);
    expect(routed.crossings).toBe(0);
    expect(runs.every(({ from, to }) => from.row === to.row || from.col === to.col)).toBe(true);
    const cells = routed.paths.get(0)!.flat();
    expect(cells).not.toContain(4 * 10 + 4);
    expect(cells).not.toContain(4 * 10 + 5);
  });

  it('囲まれた穴へは、線に直角に渡る', () => {
    const terminals = [{ row: 4, col: 1, net: 0 }, { row: 4, col: 8, net: 0 }, { row: 1, col: 4, net: 1 }, { row: 8, col: 4, net: 1 }];
    expect(route(grid, terminals, [], [0, 1]).crossings).toBe(1);
  });
});

describe('ユニバーサル基板の置き方の案', () => {
  const { text, report } = check(TANGLED);
  const tidied = report.figures[0]?.tidied;

  it('つなぎ方を変えずに、崩れを減らす', () => {
    expect(perfFlawsOf(TANGLED, undefined)).toBeGreaterThan(10);
    expect(tidied?.after).toBeLessThan(6);
    expect(netsOf(tidied!.source)).toEqual(netsOf(TANGLED));
    expect(check(tidied!.source).report.ok).toBe(true);
    expect(text).toContain('```perf');
  });

  it('題・電源の線・部品の値は書いたまま残し、行き先の消えた points: は消す', () => {
    for (const line of ['title: 図01 混んだ基板', '  GND: a1', '  - V1.+ -- VCC red']) expect(tidied!.source).toContain(line);
    expect(tidied!.source).toMatch(/U1: dip8 [a-x]\d+ NE555/);
    expect(tidied!.source).not.toContain('TIMING');
  });

  it('入れ子で書いた IC は、holes: の行の穴だけを書き替える', () => {
    // ピンの名前に、穴の番地と同じ綴り (`j9`) を混ぜる。
    const block = ['  U1:', '    type: dip8', '    pins: [GND, j9, OUT, RESET, CTRL, THR, DIS, VCC]', '    holes: [j9]'].join('\n');
    const nested = TANGLED.replace('  U1: dip8 j9 NE555', block);
    const plan = tidiedPerfOf(nested);
    expect(plan?.source).toMatch(/ {2}U1:\n {4}type: dip8\n {4}pins: \[GND, j9, OUT, RESET, CTRL, THR, DIS, VCC\]\n {4}holes: \[[a-x]\d+\]\n/);
    expect(netsOf(plan!.source)).toEqual(netsOf(nested));
  });

  it('案を渡し直すと、完成でよいと言う', () => {
    expect(check(tidied!.source).report.notes.join('\n')).toMatch(/直す所はありません/);
  });

  it('穴を指す注釈のある図と、崩れの少ない図では、案を出さない', () => {
    expect(tidiedPerfOf(`${TANGLED}\nnotes:\n  - note c4 ここ`)).toBeNull();
    expect(tidiedPerfOf('board: 5x7cm\nparts:\n  R1: resistor c4 c8 330')).toBeNull();
  });
});
