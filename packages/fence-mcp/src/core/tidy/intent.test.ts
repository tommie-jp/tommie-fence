import { describe, expect, it } from 'vitest';
import { checkDocument } from '../check.ts';

const bread = (wires: readonly string[]): string => `board: half
parts:
  V1:
    type: device
    at: top
    label: 電源 5V
    pins: ["+", "-"]
  U1: dip8 @ e12 NE555
  R1: resistor b12 b13 10k
  R2: resistor c14 c18 68k
  C1: capacitor/electrolytic c24 c26 10u
  R3: resistor h12 h13 330
  D1: led h25(A) h27(K) red
wires:
${wires.map((wire) => `  - ${wire}`).join('\n')}`;
const perf = (wires: readonly string[]): string => bread(wires).replace('board: half', 'board: {size: 5x7cm, slots: on}').replace('at: top', 'at: -c1')
  .replace('["+", "-"]', '"- +"').replace('dip8 @ e12', 'dip8 j9').replace('c24 c26', 'e14 e16').replace('h25(A) h27(K)', 'r5 r7')
  .replace('b12 b13', 'b5 b9').replace('h12 h13', 'p12 p16');
const PINS = ['V1.+ -- U1.VCC', 'V1.- -- U1.GND', 'V1.+ -- U1.RESET', 'V1.+ -- R1.1', 'R1.2 -- U1.DISCH', 'U1.DISCH -- R2.1', 'R2.2 -- U1.THRES',
  'U1.TRIG -- U1.THRES', 'U1.TRIG -- C1.+', 'C1.- -- V1.-', 'U1.OUT -- R3.1', 'R3.2 -- D1.A', 'D1.K -- V1.-'];
const check = (tag: string, source: string) => checkDocument({ whole: false, name: '図', markdown: [`\`\`\`${tag}`, source, '```'].join('\n') }).report;

describe.each([['bread', bread], ['perf', perf]] as const)('%s: 線をピンの名前だけで書いた図', (tag, fence) => {
  const first = check(tag, fence(PINS));
  const tidied = first.figures[0]?.tidied;

  it('仮の穴が短絡していても、つなぎ方のとおりに置き方を決める', () => {
    expect(tidied?.basis).toBe('pins');
    expect(first.figures[0]?.doubts).toEqual([]);
    const second = check(tag, tidied!.source);
    expect(second.ok).toBe(true);
    expect(second.figures[0]?.doubts).toEqual([]);
    const nets = second.figures[0]!.netlist.map(({ refs }) => refs);
    expect(nets.find((refs) => refs.includes('U1.TRIG'))).toEqual(expect.arrayContaining(['U1.THRES']));
    expect(nets.find((refs) => refs.includes('U1.VCC'))).toEqual(expect.arrayContaining(['V1.+', 'U1.RESET']));
    expect(nets.find((refs) => refs.includes('U1.GND'))).not.toContain('U1.VCC');
    expect(second.notes.join('\n')).toContain('周期 約 1 秒');
  });

  it('無いピンを書いたら、その部品のピンの名前を言う', () => {
    const { notes, figures } = check(tag, fence([...PINS, 'U1.TRG -- R3.1']));
    expect(notes.join('\n')).toContain('U1.TRG (U1 のピンは GND・TRIG・OUT');
    expect(figures[0]?.tidied).toBeUndefined();
  });

  it('線の来ていない 2 ピンの部品がある図は、名前だけでは決めない', () => {
    expect(check(tag, fence(PINS.slice(0, -1))).figures[0]?.tidied?.basis).not.toBe('pins');
  });
});

it('短絡した基板図に、ピンの名前で書く方法をすすめる', () => {
  const { notes } = check('bread', bread(['V1.+ -- +t1 red', 'V1.- -- -t2 black', '+t12 -- a12 red', '-t13 -- a13 black']));
  expect(notes.join('\n')).toContain('線を全部ピンの名前だけで書き直す');
});
