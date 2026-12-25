import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boardDoubtsOf, boardTipsOf } from './boardTips.ts';
import { checkDocument } from './check.ts';
import { parts } from './parts.ts';

const V1 = '  V1:\n    type: device\n    at: top\n    label: 電源 5V\n    pins: ["+", "-"]';
const board = (parts: readonly string[], wires: readonly string[]): string =>
  ['board: half', 'parts:', V1, ...parts.map((part) => `  ${part}`), 'wires:', ...wires.map((wire) => `  - ${wire}`)].join('\n');
const FEED = ['V1.+ -- +t2 red', 'V1.- -- -t3 black'];
const LED = board(['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red'], [...FEED, '+t5 -- a5 red', 'a12 -- -t12 black']);

const textOf = (source: string): string =>
  checkDocument({ whole: false, name: 'x.md', markdown: ['```bread', source, '```'].join('\n') }).text;

describe('ブレッドボード図の助言', () => {
  it('手本どおりの図には何も言わず、直す所はないと言う', () => {
    expect(boardTipsOf(LED)).toEqual([]);
    expect(boardDoubtsOf(LED)).toEqual([]);
    expect(textOf(LED)).toContain('直す所はありません。');
  });

  it('同じ列に挿せば要らない線を、動かす列の数まで言う。同じ線を斜めとは重ねて言わない', () => {
    const tips = boardTipsOf(board(
      ['R1: resistor a5 a10 330', 'D1: led b12(A) b13(K) red'], [...FEED, '+t5 -- a5 red', 'a10 -- b12', 'c13 -- -t13 black'],
    ));
    expect(tips).toHaveLength(1);
    expect(tips[0]).toContain('a10 -- b12 は要りません');
    expect(tips[0]).toContain('D1 を 2 列左へ');
  });

  it('3 つ以上のピンが集まる線は、要らないとは言わない。斜めなら空いた行を言う', () => {
    const tips = boardTipsOf(board(
      ['R1: resistor b5 b10 330', 'D1: led c14(A) c16(K) red', 'D2: led d10(A) d12(K) red'],
      [...FEED, '+t5 -- a5 red', 'a10 -- b14', 'a16 -- -t16 black', 'a12 -- -t12 black'],
    ));
    expect(tips).toEqual([expect.stringMatching(/a10 -- b14 が斜めに走っています。同じ行にして - (a10 -- a14|e10 -- e14) /)]);
  });

  it('レールを通らない電源の線を言い、下の半分へはレールどうしの線も書く', () => {
    const tips = boardTipsOf(board(
      ['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red'], ['V1.+ -- a5 red', 'e12 -- f12', 'V1.- -- j12 black'],
    ));
    expect(tips).toHaveLength(1);
    expect(tips[0]).toContain('- +t5 -- a5 red');
    expect(tips[0]).toContain('- -t30 -- -b30 black');
  });

  it('電源の線の色を言う。負の電源の青には言わない', () => {
    expect(boardTipsOf(LED.replace('+t5 -- a5 red', '+t5 -- a5')).join()).toContain('赤 (red)にします: +t5 -- a5');
    expect(boardTipsOf(LED.replace('-t12 black', '-t12 red')).join()).toContain('黒 (black)にします');
    expect(boardTipsOf(LED.replace('-t12 black', '-t12 blue'))).toEqual([]);
  });

  it('レールの無い基板では、電源を列へ直に入れてよい', () => {
    expect(boardTipsOf(LED.replace('board: half', 'board: mini').replace('V1.+ -- +t2 red', 'V1.+ -- a5 red')
      .replace('V1.- -- -t3 black', 'V1.- -- a12 black').replace(/\n {2}- \+t5.*\n.*$/, ''))).toEqual([]);
  });

  it('読めない図には何も言わない', () => {
    expect(boardTipsOf('parts: [')).toEqual([]);
    expect(boardDoubtsOf('parts: [')).toEqual([]);
  });
});

describe('ブレッドボード図の、動かないかもしれない所', () => {
  it('電源の来ていない下のレールから引いた線を言う', () => {
    const doubts = boardDoubtsOf(board(['U1: dip8 @ e12 NE555'], [...FEED, '+t12 -- a12 red', '-b12 -- j12 black']));
    expect(doubts).toEqual([expect.stringContaining('レール -b に電源が来ていません (U1.GND')]);
    expect(doubts[0]).toContain('- -t30 -- -b30 black');
    expect(boardDoubtsOf(board(['U1: dip8 @ e12 NE555'], [...FEED, '-t30 -- -b30 black', '+t12 -- a12 red', '-b12 -- j12 black']))).toEqual([]);
  });

  it('IC の電源と GND の空きを、使う側のレールで言う', () => {
    const doubts = boardDoubtsOf(board(['U1: dip8 @ e12 NE555', 'R1: resistor j14 j19 1k'], [...FEED, '+t12 -- a12 red']));
    expect(doubts.join('\n')).toContain('U1.GND がどこにもつながっていません');
    expect(doubts.join('\n')).toContain('- -b12 -- j12 black');
  });

  it('溝の反対側に挿した線を言う', () => {
    const doubts = boardDoubtsOf(LED.replace('a12 -- -t12', 'j12 -- -t12'));
    expect(doubts).toEqual([expect.stringMatching(/D1\.K \(d12\) がどこにも.*同じ列の j12 に線が来ていますが/)]);
    expect(textOf(LED.replace('a12 -- -t12', 'j12 -- -t12'))).toContain('まだ完成ではありません');
  });

  it('短絡した部品と、抵抗を共用する並列の LED を言う', () => {
    expect(boardDoubtsOf(LED.replace('wires:', 'wires:\n  - c5 -- c10')).join()).toContain('R1 の両端が同じネット');
    const shared = board(['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red', 'D2: led c10(A) c12(K) red'], [...FEED, '+t5 -- a5 red', 'a12 -- -t12 black']);
    expect(boardDoubtsOf(shared)).toEqual([expect.stringContaining('D1 と D2 が並列')]);
  });

  it('電源の短絡は、たどった線とぶつかった列を言い、同じネットの部品の短絡は重ねて言わない', () => {
    const doubts = boardDoubtsOf(board(['R1: resistor b12 b20 330', 'R2: resistor c12 c20 1k'], [...FEED, '+t12 -- a12 red', '-t12 -- a12 black', 'a20 -- +t20 red']));
    expect(doubts).toHaveLength(1);
    expect(doubts[0]).toContain('電源 V1 の + と − が短絡しています');
    expect(doubts[0]).toContain('V1.+ -- +t2 → +t12 -- a12 → -t12 -- a12 → V1.- -- -t3');
    expect(doubts[0]).toContain('12 列の上 (a〜e 行)');
  });

  it('動かない所がある間は、見た目の助言と崩れの場所を言わず、結論を構造化した結果の notes にも載せる', () => {
    const source = board(['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red'], [...FEED, '+t5 -- a10 red', 'a12 -- -t12 black']);
    const { report } = checkDocument({ whole: false, name: 'x.md', markdown: ['```bread', source, '```'].join('\n') }, {}, { layout: true });
    expect(report.notes[0]).toContain('まだ完成ではありません');
    expect(report.figures[0]?.tips).toEqual([]);
    expect(report.layout?.findings).toEqual([]);
  });

  it('IC のピンの穴を、上の行と下の行に分けて言う', () => {
    expect(textOf('board: half\nparts:\n  U1: dip8 @ e12 NE555')).toContain('上の行 VCC(8) e12、DISCH(7) e13、THRES(6) e14、CONT(5) e15 / 下の行 GND(1) f12、TRIG(2) f13、OUT(3) f14、RESET(4) f15');
    expect(parts({ query: 'NE555' }).report.parts[0]?.breadboard).toContain('U1: dip8 @ e12 NE555 (上の行 VCC(8) e12');
  });

  it('カソードどうしをつないだだけで GND へ下ろし忘れた LED を言う', () => {
    const open = board(['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red', 'R2: resistor b16 b20 330', 'D2: led d20(A) d22(K) red'],
      [...FEED, '+t5 -- a5 red', '+t16 -- a16 red', 'e12 -- e22']);
    expect(boardDoubtsOf(open)).toEqual([expect.stringMatching(/D1 と D2 に電流が流れません。カソードの側/)]);
    expect(boardDoubtsOf(`${open}\n  - a12 -- -t12 black`)).toEqual([]);
  });

  it('同じ題の回路図とつなぎ方が違えば、確かめるときに言う', () => {
    const circuit = 'title: 回路図01 LED\nparts:\n  V1: battery 1,1 1,3 5\n  R1: resistor 1,1 3,1 330\n  D1: led 3,1 5,1 red\nwires:\n  - 5,1 |- 1,3';
    const markdown = (source: string): string => ['```circuit', circuit, '```', '```bread', `title: 図01 LED\n${source}`, '```'].join('\n');
    const doubtsIn = (source: string): readonly string[] => checkDocument({ whole: false, name: 'x.md', markdown: markdown(source) }).report.figures[1]!.doubts;
    expect(doubtsIn(LED)).toEqual([]);
    expect(doubtsIn(LED.replace('+t5 -- a5', '+t5 -- a10')).join()).toContain('1 枚目の回路図とつなぎ方が違います');
  });

  it('レールから斜めに渡す線は、使う側のレールの同じ列をすすめる', () => {
    const [tip] = boardTipsOf(LED.replace('+t5 -- a5', '+t9 -- a5'));
    expect(tip).toContain('+t9 -- a5 → - +t5 -- a5 red');
  });

  it('崩れの多い図は、つなぎ方が正しくても完成と言わない', () => {
    // 溝をまたぐ抵抗の組を、斜めの線で輪につなぐ。
    const cols = [6, 7, 8, 9];
    const wires = [...FEED, '+t5 -- a5 red', 'a12 -- -t12 black', ...cols.flatMap((col) => [`c${col} -- g${col + 14}`, `g${col} -- c${col + 14}`])];
    const loops = cols.flatMap((col) => [`RA${col}: resistor e${col} f${col} 1k`, `RB${col}: resistor e${col + 14} f${col + 14} 1k`]);
    expect(textOf(board(['R1: resistor b5 b10 330', 'D1: led d10(A) d12(K) red', ...loops], wires))).toMatch(/図の崩れが \d+ 件あり、配線を目で追えません/);
  });

  it('555 のコンデンサーを充電する道が無い図を言い、抵抗をつなげば言わない', () => {
    const timer = (wire: string): string => board(
      ['U1: dip8 @ e12 NE555', 'R1: resistor b5 b9 10k', 'R2: resistor c9 c13 68k', 'C1: capacitor/electrolytic b14 b19 10u'],
      [...FEED, '+t12 -- a12 red', '-t10 -- a10 black', 'e10 -- f10', 'j10 -- j12 black', '+t5 -- a5 red', '-t19 -- a19 black', 'g13 -- g17', 'f17 -- e17', 'd17 -- d14', wire],
    );
    expect(boardDoubtsOf(timer('+t25 -- a25 red')).join()).toContain('充電する道がありません。U1.TRIG、U1.THRES のネットには C1.1');
    expect(boardDoubtsOf(timer('a13 -- a14')).join()).not.toContain('充電する道');
  });

  it('線の無い部品の見本では言わない', () => {
    expect(boardDoubtsOf('board: half\nparts:\n  U1: dip8 @ e12 NE555\n  R1: resistor b20 b25 1k')).toEqual([]);
  });
});

describe('ユニバーサル基板の図', () => {
  const perf = (parts: readonly string[], wires: readonly string[]): string => ['```perf', 'board: 5x7cm', 'parts:',
    '  V1:', '    type: device', '    at: -c1', '    pins: "- +"', ...parts.map((part) => `  ${part}`),
    'wires:', '  - V1.- -- a1 black', '  - V1.+ -- a2 red', ...wires.map((wire) => `  - ${wire}`), '```'].join('\n');
  const reportOf = (markdown: string) => checkDocument({ whole: false, name: 'x.md', markdown }, {}, { layout: true }).report;

  it('電源の短絡と、充電する道の無いコンデンサーを言う', () => {
    expect(reportOf(perf([], ['a1 -- a2'])).figures[0]!.doubts.join()).toContain('電源 V1 の + と − が短絡しています');
    const open = perf(['U1: dip8 j9 NE555', 'C1: capacitor p6 r6 10u'], ['m10 -- p6', 'r6 -- a1']);
    expect(reportOf(open).figures[0]!.doubts.join()).toContain('充電する道がありません');
  });

  it('IC のピンの穴を言う', () => {
    const [row] = reportOf(perf(['U1: dip8 j9 NE555'], [])).figures[0]!.pins;
    expect(row?.pins.find(({ name }) => name === 'GND')).toMatchObject({ at: 'm9', side: 'bottom' });
    expect(parts({ query: 'NE555' }).report.parts[0]?.perfboard).toContain('U1: dip8 j9 NE555 (上の行 VCC(8) j9');
  });

  it('「はじめの 1 枚」の見本には、読めない所も動かない所も無く、完成と言わない理由も無い', () => {
    const markdown = readFileSync(new URL('../../../perfboard-fence/docs/00-quickstart.md', import.meta.url), 'utf8');
    const report = reportOf(markdown);
    expect(report.ok).toBe(true);
    expect(report.figures.flatMap(({ doubts, erc, notices }) => [...doubts, ...erc, ...notices])).toEqual([]);
    expect(report.notes.join()).not.toContain('まだ完成ではありません');
  });
});

describe('ブレッドボードの「はじめの 1 枚」', () => {
  it('見本は 2 枚とも、直す所が 1 つも無い', () => {
    const markdown = readFileSync(new URL('../../../breadboard-fence/docs/00-quickstart.md', import.meta.url), 'utf8');
    const { text } = checkDocument({ whole: false, name: '00-quickstart.md', markdown });
    expect(text).toContain('図 2 枚を確かめました');
    expect(text).toContain('直す所はありません。');
  });
});
