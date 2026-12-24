import { describe, expect, it } from 'vitest';
import { checkDocument } from '../check.ts';
import { renderDocument } from '../render.ts';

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

  it('案を返すときは、ピンの名前が読めないというエラーと、仮の穴の指摘を並べない', () => {
    const [figure] = first.figures;
    expect([...figure!.errors, ...figure!.notices, ...figure!.erc].join('\n')).not.toMatch(/そんな機器はありません|当た|つながっていません/);
    expect(figure!.errors.length).toBeLessThanOrEqual(1);
    // ネットリストは、書いたつなぎ方のとおり (仮の穴のものではない)。
    const nets = figure!.netlist.map(({ refs }) => refs);
    expect(nets.find((refs) => refs.includes('U1.TRIG'))).toEqual(expect.arrayContaining(['U1.THRES', 'R2.2']));
    expect(first.layout).toBeUndefined();
  });

  it('無いピンを書いたら、その部品のピンの名前を言う', () => {
    const { notes, figures } = check(tag, fence([...PINS, 'U1.TRG -- R3.1']));
    expect(notes.join('\n')).toContain('U1.TRG (U1 のピンは GND・TRIG・OUT');
    expect(figures[0]?.tidied).toBeUndefined();
  });

  it('つなぐ相手を間違えた線は、案を返す前に、書いた線をたどって言う', () => {
    const { notes, figures } = check(tag, fence([...PINS, 'V1.- -- U1.TRIG']));
    expect(figures[0]?.tidied).toBeUndefined();
    expect(figures[0]?.doubts.join('\n')).toContain('C1 の両端が、書いた線でつながって短絡しています: 「U1.TRIG -- C1.+」 → 「V1.- -- U1.TRIG」 → 「C1.- -- V1.-」');
    expect(figures[0]?.doubts.join('\n')).toContain('U1.TRIG が GND に直につながっている');
    expect(notes[0]).toContain('まだ完成ではありません');
    expect(notes.join('\n')).toContain('その線だけを直します');
    expect(notes.join('\n')).not.toContain('線を全部ピンの名前だけで書き直す');
  });

  it('fence_render は、仮の穴ではなく、穴を決めた図を描いて、その全文を返す', async () => {
    const doc = { whole: false as const, name: '図', markdown: [`\`\`\`${tag}`, fence(PINS), '```'].join('\n') };
    const { report } = await renderDocument(doc, {}, { format: 'svg' } as Parameters<typeof renderDocument>[2], {} as Parameters<typeof renderDocument>[3]);
    expect(report.ok).toBe(true);
    expect(report.figures[0]?.doubts).toEqual([]);
    expect(report.figures[0]?.errors).toEqual([]);
    expect(report.figures[0]?.svg).toContain('<svg');
    expect(report.figures[0]?.netlist.find(({ refs }) => refs.includes('U1.TRIG'))?.refs).toEqual(expect.arrayContaining(['U1.THRES', 'C1.1']));
    // CONT が空いたままのユニバーサル基板は、つなぎ忘れの検査が残るので、まだ完成ではない。
    if (tag === 'bread') expect(report.answer).toContain('U1: dip8 @');
    expect(report.answer ?? '').not.toContain('U1.TRIG -- U1.THRES');
  });

  it('線の来ていない 2 ピンの部品がある図は、名前だけでは決めない', () => {
    expect(check(tag, fence(PINS.slice(0, -1))).figures[0]?.tidied?.basis).not.toBe('pins');
  });
});

it('短絡した基板図に、ピンの名前で書く方法をすすめる', () => {
  const { notes } = check('bread', bread(['V1.+ -- +t1 red', 'V1.- -- -t2 black', '+t12 -- a12 red', '-t13 -- a13 black']));
  expect(notes.join('\n')).toContain('線を全部ピンの名前だけで書き直す');
});

it('案を返した図に、自分で置き直せとは言わない', () => {
  const crossed = perf(['V1.+ -- a2 red', 'V1.- -- a1 black', 'a2 -- j2 red', 'j2 -- j9 red', 'a1 -- m1 black', 'm1 -- m9 black', 'a2 -- a5 red', 'a5 -- b5 red',
    'b9 -- d9 yellow', 'd9 -- d10 yellow', 'd10 -- j10 yellow', 'c14 -- d14 yellow', 'd14 -- d10 yellow', 'c18 -- t18 green', 't18 -- t10 green', 't10 -- m10 green',
    'j11 -- g11 green', 'g11 -- g18 green', 'e14 -- g14 green', 'e16 -- v16 black', 'v16 -- v1 black', 'v1 -- m1 black', 'm11 -- p11 blue', 'p11 -- p12 blue',
    'p16 -- s16 yellow', 's16 -- s5 yellow', 's5 -- r5 yellow', 'r7 -- v7 black', 'm12 -- m15 red', 'm15 -- a15 red', 'a15 -- a5 red']);
  const { notes, figures } = checkDocument({ whole: false, name: '図', markdown: ['```perf', crossed, '```'].join('\n') }, {}, { layout: true }).report;
  expect(figures[0]?.tidied?.basis).toBe('drawing');
  expect(notes.join('\n')).toContain('まだ完成ではありません');
  expect(notes.join('\n')).not.toContain('部品と線を置き直してから');
});
