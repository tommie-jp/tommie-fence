import { buildCardTable } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { readCardText } from 'part-card';
import { describe, expect, it } from 'vitest';
import { checkDocument } from './check.ts';
import { reversedLedsOf, supplyShortsOf } from './polarity.ts';

const doubtsIn = (fence: string, source: string, cards?: CardTable): string[] =>
  checkDocument({ whole: false, name: 'x.md', markdown: ['```' + fence, source, '```'].join('\n') }, cards === undefined ? {} : { cards }).report.figures.flatMap(({ doubts }) => [...doubts]);
const circuit = (parts: readonly string[], wires: readonly string[] = ['1,9 -- 2,9']): string =>
  ['parts:', ...parts.map((part) => `  ${part}`), 'wires:', ...wires.map((wire) => `  - ${wire}`)].join('\n');
const reversed = (doubts: readonly string[]): string[] => doubts.filter((one) => one.includes('向きが逆')).map((one) => one.split(' ', 1)[0]!);
const shorts = (doubts: readonly string[]): string[] => doubts.filter((one) => one.includes('と GND が短絡'));

describe('LED の逆向き (回路図)', () => {
  const lamp = (led: string, ...more: string[]): string => circuit(['VCC: vcc 1,1 5V', 'R1: resistor 1,1 1,3 330', `D1: led ${led} red`, 'G1: ground 1,5', 'G9: ground 2,5', ...more], ['1,5 -- 2,5']);

  it('カソードが電源、アノードが GND なら、入れ替え方まで言う', () => {
    const doubts = doubtsIn('circuit', lamp('1,5 1,3'));
    expect(reversed(doubts)).toEqual(['D1']);
    expect(doubts.join()).toContain('アノード');
    expect(doubtsIn('circuit', lamp('1,3 1,5'))).toEqual([]);
  });

  it('トランジスターで GND へ落とす LED も見る', () => {
    const driver = (led: string): string => circuit(['VCC: vcc 4,1 5V', 'R1: resistor 4,1 4,3 330', `D1: led ${led} red`, 'Q1: npn 4,7 2SC1815', 'G1: ground 4,9', 'IN: port 1,7', 'R2: resistor 1,7 3,7 4.7k'],
      ['4,5 -- Q1.C', '3,7 -- Q1.B', 'Q1.E -- 4,9']);
    expect(reversed(doubtsIn('circuit', driver('4,5 4,3')))).toEqual(['D1']);
    expect(reversed(doubtsIn('circuit', driver('4,3 4,5')))).toEqual([]);
  });

  it('IC の出力の先でも、GND の側にアノードがあれば言う。電源から吸い込む向きには言わない', () => {
    const timer = (parts: string[]): string => circuit(['U1: ic 5,5 NE555', ...parts], ['U1.OUT -- 9,5']);
    expect(reversed(doubtsIn('circuit', timer(['R1: resistor 9,5 9,7 330', 'D1: led 9,9 9,7 red', 'G1: ground 9,9'])))).toEqual(['D1']);
    expect(reversed(doubtsIn('circuit', timer(['R1: resistor 9,5 9,3 330', 'D1: led 9,1 9,3 red', 'V1: vcc 9,1 5V'])))).toEqual([]);
    expect(reversed(doubtsIn('circuit', timer(['R1: resistor 9,5 9,3 330', 'D1: led 9,3 9,1 red', 'V1: vcc 9,1 5V'])))).toEqual(['D1']);
  });

  it('直列の 2 個のうち、逆の 1 個だけを言う。2 個とも逆なら 2 個とも言う', () => {
    const two = (one: string, other: string): string => circuit(['VCC: vcc 1,1 9V', 'R1: resistor 1,1 1,3 330', `D1: led ${one}`, `D2: led ${other}`, 'G1: ground 1,7'], ['1,7 -- 2,7']);
    expect(reversed(doubtsIn('circuit', two('1,3 1,5', '1,7 1,5')))).toEqual(['D2']);
    expect(reversed(doubtsIn('circuit', two('1,5 1,3', '1,7 1,5')))).toEqual(['D1', 'D2']);
  });

  it('コンデンサーや見出しの端子が同じネットにあっても言う。コンデンサーでしか届かない LED には言わない', () => {
    const noisy = lamp('1,5 1,3', 'C1: capacitor 3,1 3,5 10u').replace('- 1,5 -- 2,5', '- 1,5 -- 2,5 -- 3,5\n  - 1,1 -- 3,1');
    expect(reversed(doubtsIn('circuit', noisy))).toEqual(['D1']);
    const labelled = circuit(['U1: ic 5,5 NE555', 'OUT: port 9,5', 'R1: resistor 9,5 9,7 330', 'D1: led 9,9 9,7 red', 'G1: ground 9,9'], ['U1.OUT -- 9,5']);
    expect(reversed(doubtsIn('circuit', labelled))).toEqual(['D1']);
    const pumped = circuit(['U1: ic 5,5 NE555', 'C1: capacitor 9,5 9,7 10u', 'D1: led 9,9 9,7 red', 'G1: ground 9,9'], ['U1.OUT -- 9,5']);
    expect(reversed(doubtsIn('circuit', pumped))).toEqual([]);
  });

  it('コイルの逆起電力を受ける LED には言わない', () => {
    const coil = circuit(['V1: vcc 1,1 5V', 'S1: switch 1,1 1,3', 'L1: inductor 1,3 1,5 1m', 'D1: led 3,5 3,3 red', 'G1: ground 1,5'], ['1,3 -- 3,3', '1,5 -- 3,5']);
    expect(reversed(doubtsIn('circuit', coil))).toEqual([]);
  });

  it('交流・逆並列・負の電源・分からない相手の LED には言わない', () => {
    const across = (source: string): string => circuit([source, 'R1: resistor 1,1 3,1 330', 'D1: led 3,3 3,1 red', 'G1: ground 1,3'], ['1,3 -- 3,3']);
    expect(reversed(doubtsIn('circuit', across('V1: sine 1,1 1,3 5V')))).toEqual([]);
    expect(reversed(doubtsIn('circuit', across('IN: port 1,1')))).toEqual([]);
    expect(reversed(doubtsIn('circuit', lamp('1,3 1,5', 'D2: led 2,5 2,3 red').replace('- 1,5 -- 2,5', '- 1,5 -- 2,5\n  - 1,3 -- 2,3')))).toEqual([]);
    expect(reversed(doubtsIn('circuit', circuit(['VN: vee 1,1 -5V', 'R1: resistor 1,1 1,3 330', 'D1: led 1,5 1,3 red', 'G1: ground 1,5'], ['1,5 -- 2,5'])))).toEqual([]);
  });
});

describe('LED の逆向き (基板)', () => {
  const bread = (led: string): string => ['board: half', 'parts:', '  R1: resistor a5 a10 330', `  D1: led ${led} red`, '  V1:', '    type: device', '    at: top', '    label: 電源 5V', '    pins: ["+", "-"]',
    'wires:', '  - V1.+ -- +t2 red', '  - V1.- -- -t3 black', '  - +t5 -- b5 red', '  - a12 -- -t12 black'].join('\n');
  const perf = (led: string): string => ['board: 12x7', 'points:', '  VCC: a1', '  GND: g1', 'parts:', '  R1: resistor b3 b6 1k', `  D1: led ${led} red`, 'wires:', '  - VCC -- a3 red', '  - a3 -- b3 red', '  - b6 -- b9', '  - b11 -- b1 black', '  - b1 -- GND black'].join('\n');

  it('ブレッドボードとユニバーサル基板でも言う', () => {
    expect(reversed(doubtsIn('bread', bread('c12(A) c10(K)')))).toEqual(['D1']);
    expect(reversed(doubtsIn('bread', bread('c10(A) c12(K)')))).toEqual([]);
    expect(reversed(doubtsIn('perf', perf('b11 b9')))).toEqual(['D1']);
    expect(reversed(doubtsIn('perf', perf('b9 b11')))).toEqual([]);
  });
});

describe('電源の短絡', () => {
  it('回路図の電源の記号と GND の記号が同じネットなら言う', () => {
    const parts = ['VCC: vcc 1,1 5V', 'R1: resistor 1,1 1,3 330', 'G1: ground 1,3'];
    const said = shorts(doubtsIn('circuit', circuit(parts, ['1,1 -- 2,1 -- 2,3 -- 1,3'])));
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('VCC (+5V) と GND が短絡しています');
    expect(shorts(doubtsIn('circuit', circuit(parts, ['1,1 -- 2,1'])))).toEqual([]);
  });

  it('電源の部品を描かないブレッドボードでも、+ と − のレールがつながれば言う', () => {
    const board = (...wires: string[]): string => ['board: half', 'parts:', '  R1: resistor a5 a10 330', 'wires:', '  - +t5 -- b5 red', '  - b10 -- -t10 black', ...wires].join('\n');
    expect(shorts(doubtsIn('bread', board('  - +t7 -- -t7')))).toHaveLength(1);
    expect(shorts(doubtsIn('bread', board()))).toEqual([]);
  });

  it('ピンの多い機器の V+ と GND も見る。負の電源の図の、GND にしたレールどうしには言わない', () => {
    const board = (...wires: string[]): string => ['board: half', 'parts:', '  R1: resistor a5 a10 330', '  AD:', '    type: device', '    at: top', '    pins: [V+, GND, V-, W1]',
      'wires:', '  - AD.V+ -- +t2 red', '  - AD.GND -- -t3 black', '  - +t5 -- b5 red', '  - b10 -- -t10 black', ...wires.map((wire) => `  - ${wire}`)].join('\n');
    expect(shorts(doubtsIn('bread', board('AD.GND -- a5')))).toHaveLength(1);
    expect(shorts(doubtsIn('bread', board('AD.V- -- -b3 blue', '-t20 -- +b20 black')))).toEqual([]);
  });
});

/** レビューで見つけた、正しいのに言われた図 (52 の docs/210)。言い過ぎると、AI が正しい図を壊す。 */
describe('正しい図には言わない', () => {
  const quiet = (fence: string, source: string): string[] => doubtsIn(fence, source).filter((one) => /向きが逆|と GND が短絡/.test(one));

  it('2 個の電池で作る正負の電源の、GND にした + のレール', () => {
    const supply = (id: string, at: string): string[] => [`  ${id}:`, '    type: device', `    at: ${at}`, '    label: 電池 9V', '    pins: ["+", "-"]'];
    const source = ['board: half', 'parts:', ...supply('BT1', 'top'), ...supply('BT2', 'bottom'), '  U1: dip8 e10 TL071', '  R1: resistor a20 a24 1k', '  D1: led b24(A) b26(K) green',
      '  R2: resistor j20 j24 1k', '  D2: led i26(A) i24(K) red', 'wires:', ...['BT1.+ -- +t2 red', 'BT1.- -- -t3 black', 'BT2.+ -- +b2 black', 'BT2.- -- -b3 blue', '-t29 -- +b29 black',
        '+t20 -- b20 red', 'c26 -- -t26 black', '+t11 -- a11 red', '-b13 -- j13 blue', 'i20 -- -b20 blue', 'h26 -- +b26 black'].map((wire) => `  - ${wire}`)].join('\n');
    expect(quiet('bread', source)).toEqual([]);
  });

  it('GND につないだ VSS と、0V の電源の記号', () => {
    const tied = (symbol: string): string => circuit(['VDD: vcc 1,1 5V', 'R1: resistor 1,1 1,3 1k', symbol, 'G1: ground 3,3'], ['1,3 -- 3,3']);
    for (const symbol of ['VSS: vee 1,3', 'VSS: vee 1,3 0V', 'VEE: vcc 1,3 0V']) expect(quiet('circuit', tied(symbol))).toEqual([]);
    expect(quiet('circuit', tied('VEE: vee 1,3 5V'))).toHaveLength(1);
  });

  it('負の電圧を作る IC の先の LED', () => {
    expect(quiet('circuit', circuit(['VIN: port 1,3', 'U1: regulator 4,3 7905', 'C1: capacitor 7,3 7,5 10u', 'R1: resistor 9,3 9,5 330', 'D1: led 9,7 9,5 red', 'G1: ground 9,9'],
      ['1,3 -- U1.in', 'U1.out -- 7,3 -- 9,3', 'U1.gnd |- 7,8', '7,5 -- 7,8 -- 9,8', '9,7 -- 9,8 -- 9,9']))).toEqual([]);
  });

  it('抵抗を 1 本ずつ持つ逆並列の LED (正負に振れる出力の表示)', () => {
    expect(quiet('circuit', circuit(['U1: opamp 4,4 TL071', 'IN: port 1,4', 'R1: resistor 7,4 7,6 1k', 'D1: led 7,6 7,8 red', 'R2: resistor 9,4 9,6 1k', 'D2: led 9,8 9,6 green', 'G1: ground 7,8', 'G2: ground 2,8'],
      ['U1.out -- 7,4 -- 9,4', '7,8 -- 9,8', '1,4 |- U1.+', 'U1.- -| 2,8']))).toEqual([]);
  });

  it('コイルの逆起電力を、抵抗を通して受ける LED と、昇圧した先の LED', () => {
    expect(quiet('circuit', circuit(['V1: vcc 1,1 5V', 'S1: switch 1,1 1,3', 'L1: inductor 1,3 1,7 10m', 'G1: ground 1,7', 'R1: resistor 3,3 3,5 100', 'D1: led 3,7 3,5 red'], ['1,3 -- 3,3', '1,7 -- 3,7']))).toEqual([]);
    expect(quiet('circuit', circuit(['V1: vcc 1,1 5V', 'L1: inductor 1,1 1,3 1m', 'Q1: nmos 1,6 2N7000', 'G1: ground 1,8', 'D1: led 1,3 3,3 white', 'R1: resistor 3,3 5,3 10', 'V2: vcc 5,3 5V', 'IN: port 0,6'],
      ['1,3 -- Q1.D', 'Q1.S -- 1,8', '0,6 -- Q1.G']))).toEqual([]);
  });

  it('光のセンサーにした LED', () => {
    expect(quiet('circuit', circuit(['U1: opamp 6,4 MCP6002', 'D1: led 3,7 3,5 red', 'G1: ground 3,7', 'R1: resistor 4,2 7,2 1M', 'G2: ground 5,8'],
      ['3,5 |- U1.-', '3,5 |- 4,2', '7,2 -| U1.out', 'U1.+ -| 5,8']))).toEqual([]);
  });
});

describe('ユニバーサル基板の機器', () => {
  it('VCC と GND のピンの短絡を言う', () => {
    const source = ['board: 12x7', 'parts:', '  V1:', '    type: device', '    at: b-5', '    label: 電源', '    pins: "VCC GND"', '  R1: resistor c3 c6 1k', 'wires:',
      ...['V1.VCC -- a1 red', 'V1.GND -- b1 black', 'a1 -- b1', 'b1 -- b3', 'b3 -- c3', 'a1 -- a6', 'a6 -- c6'].map((wire) => `  - ${wire}`)].join('\n');
    expect(shorts(doubtsIn('perf', source))).toHaveLength(1);
  });

  it('LED が 300 個あっても遅くならない', () => {
    const count = 300;
    const nets = [{ refs: ['V1', ...Array.from({ length: count }, (_, at) => `R${at}.1`)] }, { refs: ['G1', ...Array.from({ length: count }, (_, at) => `D${at}.1`)] },
      ...Array.from({ length: count }, (_, at) => ({ refs: [`R${at}.2`, `D${at}.2`] }))];
    const parts = [{ id: 'V1', type: 'vcc' }, { id: 'G1', type: 'ground' }, ...Array.from({ length: count }, (_, at) => [{ id: `R${at}`, type: 'resistor' }, { id: `D${at}`, type: 'led' }]).flat()];
    const started = performance.now();
    expect(reversedLedsOf(nets, parts)).toHaveLength(count);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('2 色の LED で電池の向きを見せる組', () => {
  const pair = (supply: string, one: string, other: string, title = ''): string => `${title}${circuit([supply, 'R1: resistor 2,1 2,3 1k', `D1: led 2,3 2,5 ${one}`, 'R2: resistor 3,1 3,3 1k', `D2: led 3,5 3,3 ${other}`, 'G1: ground 2,5'],
    ['1,1 -- 2,1 -- 3,1', '1,5 -- 2,5 -- 3,5'])}`;

  it('電池につないだ 2 色の組には言わない。向きを見せると書いてあれば、色や電源を問わない', () => {
    expect(reversed(doubtsIn('circuit', pair('V1: battery 1,1 1,5 9V', 'red', 'green')))).toEqual([]);
    expect(reversed(doubtsIn('circuit', pair('V1: vcc 1,1 5V', 'red', 'red', 'title: 電池の極性を見る\n')))).toEqual([]);
  });

  it('同じ色の 2 個や、電源の記号につないだ物は、入れ間違いと見る', () => {
    expect(reversed(doubtsIn('circuit', pair('V1: battery 1,1 1,5 9V', 'red', 'red')))).toEqual(['D2']);
    expect(reversed(doubtsIn('circuit', pair('V1: vcc 1,1 5V', 'red', 'green')))).toEqual(['D2']);
  });

  it('ブレッドボードでも同じ', () => {
    const board = (other: string): string => ['board: half', 'parts:', '  R1: resistor b5 b9 1k', '  D1: led c9(A) c12(K) red', '  R2: resistor b15 b19 1k', `  D2: led c22(A) c19(K) ${other}`, '  BT1:', '    type: device', '    at: top', '    label: 電池 9V', '    pins: ["+", "-"]',
      'wires:', ...['BT1.+ -- +t2 red', 'BT1.- -- -t3 black', '+t5 -- a5 red', 'a12 -- -t12 black', '+t15 -- a15 red', 'a22 -- -t22 black'].map((wire) => `  - ${wire}`)].join('\n');
    expect(reversed(doubtsIn('bread', board('green')))).toEqual([]);
    expect(reversed(doubtsIn('bread', board('red')))).toEqual(['D2']);
  });
});

describe('ブリッジ整流の先の LED', () => {
  const bridge = (led: string): string => circuit(['V1: sine 1,3 1,7 9V', 'D1: diode 3,3 5,2 1N4007', 'D2: diode 3,7 6,2 1N4007', 'D3: diode 5,8 3,3 1N4007', 'D4: diode 6,8 3,7 1N4007',
    'C1: capacitor 7,2 7,8 100u', 'R1: resistor 9,3 9,5 1k', `DL: led ${led} red`], ['1,3 -- 3,3', '1,7 -- 3,7', '5,2 -- 6,2 -- 7,2 -- 9,2 -- 9,3', '5,8 -- 6,8 -- 7,8 -- 9,8 -- 9,7']);

  it('逆向きだけを言う', () => {
    expect(reversed(doubtsIn('circuit', bridge('9,7 9,5')))).toEqual(['DL']);
    expect(reversed(doubtsIn('circuit', bridge('9,5 9,7')))).toEqual([]);
  });

  it('負の側に整流した先の、正しい LED には言わない', () => {
    const negative = circuit(['V1: sine 1,3 1,7 9V', 'D1: diode 5,3 3,3 1N4007', 'C1: capacitor 7,3 7,7 100u', 'R1: resistor 9,3 9,5 1k', 'DL: led 9,7 9,5 red', 'G1: ground 1,7'],
      ['1,3 -- 3,3', '5,3 -- 7,3 -- 9,3', '1,7 -- 7,7 -- 9,7']);
    expect(reversed(doubtsIn('circuit', negative))).toEqual([]);
  });
});

describe('KiCad の記号', () => {
  const lamp = (anode: string, cathode: string): string => circuit(['V1: vcc 5,1 5V', 'R1: kicad 5,3 Device/R 330', 'D1: kicad 8,6 Device/LED', 'G1: ground 5,9'],
    ['5,1 -- R1.1', `R1.2 -- D1.${anode}`, `D1.${cathode} -- 5,9`]);

  it('KiCad の LED の逆向きも言い、直し方は回すと言う', () => {
    expect(reversed(doubtsIn('circuit', lamp('A', 'K')))).toEqual([]);
    const said = doubtsIn('circuit', lamp('K', 'A'));
    expect(reversed(said)).toEqual(['D1']);
    expect(said.join()).toContain('D1 の記号を 180 度回します');
  });

  it('KiCad のコイルの先と、負の電圧の IC の先には言わない', () => {
    expect(reversed(doubtsIn('circuit', circuit(['V1: vcc 1,1 5V', 'S1: switch 1,1 1,3', 'L1: kicad 1,5 Device/L 10m', 'G1: ground 1,8', 'D1: led 3,6 3,4 red'],
      ['1,3 -- L1.1', 'L1.2 -- 1,8', '1,3 -- 3,3 -- 3,4', '3,6 -- 3,8 -- 1,8'])))).toEqual([]);
    expect(reversed(doubtsIn('circuit', circuit(['VIN: port 1,3', 'U1: kicad 4,3 Regulator_Linear/L7905', 'R1: resistor 9,3 9,5 330', 'D1: led 9,7 9,5 red', 'G1: ground 9,9'],
      ['1,3 -- U1.IN', 'U1.OUT -- 9,3', 'U1.GND |- 9,9', '9,7 -- 9,9'])))).toEqual([]);
  });
});

describe('手元の部品カード', () => {
  const tableOf = (...lines: string[]): CardTable => {
    const { card, issues } = readCardText([...lines, 'source: 試験用', ''].join('\n'));
    expect(issues).toEqual([]);
    return buildCardTable([{ card: card!, file: 'x.part.yaml' }]).table;
  };

  it('働きに負の電圧とあるレギュレーターと、CAP- のピンを持つ IC の先には言わない', () => {
    const regulator = circuit(['VIN: port 1,3', 'U1: regulator 5,3 NREG5', 'R1: resistor 9,3 9,5 330', 'D1: led 9,7 9,5 red', 'G1: ground 9,9'], ['1,3 -- U1.in', 'U1.out -- 9,3', 'U1.gnd |- 9,9', '9,7 -- 9,9']);
    const card = (role: string): CardTable => tableOf('models: [NREG5]', 'package: regulator/to220', 'kind: regulator', `role: ${role}`, 'pins: [GND, IN, OUT]');
    expect(reversed(doubtsIn('circuit', regulator, card('負の 5V の電源')))).toEqual([]);
    expect(reversed(doubtsIn('circuit', regulator, card('5V の電源')))).toEqual(['D1']);
    const pump = circuit(['V1: vcc 1,1 5V', 'U1: dip8 5,5 INV1', 'C1: capacitor 2,5 2,7 10u', 'R1: resistor 10,4 10,6 330', 'D1: led 10,8 10,6 red', 'G1: ground 10,9'],
      ['1,1 -- U1.V+', '2,5 -- U1.CAP+', '2,7 -- U1.CAP-', 'U1.VOUT -- 10,4', 'U1.GND -- 10,9', '10,8 -- 10,9']);
    expect(reversed(doubtsIn('circuit', pump, tableOf('models: [INV1]', 'package: dip8', 'role: 電圧の変換', 'pins: [NC, CAP+, GND, CAP-, VOUT, LV, OSC, V+]')))).toEqual([]);
  });

  it('カードのトランジスターで落とす LED の逆向きを言う', () => {
    const board = (led: string): string => ['board: half', 'parts:', '  Q1: transistor e10 e11 e12 MYFET', '  R1: resistor b20 b24 330', `  D1: led ${led} red`, 'wires:', '  - a10 -- -t10 black', '  - +t20 -- a20 red', '  - a27 -- a12'].join('\n');
    const cards = tableOf('models: [MYFET]', 'package: transistor/to92', 'kind: nch-mos', 'role: スイッチ', 'pins: [S, G, D]');
    expect(reversed(doubtsIn('bread', board('c27(A) c24(K)'), cards))).toEqual(['D1']);
    expect(reversed(doubtsIn('bread', board('c24(A) c27(K)'), cards))).toEqual([]);
  });
});

/** 2 回目のレビューで見つけた、正しいのに言われた図。 */
describe('正しい図には言わない (KiCad・計器・電源の書き方)', () => {
  const quiet = (fence: string, source: string): string[] => doubtsIn(fence, source).filter((one) => /向きが逆|と GND が短絡/.test(one));
  const indicator = (one: string, other: string): string => ['board: half', 'parts:', '  R1: resistor b5 b9 1k', `  D1: ${one}`, '  R2: resistor b15 b19 1k', `  D2: ${other}`, '  BT1:', '    type: device', '    at: top', '    label: 電池 9V', '    pins: ["+", "-"]',
    'wires:', ...['BT1.+ -- +t2 red', 'BT1.- -- -t3 black', '+t5 -- a5 red', 'a12 -- -t12 black', '+t15 -- a15 red', 'a22 -- -t22 black'].map((wire) => `  - ${wire}`)].join('\n');

  it('0V と GND の両方のピンを持つ電源', () => {
    const source = ['board: half', 'parts:', '  R1: resistor b5 b9 1k', '  D1: led c9(A) c12(K) red', '  PS:', '    type: device', '    at: top', '    label: 安定化電源', '    pins: [5V, 0V, GND]',
      'wires:', ...['PS.5V -- +t2 red', 'PS.0V -- -t3 black', 'PS.GND -- -t4 black', '+t5 -- a5 red', 'a12 -- -t12 black'].map((wire) => `  - ${wire}`)].join('\n');
    expect(quiet('bread', source)).toEqual([]);
    expect(quiet('bread', source.replace('PS.GND -- -t4 black', 'PS.GND -- +t4 black'))).toHaveLength(1);
  });

  it('負の電圧を出す箱 (-VO のピンか、-5V と書いた名前)', () => {
    const module = (label: string, pins: string, out: string): string => ['parts:', '  V1: vcc 1,1 5V', '  G0: ground 1,9', '  M1:', '    type: device', '    at: 4,3', `    label: ${label}`, `    pins: ${pins}`, '  G1: ground 11,4', '  R1: resistor 9,6 9,8 1k', '  D1: led 9,4 9,6 red',
      'wires:', '  - 1,1 -- M1.1', '  - M1.2 -- 1,9', '  - 9,4 -- 11,4', `  - ${out} -- 9,8`].join('\n');
    expect(quiet('circuit', module('A0515S', '[VIN, GND, +VO, COM, -VO]', 'M1.5'))).toEqual([]);
    expect(quiet('circuit', module('-5V DC-DC', '[VIN, GND, VOUT]', 'M1.3'))).toEqual([]);
    expect(quiet('circuit', module('5V DC-DC', '[VIN, GND, VOUT]', 'M1.3'))).toHaveLength(1);
  });

  it('向きを見せる 2 色の組の、いろいろな書き方', () => {
    expect(quiet('bread', indicator('led/3mm c9(A) c12(K) red', 'led/3mm c22(A) c19(K) green'))).toEqual([]);
    expect(quiet('bread', indicator('led c9(A) c12(K) red i=5mA', 'led c22(A) c19(K) green i=5mA'))).toEqual([]);
    const drawn = (supply: string, one: string, other: string): string => circuit([supply, 'R1: resistor 2,1 2,3 1k', `D1: led 2,3 2,5 ${one}`, 'R2: resistor 3,1 3,3 1k', `D2: led 3,5 3,3 ${other}`], ['1,1 -- 2,1 -- 3,1', '1,5 -- 2,5 -- 3,5']);
    expect(quiet('circuit', drawn('V1: solar 1,1 1,5', 'red', 'green'))).toEqual([]);
    expect(quiet('circuit', drawn('V1: battery 1,1 1,5 9V', 'l=赤', 'l=緑'))).toEqual([]);
  });

  it('オペアンプの IN- は、電源の − ではない', () => {
    const sink = (chip: string, minus: string, out: string): string => circuit(['V1: vcc 9,1 5V', 'R1: resistor 9,1 9,3 470', 'D1: led 9,3 9,6 red', 'VREF: port 1,4', `U1: ${chip}`], [`U1.${out} -- 9,6`, `U1.${minus} -- 9,3`]);
    expect(quiet('circuit', sink('dip8 5,4 TL071', '2', '6'))).toEqual([]);
    expect(quiet('circuit', sink('kicad 5,4 Amplifier_Operational/TL071', '2', '6'))).toEqual([]);
  });

  it('箱で描いた電圧計と電流計は、電源ではない', () => {
    const meter = (id: string, at: string, label: string): string[] => [`${id}:`, '  type: device', `  at: ${at}`, `  label: ${label}`, '  pins: ["+", "-"]'];
    expect(quiet('circuit', circuit(['V1: battery 1,2 1,8 6V', ...meter('M1', '4,5', '電圧計'), 'R1: resistor 3,2 7,2 330', 'D1: led 9,2 9,4 red', ...meter('M2', '9,6', '電流計')],
      ['1,2 -- 3,2', 'M1.1 -- 3,2', 'M1.2 -- 7,2', '7,2 -- 9,2', '9,4 -- M2.1', 'M2.2 -- 1,8']))).toEqual([]);
  });

  it('同期整流で負の電圧を作る電源の先', () => {
    expect(quiet('circuit', circuit(['V1: vcc 1,1 5V', 'Q1: pmos 3,3 IRF9540N', 'L1: inductor 5,5 5,8 47u', 'G1: ground 5,8', 'Q2: nmos 8,5 r90 2N7000', 'R1: resistor 13,5 13,7 330', 'D1: led 13,9 13,7 red', 'G3: ground 13,9', 'P1: port 1,3', 'P2: port 8,2'],
      ['1,1 -- Q1.S', 'Q1.D -- 5,5', '5,5 -- Q2.D', 'Q2.S -- 13,5', '1,3 -- Q1.G', '8,2 -- Q2.G']))).toEqual([]);
  });

  it('KiCad の電源の印は、名前で働きが違う (PWR_FLAG は印だけ、AC は交流)', () => {
    // 内蔵に無い記号なので、種類の読み分けは circuit-fence の looks が受け持つ。ここでは印の付いた GND を見る。
    const nets = [{ refs: ['F1.1', 'G1', 'R1.2'] }, { refs: ['V1', 'R1.1'] }];
    const parts = [{ id: 'F1', type: 'flag' }, { id: 'G1', type: 'ground' }, { id: 'V1', type: 'vcc', value: '+5V' }, { id: 'R1', type: 'resistor' }];
    expect(supplyShortsOf(nets, parts)).toEqual([]);
    expect(supplyShortsOf(nets, parts.map((part) => (part.id === 'F1' ? { ...part, type: 'vcc' } : part)))).toHaveLength(1);
  });
});
