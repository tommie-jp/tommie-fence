import { describe, expect, it } from 'vitest';
import { checkDocument } from '../check.ts';
import { boardDoubtsOf } from '../boardTips.ts';
import { randomOf } from './solve.ts';
import { flawsOf, tidiedOf } from './tidy.ts';

/** つなぎ方は正しいが、線が IC と抵抗の上を行き来する図。 */
const TANGLED = `# 押すと光るタイマー
title: 図01 混んだ図
board: half
parts:
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
  U1: dip8 @ e12 NE555
  RA: resistor c6 c11 10k
  RB: resistor d13 d18 68k
  C1: capacitor/electrolytic b20(+) b23(-) 10u
  C2: capacitor/ceramic c24 c26 10n
  R1: resistor h14 h19 300 cap=above
  D1: led i19(A) i21(K) red
wires:
  - V1.+ -- +t1 red
  - V1.- -- -t2 black
  - +t6 -- a6 red
  - +t12 -- a12 red
  - -b12 -- j12 black
  - -t23 -- a23 black
  - -b21 -- j21 black
  - +t1 -- +b1 red
  - -t30 -- -b30 black
  - +b15 -- j15 red
  - a11 -- a13 red
  - d18 -- d16 green
  - d16 -- d14 green
  - d14 -- d20 green
  - f13 -- g13 green
  - g13 -- g16 green
  - g16 -- f16 green
  - f16 -- e16 green
  - e16 -- d16 green
  - e15 -- d24 green
  - d26 -- d23 green`;

const check = (source: string) => checkDocument({ whole: false, name: '図', markdown: ['```bread', source, '```'].join('\n') });
const netsOf = (source: string): string[] => check(source).report.figures[0]!.netlist
  .map(({ refs }) => [...refs].sort().join(' ')).sort();

describe('置き方の案', () => {
  const tidied = tidiedOf(TANGLED);

  it('つなぎ方を変えずに、崩れを減らす', () => {
    expect(flawsOf(TANGLED, undefined)).toBeGreaterThan(10);
    expect(tidied?.after).toBeLessThan(3);
    expect(netsOf(tidied!.source)).toEqual(netsOf(TANGLED));
    expect(boardDoubtsOf(tidied!.source)).toEqual([]);
  });

  it('題・注釈・IC の行は書いたまま残し、部品は値と向きの印を保つ', () => {
    for (const line of ['# 押すと光るタイマー', 'title: 図01 混んだ図', '  U1: dip8 @ e12 NE555']) expect(tidied!.source).toContain(line);
    expect(tidied!.source).toMatch(/C1: capacitor\/electrolytic [a-j]\d+\(\+\) [a-j]\d+\(-\) 10u/);
    expect(tidied!.source).not.toContain('cap=above');
  });

  it('同じ図には、いつも同じ案を返す', () => {
    expect(tidiedOf(TANGLED)).toEqual(tidied);
    expect(randomOf(7)()).toBe(randomOf(7)());
  });

  it('案を渡すと、もう案は出ない', () => {
    expect(tidiedOf(tidied!.source)).toBeNull();
  });

  it.each([
    ['重ねた基板やレールの無い基板', TANGLED.replace('board: half', 'board: mini')],
    ['穴を指す注釈のある図', `${TANGLED}\nnotes:\n  - at: b5\n    text: ここ`],
    ['信号の出る機器がつながる図', TANGLED.replace('["+", "-"]', '["+", "-", "SIG"]')],
  ])('%sでは案を出さない', (_, source) => {
    expect(tidiedOf(source)).toBeNull();
  });

  it('fence_check が、文面と構造化した結果の両方で案を渡す', () => {
    const { text, report } = check(TANGLED);
    expect(text).toContain('置き方の案');
    expect(report.figures[0]?.tidied?.source).toBe(tidied!.source);
    expect(report.notes.join('\n')).toContain('tidied.source');
  });

  it('崩れが無くても、助言の残る図には案を出し、結論で助言に触れる', () => {
    const slanted = `board: half\nparts:\n  V1:\n    type: device\n    at: top\n    label: 5V\n    pins: ["+", "-"]\n  R1: resistor b5 b10 330\n  D1: led d10(A) d12(K) red\nwires:\n  - V1.+ -- +t1 red\n  - V1.- -- -t2 black\n  - +t5 -- a5 red\n  - -t14 -- a12 black`;
    const { report } = check(slanted);
    expect(report.notes.join('\n')).toContain('見やすくする助言と図の崩れは、置き方の案に差し替えると');
    expect(report.figures[0]?.tidied?.after).toBe(0);
  });

  it('動かない所のある図には、案を付けない', () => {
    const broken = TANGLED.replace('- e15 -- d24 green', '- +t15 -- a15 red');
    const { report } = check(broken);
    expect(report.figures[0]?.doubts.join('\n')).toContain('U1.CONT が U1.VCC に直につながっています');
    expect(report.figures[0]?.tidied).toBeUndefined();
  });
});
