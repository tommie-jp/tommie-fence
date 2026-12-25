import { describe, expect, it } from 'vitest';
import { boardDoubtsOf } from './boardTips.ts';
import { checkDocument } from './check.ts';
import { missingPins } from './neededPins.ts';

const FEED = ['V1.+ -- +t2 red', 'V1.- -- -t3 black'];
const device = (id: string, pins: string, label = '電源 5V'): string => `  ${id}:\n    type: device\n    at: top\n    label: ${label}\n    pins: ${pins}`;
const V1 = device('V1', '["+", "-"]');
const bread = (parts: readonly string[], wires: readonly string[], rest = '', boxes: readonly string[] = [V1]): string =>
  ['board: full', 'parts:', ...boxes, ...parts.map((part) => `  ${part}`), 'wires:', ...wires.map((wire) => `  - ${wire}`), rest].join('\n');

const circuitDoubts = (parts: readonly string[], wires: readonly string[], rest = ''): readonly string[] => {
  const source = ['parts:', ...parts.map((part) => `  ${part}`), 'wires:', ...wires.map((wire) => `  - ${wire}`), rest].join('\n');
  const [figure] = checkDocument({ whole: false, name: 'x.md', markdown: ['```circuit', source, '```'].join('\n') }).report.figures;
  // 読めない図には何も言わない。「言わない」を確かめる試験が、書き間違いで通らないようにする。
  expect(figure!.ok, source).toBe(true);
  return figure!.doubts;
};

/** LED をトランジスターで点ける、正しい図。 */
const PARTS = ['R1: resistor b5 b10 330', 'D1: led c10(A) c14(K) red', 'Q1: transistor d14(C) d15(B) d16(E) 2SC1815', 'R2: resistor b15 b20 10k'];
const WIRES = [...FEED, '+t5 -- a5 red', 'a16 -- -t16 black', '+t20 -- a20 red'];
const without = (wire: string): string => bread(PARTS, WIRES.filter((one) => one !== wire));

describe('ブレッドボードの、つなぎ忘れとずれた線', () => {
  it('正しい図には言わない。レールへ行く線があれば、電源を描かない図でもつないである', () => {
    expect(boardDoubtsOf(bread(PARTS, WIRES))).toEqual([]);
    expect(boardDoubtsOf(bread(['R1: resistor a5 a10 330', 'D1: led c10(A) c12(K) red'], ['+t5 -- b5 red', 'a12 -- -t12 black'], '', []))).toEqual([]);
  });

  it('トランジスターの空いたピンを、穴まで言う', () => {
    expect(boardDoubtsOf(without('a16 -- -t16 black'))).toEqual([expect.stringContaining('Q1.E (d16) がどこにもつながっていません')]);
  });

  it('機器の空いたピンを言う。電源なら、来ていないレールも言う', () => {
    const said = boardDoubtsOf(without('V1.+ -- +t2 red')).join('\n');
    expect(said).toContain('V1.+ がどこにもつながっていません');
  });

  it('何も挿さっていない列で終わる線を言う', () => {
    const said = boardDoubtsOf(bread(PARTS, WIRES.map((wire) => wire.replace('-- a5 red', '-- a6 red'))));
    expect(said).toContainEqual(expect.stringContaining('線 +t5 -- a6 の端 a6 に、つなぐ相手がいません。6 列の上 (a〜e 行)'));
    expect(said).toContainEqual(expect.stringContaining('R1.1 (b5) がどこにもつながっていません'));
  });

  it('わざと空けた所 (points: の名前・注釈で名指した列) には言わない', () => {
    const touch = [...WIRES, 'e15 -- e30 green'];
    expect(boardDoubtsOf(bread(PARTS, touch))).toHaveLength(1);
    expect(boardDoubtsOf(bread(PARTS, touch, 'points:\n  touch: e30'))).toEqual([]);
    expect(boardDoubtsOf(bread(PARTS, touch, 'notes:\n  - text: 触れる点は 30 列'))).toEqual([]);
    expect(boardDoubtsOf(bread(PARTS, touch, 'notes:\n  - text: 触れる点は 3 列'))).toHaveLength(1);
  });

  it('使うオペアンプの空いた入力だけを言う。出力から戻した入力と、使わない回路には言わない', () => {
    const op = (wires: readonly string[]): string[] => boardDoubtsOf(bread(['U1: dip8 @ f30 LM358', 'R9: resistor j30 j40 10k', 'R8: resistor i40 i45 1k'],
      [...FEED, '+t30 -- a30 red', '-t45 -- -b45 black', 'j45 -- -b46 black', 'j33 -- -b33 black', ...wires]));
    expect(op(['g30 -- g31 green', 'j32 -- -b32 black'])).toEqual([]);
    expect(op(['g30 -- g31 green'])).toEqual([expect.stringContaining('U1.IN1+')]);
  });
});

describe('ブレッドボードの、電源の来ていないレール', () => {
  it('マイコンボードや AD の V+ から取るレールには言わない', () => {
    const ad = [device('AD', '[V+, GND]', 'AD3'), device('X', '["+", "-"]', '負荷')];
    expect(boardDoubtsOf(bread(['R1: resistor a5 a10 330'], ['AD.V+ -- +t1 red', 'AD.GND -- -t1 black', '+t5 -- b5 red', 'X.+ -- b10', 'X.- -- -t9 black'], '', ad))).toEqual([]);
  });

  it('VCC と書いた電源は、ほかに + の電源が無ければ送る側と見る', () => {
    const ps = [device('PS', '[VCC, GND]')];
    expect(boardDoubtsOf(bread(['R1: resistor a5 a10 330', 'D1: led c10(A) c12(K) red'], ['PS.VCC -- +t1 red', 'PS.GND -- -t1 black', '+t5 -- b5 red', 'a12 -- -t12 black'], '', ps))).toEqual([]);
  });

  it('センサーの VCC だけが来ているレールは言う', () => {
    const said = boardDoubtsOf(bread([], [...FEED, 'S1.VCC -- +b9 red', 'S1.GND -- -b9 black', 'S1.OUT -- a40', 'b40 -- -t40', '-t8 -- -b8 black'], '', [V1, device('S1', '[VCC, GND, OUT]', 'センサー')]));
    expect(said).toEqual([expect.stringContaining('レール +b に電源が来ていません')]);
  });

  it('ピンの並びを全部書いた基板の、使わないピンには言わない', () => {
    const mpu = device('M1', '[VCC, GND, SCL, SDA, XDA, XCL, AD0, INT]', 'MPU6050');
    expect(boardDoubtsOf(bread(['R1: resistor a30 +t30 10k', 'R2: resistor a34 +t34 10k'],
      [...FEED, 'M1.VCC -- +t9 red', 'M1.GND -- -t9 black', 'M1.SCL -- b30', 'M1.SDA -- b34'], '', [V1, mpu]))).toEqual([]);
  });
});

describe('回路図の、行き先の無い所', () => {
  const RC = ['IN: port 1,1', 'R1: resistor 2,1 4,1 1k', 'C1: capacitor 4,1 4,3 1u', 'G1: ground 4,4', 'OUT: port 6,1'];
  const LINES = ['1,1 -- 2,1', '4,1 -- 6,1', '4,3 -- 4,4'];

  it('正しい図には言わない', () => expect(circuitDoubts(RC, LINES)).toEqual([]));

  it('ずれた線の端と、残された端子を言う', () => {
    const said = circuitDoubts(RC, LINES.map((wire) => wire.replace('-- 6,1', '-- 7,1')));
    expect(said).toContainEqual(expect.stringContaining('線 4,1 -- 7,1 の端 7,1 に、つなぐ相手がいません'));
  });

  it('線の無い端子を言う', () => {
    expect(circuitDoubts(RC, LINES.slice(1))).toContainEqual(expect.stringContaining('IN (1,1 の端子の記号) がどこにもつながっていません'));
  });

  it('わざと開いた端 (そばの注釈・points: の名前) には言わない', () => {
    const open = [...LINES, '4,1 -- 4,0.5'].map((wire) => wire.replace('4,1 -- 4,0.5', '2,1 -- 2,3'));
    expect(circuitDoubts(RC, open)).toHaveLength(1);
    expect(circuitDoubts(RC, open, 'notes:\n  - text 2.2,3: 開放')).toEqual([]);
    expect(circuitDoubts(RC, open, 'points:\n  open: 2,3')).toEqual([]);
  });

  it('記号の見本 (どの部品にも届いていない線) には言わない', () => {
    expect(circuitDoubts(['Q1: npn 3,3', 'Q2: pnp 6,3'], ['1,3 -- Q1.B', '3,1 -- Q1.C', 'Q1.E -- 3,5', '5,3 -- Q2.B', '6,1 -- Q2.E', 'Q2.C -- 6,5'])).toEqual([]);
  });

  it('線の途中に乗る端は、つないである', () => {
    expect(circuitDoubts([...RC, 'R2: resistor 5,2 5,4 1k'], [...LINES, '5,1 -- 5,2', '5,4 -- 4,4'])).toEqual([]);
  });
});

/** 正しい図の見直しで、言い過ぎていた形。 */
describe('正しい図に、言い過ぎない', () => {
  const UNO = device('ARD', '[5V, 3V3, GND, D9, D10]', 'Arduino');
  const LED = ['R1: resistor a5 a10 330', 'D1: led c10(A) c12(K) red'];
  const board = (parts: readonly string[], wires: readonly string[], boxes: readonly string[], rest = ''): string[] => boardDoubtsOf(bread(parts, wires, rest, boxes));

  it('上と下で電圧の違う電源を使う図に、つなげと言わない', () => {
    const lower = ['R1: resistor j15 j20 1k', 'D1: led i20(A) i22(K) red'];
    const wires = ['V1.5V -- +t1 red', 'V1.GND -- -t1 black', '-t2 -- -b2 black', '+b15 -- i15 red', 'j22 -- -b22 black'];
    const uno = device('V1', '[5V, GND]', 'Arduino');
    expect(board(['J1: terminal2 j1 j3 12V入力', ...lower], [...wires, 'i1 -- +b1 red', 'i3 -- -b3 black'], [uno])).toEqual([]);
    expect(board(lower, [...wires, 'PS.VCC -- +b1 red', 'PS.GND -- -b3 black'], [uno, device('PS', '[VCC, GND]', '3.3V 電源')])).toEqual([]);
    expect(board(['J1: potentiometer j1 j2 j3 10k', ...lower], [...wires, 'i1 -- +t4 red', 'i2 -- +b2 red', 'i3 -- -b3 black'], [uno])).toEqual([]);
  });

  it('電源の来ていない + のレールは、電圧を確かめてからつなぐように言う', () => {
    const said = board(['R1: resistor j15 j20 1k', 'D1: led i20(A) i22(K) red'], [...FEED, '-t2 -- -b2 black', '+b15 -- i15 red', 'j22 -- -b22 black'], [V1]);
    expect(said).toEqual([expect.stringContaining('+t と同じ電圧で使うなら')]);
    expect(said[0]).toContain('違う電圧の電源を使うなら、つながずに');
  });

  it('プルアップの抵抗を、電源と取り違えない', () => {
    const bme = device('S1', '[VCC, GND, SCL, SDA]', 'BME280');
    const said = board(['R1: resistor j10 +b10 4.7k', 'R2: resistor j14 +b14 4.7k'],
      ['ARD.5V -- +t1 red', 'ARD.GND -- -t1 black', '-t2 -- -b2 black', 'S1.VCC -- +b5 red', 'S1.GND -- -b5 black', 'S1.SCL -- i10', 'S1.SDA -- i14', 'ARD.A5 -- h10', 'ARD.A4 -- h14'],
      [device('ARD', '[5V, GND, A4, A5]', 'Arduino'), bme]);
    expect(said).toEqual([expect.stringContaining('レール +b に電源が来ていません')]);
  });

  it('モジュールの、使わないピンには言わない。帰り道の GND は言う', () => {
    const wires = ['ARD.5V -- +t1 red', 'ARD.GND -- -t1 black', 'ARD.D9 -- c5 green', 'a12 -- -t12 black'];
    const cap = 'C1: capacitor a20 a22 100n';
    const feed = ['+t20 -- b20 red', 'b22 -- -t22 black'];
    expect(board([...LED, cap], [...wires, ...feed], [UNO])).toEqual([]);
    expect(board(LED, wires.slice(2), [UNO])).toContainEqual(expect.stringContaining('ARD.GND がどこにもつながっていません'));
  });

  it('センサーの電源と、組になる信号の片方は言う', () => {
    const wires = [...FEED, 'S1.GND -- -t5 black', 'S1.SCL -- a10', 'b10 -- a20'];
    const said = board(['R1: resistor c20 c25 1k', 'R2: resistor d25 +t25 1k'], wires, [V1, device('S1', '[VCC, GND, SCL, SDA, INT]', 'センサー')]).join('\n');
    expect(said).toContain('S1.VCC、S1.SDA がどこにもつながっていません');
  });

  it('隣の穴に置いた札と、points: に書いた N1 を、名指しと見る', () => {
    const open = ['+t5 -- b5 red', 'c10 -- c20 green'];
    const said = (rest: string): string[] => board(['R1: resistor a5 a10 1k'], open, [], rest);
    expect(said('')).toHaveLength(1);
    expect(said('notes:\n  - text d21 blue: 出力')).toEqual([]);
    expect(said('notes: ["circle c20"]')).toEqual([]);
    expect(said('notes:\n  - text d25 blue: 出力')).toHaveLength(1);
    expect(said('points: { N1: e20 }')).toEqual([]);
    expect(said('points:\n  N1: e20')).toEqual([]);
  });

  it('型番の無いピンの列と、中点から取る変圧器には、残りのピンを言わない', () => {
    expect(board(['J1: sip3 @ a10', 'R1: resistor b5 b10 1k'], ['+t5 -- a5 red', 'b11 -- -t11 black'], [])).toEqual([]);
    const missing = (wired: readonly string[]): string[] => missingPins('transformer-ct', ['A1', 'A2', 'B1', 'CT', 'B2'], (name) => wired.includes(name));
    expect(missing(['A1', 'A2', 'B1', 'CT'])).toEqual([]);
    expect(missing(['A1', 'A2', 'B1'])).toEqual(['B2']);
    expect(missing(['A1', 'B1', 'B2'])).toEqual(['A2']);
  });

  it('回路図の、印・指し棒・枠・左に置いた札で名指した端に言わない', () => {
    const said = (rest: string): readonly string[] => circuitDoubts(['V1: vsource 1,1 1,5 5', 'R1: resistor 1,1 3,1 1k', 'G1: ground 1,5', 'R2: resistor 3,1 3,5 1k', 'G2: ground 3,5'], ['3,1 -- 5,1'], rest);
    expect(said('')).toHaveLength(1);
    for (const note of ['circle 5,1 red', 'arrow 6,2 5,1', 'box 5,1 7,3', 'text 5.2,1.5: 出力']) expect(said(`notes:\n  - ${note}`), note).toEqual([]);
    expect(said('notes:\n  - box 2,2 4,4')).toHaveLength(1);
    expect(circuitDoubts(['R1: resistor 4,2 6,2 1k', 'C1: capacitor 6,2 6,4 100n', 'G1: ground 6,4'], ['3,2 -- 4,2'], 'notes:\n  - text 1,2 blue: 入力 (1 Vpp)')).toEqual([]);
  });
});

/** 残っていた見逃し。正しい形と、1 か所だけ間違えた形を組にする。 */
describe('働きから分かる、つなぎ忘れ', () => {
  const missing = (type: string, names: readonly string[], wired: readonly string[]): string[] => missingPins(type, names, (name) => wired.includes(name));
  const pinsOf = (text: string): string[] => text.split(' ');
  const board = (parts: readonly string[], wires: readonly string[], boxes: readonly string[]): string[] => boardDoubtsOf(bread(parts, wires, '', boxes));

  it('CD40xx のゲートの、空いた入力を言う。使わないゲートは、ほかを止めてある図だけ', () => {
    const quad = pinsOf('A B J K C D VSS E F L M G H VDD');
    expect(missing('dip14', quad, ['A', 'J', 'VSS', 'VDD'])).toEqual(['B']);
    expect(missing('dip14', quad, ['A', 'B', 'J', 'VSS', 'VDD'])).toEqual([]);
    const hex = pinsOf('A G B H C I VSS J D K E L F VDD');
    expect(missing('dip14', hex, ['A', 'G', 'VSS', 'VDD', 'B', 'C', 'D', 'E'])).toEqual(['F']);
    expect(missing('dip14', hex, ['A', 'G', 'VSS', 'VDD'])).toEqual([]);
  });

  it('NE555 の、空いた THRES と RESET を言う。電源だけの見本には言わない', () => {
    const names = pinsOf('GND TRIG OUT RESET CONT THRES DISCH VCC');
    expect(missing('dip8', names, ['GND', 'VCC', 'TRIG', 'OUT', 'DISCH'])).toEqual(['RESET', 'THRES']);
    expect(missing('dip8', names, ['GND', 'VCC', 'RESET'])).toEqual([]);
  });

  it('カウンターとシフトレジスターの、使う回路の入力を言う', () => {
    const flop = pinsOf('Q1 /Q1 CLOCK1 RESET1 D1 SET1 VSS SET2 D2 RESET2 CLOCK2 /Q2 Q2 VDD');
    expect(missing('dip14', flop, ['Q1', 'CLOCK1', 'RESET1', 'D1', 'VSS', 'VDD'])).toEqual(['SET1']);
    const shift = pinsOf("QB QC QD QE QF QG QH GND QH' SRCLR SRCLK RCLK OE SER QA VCC");
    expect(missing('dip16', shift, ['QA', 'QB', 'GND', 'VCC', 'SRCLR', 'SRCLK', 'RCLK', 'SER'])).toEqual(['OE']);
  });

  it('SPI とサーボの、抜けた信号を言う。使わない MISO と IRQ には言わない', () => {
    const radio = pinsOf('VCC GND CE CSN SCK MOSI MISO IRQ');
    expect(missing('device', radio, ['VCC', 'GND', 'CE', 'CSN', 'MOSI'])).toEqual(['SCK']);
    expect(missing('device', radio, ['VCC', 'GND', 'CE', 'CSN', 'SCK', 'MOSI'])).toEqual([]);
    expect(missing('device', ['VCC', 'GND', 'SIG'], ['VCC', 'GND'])).toEqual(['SIG']);
    expect(missing('device', pinsOf('BLUE PINK YELLOW ORANGE RED'), pinsOf('BLUE PINK ORANGE RED'))).toEqual(['YELLOW']);
  });

  it('分圧に使う可変抵抗の、空いた端を言う。片方の端だけを使う図には言わない', () => {
    const ad = device('AD', '["1+", "1-"]', 'AD3');
    const wires = [...FEED, '+t5 -- a5 red', 'AD.1+ -- a6', 'AD.1- -- -t9 black'];
    const pot = 'P1: potentiometer b5(1) b6(W) b7(3) 10k';
    expect(board([pot], wires, [V1, ad])).toEqual([expect.stringContaining('P1.3 (b7) がどこにもつながっていません。端の片方だけでは分圧にならず')]);
    expect(board([pot], [...wires, 'a7 -- -t7 black'], [V1, ad])).toEqual([]);
    expect(board([pot, 'D1: led c6(A) c12(K) red'], [...wires, 'a12 -- -t12 black'], [V1, ad])).toEqual([]);
  });

  it('エミッタだけが来ている − のレールを言う。GND とつないであれば言わない', () => {
    const parts = ['Q1: transistor g10(E) g11(C) g12(B) 2SC1815', 'R1: resistor h11 h20 330', 'R2: resistor h12 h16 10k'];
    const wires = [...FEED, '+t3 -- +b3 red', 'j10 -- -b10 black', 'j20 -- +b20 red', 'j16 -- +b16 red'];
    expect(board(parts, wires, [V1])).toEqual([expect.stringContaining('レール -b に電源が来ていません')]);
    expect(board(parts, [...wires, '-t30 -- -b30 black'], [V1])).toEqual([]);
  });

  it('描いてあるのに、線の来ていない電源と信号源を言う', () => {
    const ad = device('AD', '[V+, GND, W1, "1+", "1-"]', 'AD3');
    const parts = ['Q1: transistor c10(E) c11(C) c12(B) 2SC1815', 'R1: resistor b11 b20 1k', 'R2: resistor b12 b16 10k'];
    const wires = ['AD.V+ -- +t1 red', 'AD.GND -- -t1 black', 'AD.1- -- -t2 black', 'a10 -- -t10 black', 'a20 -- +t20 red', 'AD.W1 -- a16 yellow', 'AD.1+ -- c16 blue'];
    const without = (cut: string): string[] => board(parts, wires.filter((wire) => !wire.startsWith(cut)), [ad]);
    expect(board(parts, wires, [ad])).toEqual([]);
    expect(without('AD.V+')).toEqual([expect.stringContaining('AD.V+ がどこにもつながっていません。レール +t に電源が来ていない')]);
    expect(without('AD.W1')).toEqual([expect.stringContaining('AD.W1 がどこにもつながっていません')]);
  });

  it('+ と − のレールをつないだ正負の電源を言う', () => {
    const ad = device('AD', '[V+, V-, GND]', 'AD3');
    const wires = ['AD.V+ -- +b1 red', 'AD.V- -- -b1 purple', 'AD.GND -- -t1 black', '+b5 -- j5 red', 'j9 -- -b9'];
    expect(board(['R1: resistor i5 i9 1k'], wires, [ad])).toEqual([]);
    expect(board(['R1: resistor i5 i9 1k'], [...wires, '+b20 -- -b20'], [ad]).join()).toContain('AD.V+ と AD.V- が短絡しています');
  });

  it('列の番号を書いただけの説明を、わざと空けた印と見ない', () => {
    const cut = bread(PARTS, WIRES.filter((one) => one !== 'a16 -- -t16 black'), 'notes:\n  - text below: エミッタ (16 列) は GND');
    expect(boardDoubtsOf(cut)).toEqual([expect.stringContaining('Q1.E (d16)')]);
  });

  it('放電できない 555 を言う。OUT から充放電する発振には言わない', () => {
    const chip = ['U1: ic 9,8 NE555', 'C1: capacitor 5,10 5,12 10u', 'G1: ground 5,12', 'G2: ground 9,12', 'V1: vcc 9,3 5V', 'V2: vcc 5,6 5V', 'R1: resistor 5,6 5,9 10k', 'TP: port 13,8'];
    const wires = ['U1.VCC |- 9,3', 'U1.GND |- 9,12', 'U1.RESET |- 9,3', 'U1.OUT -| 13,8', '5,9 -- 5,10', 'U1.THRES -| 5,9', 'U1.TRIG -| 5,10'];
    const said = (more: readonly string[], parts: readonly string[] = chip): string => circuitDoubts(parts, [...wires, ...more]).join('\n');
    expect(said([])).toContain('U1.DISCH がどこにもつながっていません。C1 の電荷を抜く道が無い');
    expect(said(['U1.DISCH -| 5,9'])).not.toContain('U1.DISCH がどこにも');
  });

  it('OUT から充放電する 555 には言わない', () => {
    const astable = ['U1: ic 9,8 NE555', 'C1: capacitor 5,10 5,12 10u', 'G1: ground 5,12', 'G2: ground 9,12', 'V1: vcc 9,3 5V', 'R1: resistor 5,4 7,4 10k', 'TP: port 13,4'];
    const wires = ['U1.VCC |- 9,3', 'U1.GND |- 9,12', 'U1.RESET |- 9,3', 'U1.OUT -| 13,4', '5,4 -- 5,10', 'U1.THRES -| 5,10', 'U1.TRIG -| 5,10', '7,4 -- 13,4'];
    expect(circuitDoubts(astable, wires).join('\n')).not.toContain('U1.DISCH');
  });

  it('使わない端のあるモジュールと計器には言わない', () => {
    const led = ['R1: resistor a40 a45 330', 'D1: led b45(A) b47(K) red'];
    const lit = ['+t40 -- b40 red', 'a47 -- -t47 black'];
    const uno = device('ARD', '[5V, GND, D2]', 'Arduino');
    const arduino = ['ARD.5V -- +t1 red', 'ARD.GND -- -t1 black', ...lit];
    expect(board(led, [...arduino, 'G1.VCC -- +t5', 'G1.GND -- -t5', 'G1.TX -- a10', 'ARD.D2 -- b10'], [uno, device('G1', '[VCC, GND, TX, RX, PPS]', 'GPS')])).toEqual([]);
    expect(board(led, [...arduino, 'K1.VCC -- +t5', 'K1.GND -- -t5', 'K1.IN -- a10', 'ARD.D2 -- b10', 'KO.COM -- +t12', 'KO.NO -- c40'],
      [uno, device('K1', '[VCC, GND, IN]', 'リレー'), device('KO', '[COM, NO, NC]', '接点')])).toEqual([]);
    const ad = device('AD', '[W1, W2, V+, V-, GND, "1+", "1-", "2+", "2-"]', 'AD3');
    expect(board(led, [...FEED, ...lit, 'AD.GND -- -t5', 'AD.1+ -- c45', 'AD.1- -- -t9'], [V1, ad])).toEqual([]);
    expect(board(led, ['AD.W1 -- +t1', 'AD.GND -- -t1', 'AD.1+ -- c45', 'AD.1- -- -t9', ...lit], [ad])).toEqual([]);
  });
});
