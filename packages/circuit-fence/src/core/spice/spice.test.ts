import { describe, expect, test } from 'vitest';
import { compileCircuit, replaceValues } from '../index.ts';
import { modelOf, zenerVolts } from './models.ts';
import { pointsOf, readAnalysis, readPwl, readSetting } from './spec.ts';

const RC = `parts:
  V1: sine 1,1 1,3 1
  R1: resistor 1,1 3,1 1k
  C1: capacitor 3,1 3,3 100n
  G1: ground 1,3
  out: port 4,1
wires:
  - 3,1 -- 4,1
  - 1,3 -- 3,3
spice:
  analysis: ac dec 10 10 1M
`;

const spiceOf = (source: string, analysis?: string) => {
  const result = compileCircuit(source, { spice: true, ...(analysis === undefined ? {} : { analysis }) });
  if (result.spice === null) throw new Error(result.errors.map((error) => error.message).join('\n'));
  return { ...result.spice, errors: result.errors.map((error) => error.message) };
};
const deckOf = (source: string, analysis?: string): string => {
  const { deck, refused } = spiceOf(source, analysis);
  if (deck === null) throw new Error(refused.map((error) => error.message).join('\n'));
  return deck;
};
const refusedOf = (source: string, analysis?: string): string => spiceOf(source, analysis).refused.map((error) => error.message).join('\n');
const said = (source: string, analysis?: string): string => spiceOf(source, analysis).assumed.map((error) => error.message).join('\n');

/** 5 V と GND の間に部品を足した小さな回路。 */
const across = (parts: string, spice = '', wires = ''): string => `parts:
  B1: battery 1,1 1,5 5
  G1: ground 1,5
${parts}
wires:
  - 1,5 -- 9,5
${wires}
spice:
  analysis: op
${spice}
`;

describe('解析の語', () => {
  test.each([
    ['ac dec 50 10 1M', { kind: 'ac', scale: 'dec', points: 50, from: 10, to: 1e6 }],
    ['tran 1u 5ms', { kind: 'tran', step: 1e-6, stop: 5e-3, start: 0 }],
    ['tran 1u 5m 1m', { kind: 'tran', step: 1e-6, stop: 5e-3, start: 1e-3 }],
    ['dc V1 0 5 100m', { kind: 'dc', source: 'V1', from: 0, to: 5, step: 0.1 }],
    ['op', { kind: 'op' }],
  ])('%s を読む', (text, value) => {
    expect(readAnalysis(text)).toEqual({ ok: true, value });
  });

  test.each([
    ['.ac dec 50 10 1Meg', 'SPICE の行ではなく'], ['ac dec 50 10 1Meg', '1Meg を読めません'], ['ac dec 50 10m 1k', '10m を読めません'],
    ['ac dec 50 1k 10', '始 < 終'], ['ac dec x 1 10', '整数'], ['ac log 5 1 10', 'dec / oct / lin'],
    ['tran 1 5', '接頭辞か単位'], ['tran 1m 1u', '刻み < 長さ'], ['dc V1 5 0 1', '始 < 終'], ['dc V1 0 x 1', 'x を読めません'], ['noise', '解析を読めません'],
  ])('%s を断る', (text, reason) => {
    const read = readAnalysis(text);
    expect(read.ok ? '' : read.message).toContain(reason);
  });

  test('点の数を回す前に数える', () => {
    const count = (text: string): number => {
      const read = readAnalysis(text);
      return read.ok ? pointsOf(read.value) : -1;
    };
    expect(['op', 'ac dec 10 10 1M', 'ac oct 1 1 8', 'ac lin 7 1 8', 'tran 1u 1m', 'dc V1 0 5 100m'].map(count)).toEqual([1, 51, 4, 7, 1001, 51]);
  });

  test('% は 0〜1、容量の素の数は断る', () => {
    expect(readSetting('duty', '25%')).toEqual({ ok: true, value: 0.25 });
    expect(readSetting('c', '100').ok).toBe(false);
    expect(readSetting('offset', '-2.5V')).toEqual({ ok: true, value: -2.5 });
  });
});

describe('ネットリスト', () => {
  test('RC ローパスを書き出す', () => {
    const { deck, input, output, nodes } = spiceOf(RC);
    expect(deck).toBe(`* tommie-fence circuit
V1 N1 0 DC 0 AC 1
R1 N1 out 1000
C1 out 0 1e-7
.ac dec 10 10 1000000
.end
`);
    expect(input).toMatchObject({ node: 'N1', ref: '0', part: 'V1' });
    expect(output).toMatchObject({ net: 'out', node: 'out' });
    expect(nodes).toContainEqual({ net: 'GND', node: '0' });
  });

  test('頼まなければ作らず、図は変わらない', () => {
    expect(compileCircuit(RC).spice).toBeNull();
    expect(compileCircuit(RC).svg).toBe(compileCircuit(RC, { spice: true }).svg);
    expect(compileCircuit(RC).errors).toEqual([]);
  });

  test('1M は 1 メガ、4k7 は 4.7k と読んで数で書く', () => {
    const deck = deckOf(across('  R1: resistor 1,1 5,1 1M\n  R2: resistor 5,1 5,5 4k7'));
    expect(deck).toContain('R1 N1 N2 1000000\n');
    expect(deck).toContain('R2 N2 0 4700\n');
  });

  test('素子の頭の字が合わない ID には付け、同じ名前にしない', () => {
    const deck = deckOf(across('  VR1: resistor 1,1 5,1 1k\n  R_VR1: resistor 5,1 5,5 1k'));
    expect(deck).toContain('R_VR1 N1');
    expect(deck).toContain('R_VR1_2 ');
  });

  test('大文字と小文字だけが違うネットを、同じ節点にしない', () => {
    const { nodes } = spiceOf(across('  R1: resistor 1,1 5,1 1k\n  R2: resistor 5,1 5,5 1k\n  Out: port 1,1\n  out: port 5,1\n  gnd: port 5,1'));
    const names = nodes.map((row) => row.node.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => name === '0' || name === 'gnd')).toEqual(['0']);
  });

  test('ground が無い図は断り、GND という名前の端子があれば基準にして言う', () => {
    expect(refusedOf(RC.replace('  G1: ground 1,3\n', ''))).toContain('ground がありません');
    expect(said(RC.replace('G1: ground 1,3', 'GND: port 1,3'))).toContain('0 V の基準にしました');
  });

  test('電圧を書いた vcc は電源を補い、電池がつながっていれば補わない', () => {
    const rail = 'parts:\n  VCC: vcc 1,1 5V\n  R1: resistor 1,1 1,3 1k\n  G1: ground 1,3\n';
    expect(deckOf(rail)).toContain('V_rail_VCC VCC 0 DC 5');
    expect(said(rail)).toContain('理想の電源として足しました');
    expect(deckOf(across('  VCC: vcc 1,1 5V\n  R1: resistor 1,1 5,5 1k'))).not.toContain('rail');
  });

  test('波の電源は図の値を振幅にし、tran に周波数が無ければ断る', () => {
    expect(refusedOf(RC, 'tran 1u 1m')).toContain('freq=1k');
    const timed = RC.replace('spice:\n', 'spice:\n  V1: freq=1k offset=2.5 phase=90\n');
    expect(deckOf(timed, 'tran 1u 1m')).toContain('V1 N1 0 SIN(2.5 1 1000 0 0 90)\n');
    expect(said(timed, 'tran 1u 1m')).toContain('振幅 (0-p)');
    expect(deckOf(timed.replace('sine', 'square').replace('phase=90', 'duty=25%'), 'tran 1u 1m')).toContain('PULSE(1.5 3.5 0 ');
    // 時間を回さない解析では、真ん中の電圧で止める。
    expect(deckOf(timed, 'op')).toContain('V1 N1 0 DC 2.5\n');
  });

  test('途中の位相から始まる波は、負の遅れを使わず折れ点で書く (LTspice は負の遅れを 0 として回す)', () => {
    const timed = RC.replace('sine', 'triangle').replace('spice:\n', 'spice:\n  V1: freq=1k\n');
    expect(deckOf(timed, 'tran 1u 1m')).toContain('V1 N1 0 PWL(0 -1 0.0005 1 0.001 -1 0.0015 1');
    expect(deckOf(timed.replace('freq=1k', 'freq=1k phase=90'), 'tran 1u 1m')).toContain('PWL(0 0 0.00025 1 0.00075 -1 0.00125 1');
    const square = timed.replace('triangle', 'square').replace('freq=1k', 'freq=1k phase=90');
    expect(deckOf(square, 'tran 1u 1m')).toContain('PWL(0 1 0.00025 1 0.000251 -1 0.00075 -1');
    expect(refusedOf(timed.replace('freq=1k', 'freq=100M'), 'tran 1u 1m')).toContain('周期が多すぎます');
  });

  test('直流の道の無い節点は GND へ大きな抵抗でつなぎ、そう言う', () => {
    const source = across('  C1: capacitor 1,1 5,1 1u\n  C2: capacitor 5,1 5,5 1u');
    expect(deckOf(source)).toContain('R_leak_N2 N2 0 1000000000');
    expect(said(source)).toContain('直流の道が無い');
  });

  test('short は 2 つの節点を 1 つにする', () => {
    expect(deckOf(across('  W1: short 1,1 5,1\n  R1: resistor 5,1 5,5 1k'))).toMatch(/B1 N1 0 DC 5\nR1 N1 0 1000/);
  });

  test('電流計は 0 V の電源、電圧計は何も足さない', () => {
    const deck = deckOf(across('  A1: ammeter 1,1 5,1\n  R1: resistor 5,1 5,5 1k\n  M1: voltmeter 5,1 5,5'));
    expect(deck).toContain('V_A1 N1 N2 DC 0');
    expect(deck).not.toContain('M1');
  });

  test('スイッチと可変抵抗は、状態を書かなければ断る', () => {
    const parts = '  S1: switch 1,1 5,1\n  R1: resistor 5,1 5,5 1k';
    expect(refusedOf(across(parts))).toContain('state=on');
    expect(deckOf(across(parts, '  S1: state=on'))).toContain('R_S1 N1 N2 0.01');
    expect(deckOf(across(parts, '  S1: state=off'))).not.toContain('S1');
    const pot = '  P1: potentiometer 1,1 1,5 10k\n  R1: resistor 5,3 5,5 1M';
    expect(refusedOf(across(pot, '', '  - P1.w -- 5,3'))).toContain('pos=50%');
    expect(deckOf(across(pot, '  P1: pos=25%', '  - P1.w -- 5,3'))).toMatch(/R_P1_a N1 \w+ 2500\nR_P1_b \w+ 0 7500/);
  });

  test('書き出せない部品は行番号つきで断り、r= を書けば抵抗にして言う', () => {
    const parts = '  LS1: speaker 1,1 5,5';
    expect(spiceOf(across(parts)).refused[0]).toMatchObject({ line: 4 });
    expect(deckOf(across(parts, '  LS1: r=8'))).toContain('R_LS1 N1 0 8');
    // 図の値 (8 Ω) は公称のインピーダンス。黙って抵抗としては回さない。
    expect(spiceOf(across(`${parts} 8`)).refused[0]).toMatchObject({ line: 4 });
    // 圧電はほぼコンデンサーなので、容量があればそれで回し、そう見たことを言う。
    const piezo = spiceOf(across('  LS1: speaker-piezo 1,1 5,5 20n'));
    expect(piezo.deck).toContain('C_LS1 N1 0 2e-8');
    expect(JSON.stringify(piezo)).toContain('圧電スピーカー');
    expect(deckOf(across('  EAR: earphone-crystal 1,1 5,5 20n'))).toContain('C_EAR N1 0 2e-8');
    expect(spiceOf(across('  EAR: earphone 1,1 5,5 32')).refused[0]).toMatchObject({ line: 4 });
    expect(deckOf(across('  EAR: earphone 1,1 5,5 32', '  EAR: r=32'))).toContain('R_EAR N1 0 32');
    expect(refusedOf(across('  U1: dip8 5,3 LM386'))).toContain('SPICE のモデルがありません。外して計算するなら spice: に U1: state=off');
  });
});

test('桁のあふれる数と、色の表に無い字は、そのまま通さない', () => {
  const huge = '9'.repeat(400);
  expect(readAnalysis(`dc V1 0 ${huge} 1`)).toMatchObject({ ok: false });
  expect(readAnalysis(`tran 1u ${huge}s`)).toMatchObject({ ok: false });
  const led = 'parts:\n  V1: vsource 1,1 1,3 5\n  D1: led 1,1 1,3 constructor\n  G1: ground 1,3\n';
  expect(compileCircuit(led, { spice: true, analysis: 'op' }).spice?.deck ?? '').not.toContain('undefined');
});

describe('電源のつながり', () => {
  const divider = '  R1: resistor 1,1 3,1 1k\n  R2: resistor 3,1 3,3 1k\n  G1: ground 3,3\n';
  const rail = (vcc: string, rest: string): string => `parts:\n  VCC: ${vcc}\n${rest === '' ? '' : `  ${rest}`}${divider}`;

  test('直流の電源が片側で触れているだけのレールには、電源を足す', () => {
    const biased = rail('vcc 1,1 5V', 'V1: vsource 1,1 1,5 2\n  R3: resistor 1,5 1,7 1k\n  G2: ground 1,7\n');
    expect(deckOf(biased, 'op')).toContain('V_rail_VCC VCC 0 DC 5');
  });

  test('電流計や閉じたスイッチの先の電源は、つながっているとみなす。開いたスイッチの先には足さず、そう言う', () => {
    const through = (part: string, spice = ''): string => `${rail('vcc 1,1 5V', `${part}\n  V1: vsource 1,5 1,7 5\n  G2: ground 1,7\n`)}${spice}`;
    expect(deckOf(through('A1: ammeter 1,5 1,1'), 'op')).not.toContain('rail');
    expect(deckOf(through('S1: switch 1,5 1,1', 'spice:\n  S1: state=on\n'), 'op')).not.toContain('rail');
    const open = through('S1: switch 1,5 1,1', 'spice:\n  S1: state=off\n');
    expect(deckOf(open, 'op')).not.toContain('rail');
    expect(said(open, 'op')).toContain('開いたスイッチの先');
  });

  test('記号の電圧と、つないだ電源の電圧が違えば言う', () => {
    expect(said(rail('vcc 1,1 5V', 'V1: vsource 1,1 1,5 9\n  G2: ground 1,5\n'), 'op')).toContain('+5V ですが、つないだ電源では 9 V');
  });

  test('折れ線は 10,000 点まで。越えたら点の数を添えて断る', () => {
    const points = (count: number): string => Array.from({ length: count }, (_, index) => `${index}u:${index % 2}`).join(',');
    expect(readPwl(points(10_000)).ok).toBe(true);
    expect(readPwl(points(10_001))).toMatchObject({ ok: false, message: expect.stringContaining('10001') });
  });

  test('折れ線の電源につないだレールは、電圧を 1 つに決めつけない', () => {
    const wave = 'spice:\n  V1: pwl=0:0,1m:5,2m:0\n';
    const direct = said(rail('vcc 1,1 5V', 'V1: vsource 1,1 1,5\n  G2: ground 1,5\n') + wave, 'op');
    expect(direct).toContain('折れ線の電源につながっている');
    expect(direct).not.toContain('つないだ電源では');
    expect(refusedOf(rail('vcc 1,1', 'V1: vsource 1,3 1,5\n  R9: resistor 1,1 1,3 1k\n  G2: ground 1,5\n') + wave, 'op')).toBe('');
  });

  test('折れ線の電源の値は、差し替えても効かないので断る', () => {
    const { errors } = replaceValues('parts:\n  V1: vsource 1,1 1,3 5V\nspice:\n  V1: pwl=0:0,1m:5\n', { V1: '10V' });
    expect(errors[0]?.message).toContain('pwl= が波形を決めている');
  });

  test('電圧も電源も無いレールは断る。ダイオード越しなら回して、そう言う', () => {
    expect(refusedOf(rail('vcc 1,1', ''), 'op')).toContain('電圧が分かりません');
    expect(refusedOf(rail('vcc 1,1', 'V1: vsource 1,1 1,5 9\n  G2: ground 1,5\n'), 'op')).toBe('');
    expect(said(rail('vcc 1,1', 'D1: diode 1,5 1,1\n  V1: vsource 1,5 1,7 9\n  G2: ground 1,7\n'), 'op')).toContain('つながっている電源だけで回します');
  });

  test('電源とコイルだけの輪には、小さな抵抗を入れて言う。輪でないコイルには入れない', () => {
    const coil = 'parts:\n  V1: vsource 1,1 1,3 5\n  L1: inductor 1,1 1,3 10m\n  G1: ground 1,3\n';
    expect(deckOf(coil, 'op')).toContain('L1 N1 coil1 0.01\nR_coil_L1 coil1 0 0.001');
    expect(said(coil, 'op')).toContain('1 mΩ');
    const fine = 'parts:\n  V1: vsource 1,1 1,3 5\n  R1: resistor 1,1 3,1 1k\n  L1: inductor 3,1 1,3 10m\n  G1: ground 1,3\n';
    expect(deckOf(fine, 'op')).not.toContain('coil');
  });

  test('ngspice の横軸と同じ名前のネットは、節点の名前を振り直す', () => {
    const named = 'parts:\n  V1: vsource 1,1 1,3 5\n  R1: resistor 1,1 1,3 1k\n  time: port 1,1\n  G1: ground 1,3\n';
    expect(spiceOf(named, 'op').nodes).toContainEqual({ net: 'time', node: 'x1' });
  });

  test('入口の ac=0 は断る。入口でない電源の ac= があれば言う', () => {
    expect(refusedOf(RC.replace('spice:\n', 'spice:\n  V1: ac=0\n'))).toContain('0 以外');
    expect(said(RC.replace('parts:\n', 'parts:\n  V2: vsource 6,1 1,3 1\n  R9: resistor 6,1 4,1 1k\n').replace('spice:\n', 'spice:\n  V2: ac=1\n'))).toContain('V2 にも ac=');
  });
});

describe('半導体', () => {
  const stage = (value: string, extra = ''): string => across(
    `  R1: resistor 1,1 3,1 1k\n  R2: resistor 1,1 1,3 100k\n  Q1: npn 3,3${value}`, extra, '  - 3,1 -- Q1.C\n  - 1,3 -- Q1.B\n  - Q1.E -- 3,5');

  test('表にある型番はそのモデル、無ければ標準で代用して言う', () => {
    expect(deckOf(stage(' 2SC1815GR'))).toMatch(/Q1 N\d N\d 0 M_2SC1815\n/);
    expect(said(stage(' 2SC1815'))).toBe('');
    expect(said(stage(' 2SC9999'))).toContain('Q1 (2SC9999) は標準の npn');
    expect(refusedOf(stage(' 2SA1015'))).toContain('記号と合いません');
    expect(refusedOf(stage('', '  Q1: model=XYZ'))).toContain('モデルがありません');
    expect(deckOf(stage(' XYZ', '  Q1: model=2N3904'))).toContain('M_2N3904');
  });

  test('つながっていないピンは断る', () => {
    expect(refusedOf(stage('').replace('  - Q1.E -- 3,5\n', ''))).toContain('emitter');
  });

  test('ダイオードは先に書いた番地がアノード、ツェナーは電圧を値から', () => {
    expect(deckOf(across('  R1: resistor 1,1 5,1 1k\n  D1: diode 5,1 5,5 1N4148'))).toContain('D1 N2 0 M_1N4148');
    expect(deckOf(across('  R1: resistor 1,1 5,1 1k\n  D1: led 5,1 5,5 blue'))).toContain('M_LED_blue');
    expect(deckOf(across('  R1: resistor 1,1 5,1 1k\n  D1: zener 5,5 5,1 3.3V'))).toContain('BV=3.3');
    expect(refusedOf(across('  D1: zener 5,5 1,1'))).toContain('ツェナー電圧');
    expect([zenerVolts('5V1'), zenerVolts('BZX55C5V1'), zenerVolts('abc')]).toEqual([5.1, 5.1, null]);
  });

  test('型番の末尾の印は落として引き、別の型番は引かない', () => {
    expect([modelOf('2sc1815-Y')?.name, modelOf('2N2222A')?.name, modelOf('1N41485')]).toEqual(['2SC1815', '2N2222', null]);
  });

  test('FET・オペアンプ・トランス', () => {
    expect(deckOf(across('  R1: resistor 1,1 3,1 1k\n  Q1: nmos 3,3 2N7000', '', '  - 3,1 -- Q1.D\n  - 1,1 -- Q1.G\n  - Q1.S -- 3,5'))).toContain('M_Q1 N2 N1 0 0 M_2N7000');
    expect(deckOf(across('  R1: resistor 1,1 3,1 1k\n  Q1: njfet 3,3', '', '  - 3,1 -- Q1.D\n  - 1,5 -- Q1.G\n  - Q1.S -- 3,5'))).toContain('J_Q1 N2 0 0 M_STD_njfet');
    const amp = across('  U1: opamp 5,3 +up LM358\n  R1: resistor 7,3 7,5 1k', '', '  - 1,1 -- U1.+\n  - U1.out -- 7,3\n  - U1.- -- 7,3');
    expect(deckOf(amp)).toContain('X_U1 N1 N2 N2 OPAMP_1000000');
    expect(said(amp)).toContain('振り切れない');
    const parts = '  T1: transformer 4,3\n  R1: resistor 7,2 7,5 50';
    const wires = '  - 1,1 -- T1.A1\n  - T1.A2 -- 3,5\n  - T1.B1 -- 7,2\n  - T1.B2 -- 5,5';
    expect(refusedOf(across(parts, '', wires))).toContain('lp=2u');
    expect(deckOf(across(parts, '  T1: lp=2u ls=8u k=0.99', wires))).toContain('K_T1 L_T1_p L_T1_s 0.99');
  });
});

describe('spice: の欄の誤り', () => {
  const errors = (line: string): string => compileCircuit(`${RC}  ${line}\n`).errors.map((error) => `${error.line}: ${error.message}`).join('\n');

  test.each([
    ['R9: r=1k', 'その ID の部品がありません'], ['R1: freq=1k', 'resistor に freq= は効きません'], ['R1: x=1', '知らない鍵です'],
    ['R1: r', '「鍵=値」'], ['R1: r=1k r=2k', '2 度'], ['V1: freq=1Meg', '1Meg を読めません'], ['in: R1', '電源の部品 ID ではありません'],
    ['out: nowhere', '名前のネットがありません'], ['R1: r=0 state=maybe', 'on か off'], ['analysis: op', '2 度書かれています'],
  ])('%s', (line, reason) => {
    expect(errors(line)).toContain(`${line.startsWith('in:') || line.startsWith('out:') ? 10 : 12}: `);
    expect(errors(line)).toContain(reason);
  });
});

describe('値の差し替え', () => {
  test('spice: の欄が値を決めている部品と、読めないフェンスは、理由を言って断る', () => {
    const fixed = RC.replace('spice:\n', 'spice:\n  R1: r=1k\n');
    expect(replaceValues(fixed, { R1: '9k' }).errors.map(({ message }) => message).join()).toContain('r= が値を決めている');
    const broken = replaceValues(RC.replace('wires:', 'wirez:'), { R1: '9k' }).errors.map(({ message }) => message).join();
    expect(broken).toContain('wirez');
    expect(broken).not.toContain('2 端子');
  });

  test('値の字だけを書き替え、図もネットリストもその値になる', () => {
    const { source, errors } = replaceValues(RC, { R1: '2.2k', C1: '47n' });
    expect(errors).toEqual([]);
    expect(source).toBe(RC.replace('3,1 1k', '3,1 2.2k').replace('100n', '47n'));
    expect(deckOf(source)).toContain('R1 N1 out 2200\nC1 out 0 4.7e-8');
  });

  test('値の無い行・引用符・後ろの札と注記を残す', () => {
    const source = 'parts:\n  R1: "resistor 1,1 3,1 l=Rx" # 注記\n  R2: resistor 3,1 5,1 10k i=i1\n';
    expect(replaceValues(source, { R1: '1k', R2: '22k' }).source).toBe('parts:\n  R1: "resistor 1,1 3,1 1k l=Rx" # 注記\n  R2: resistor 3,1 5,1 22k i=i1\n');
  });

  test('無い部品・読めない値・2 端子でない部品は断り、本文は変えない', () => {
    const { source, errors } = replaceValues(RC, { R9: '1k', R1: 'big', G1: '1k' });
    expect(source).toBe(RC);
    expect(errors).toHaveLength(3);
  });
});

describe('足した解析', () => {
  test.each([
    ['fft 1u 20m', { kind: 'fft', step: 1e-6, stop: 0.02, start: 0 }],
    ['noise dec 10 10 100k', { kind: 'noise', scale: 'dec', points: 10, from: 10, to: 1e5 }],
    ['disto oct 2 1k 8k', { kind: 'disto', scale: 'oct', points: 2, from: 1e3, to: 8e3 }],
    ['sp lin 5 1M 5M', { kind: 'sp', scale: 'lin', points: 5, from: 1e6, to: 5e6 }],
    ['pz', { kind: 'pz' }], ['tf', { kind: 'tf' }], ['sens', { kind: 'sens' }],
    ['dc temp -40 85C 5', { kind: 'dc', source: 'temp', from: -40, to: 85, step: 5 }],
    ['dc V1 0 5 100m I1 0A 50u 10u', { kind: 'dc', source: 'V1', from: 0, to: 5, step: 0.1, outer: { source: 'I1', from: 0, to: 5e-5, step: 1e-5 } }],
  ])('%s を読む', (text, value) => {
    expect(readAnalysis(text)).toEqual({ ok: true, value });
  });

  test.each([
    ['fft 20m 1u', '刻み < 長さ'], ['noise 10 1M', '解析を読めません'], ['pz V1', '解析を読めません'], ['.noise v(out) V1 dec 10 1 1k', 'SPICE の行ではなく'],
    ['dc V1 0 5 1 V1 0 5 1', '同じです'], ['dc V1 0 5 1 V2 0 5', '解析を読めません'], ['dc temp -400 0 10', '-270〜1000'], ['dc temp 0 5V 1', '5V を読めません'],
  ])('%s を断る', (text, reason) => {
    const read = readAnalysis(text);
    expect(read.ok ? '' : read.message).toContain(reason);
  });

  test('点の数は、2 つの電源なら掛け算になる', () => {
    const read = readAnalysis('dc V1 0 5 100m V2 0 2 500m');
    expect(read.ok ? pointsOf(read.value) : -1).toBe(51 * 5);
  });

  test('入口と出口を、それぞれの SPICE の行にする', () => {
    const lineOf = (analysis: string): string => deckOf(RC, analysis).split('\n').find((line) => line.startsWith('.') && !line.startsWith('.model')) ?? '';
    expect(lineOf('noise dec 10 10 1k')).toBe('.noise v(out) V1 dec 10 10 1000 1');
    expect(lineOf('pz')).toBe('.pz N1 0 out 0 vol pz');
    expect(lineOf('tf')).toBe('.tf v(out) V1');
    expect(lineOf('sens')).toBe('.sens v(out)');
    expect(deckOf(RC, 'disto dec 5 100 1k')).toContain('V1 N1 0 DC 0 AC 1 DISTOF1 1\n');
    expect(said(RC, 'disto dec 5 100 1k')).toContain('振幅 1 V');
    expect(deckOf(RC.replace('spice:\n', 'spice:\n  V1: freq=1k\n'), 'fft 1u 5m')).toContain('.tran 0.000001 0.005 0 0.000001\n');
  });

  test('電流源を入口にすると、向きを合わせて電流の口で書く', () => {
    const source = 'parts:\n  I1: isource 1,3 1,1 1m\n  R1: resistor 1,1 1,3 1k\n  G1: ground 1,3\n  out: port 1,1\nspice:\n  in: I1\n';
    expect(deckOf(source, 'pz')).toContain('.pz out 0 out 0 cur pz');
    expect(refusedOf(source, 'sp dec 5 1k 1M')).toContain('電圧の電源');
  });

  test('sp は両端に口を足し、出口の口は直流を切る。z0= で抵抗を替える', () => {
    const { deck, ports } = spiceOf(RC.replace('spice:\n', 'spice:\n  V1: z0=75\n'), 'sp dec 5 1k 1M');
    expect(deck).toContain('V1 port1 0 DC 0 AC 2\nR_port_V1 port1 N1 75\n');
    expect(deck).toContain('C_port_out out port2 1\nR_port_out port3 port2 75\nV_port_out port3 0 DC 0 AC 0\n');
    expect(ports).toEqual({ first: 'V1', second: 'V_port_out', ohms: 75 });
  });

  test('入口か出口が決まらなければ、回す前に断る', () => {
    const plain = across('  R1: resistor 1,1 5,1 1k\n  R2: resistor 5,1 5,5 1k');
    for (const analysis of ['noise dec 5 1 1k', 'pz', 'tf', 'disto dec 5 1 1k', 'sp dec 5 1 1k']) expect(refusedOf(plain, analysis)).toContain('入口の電源が決まりません');
    expect(refusedOf(plain, 'sens')).toContain('見る場所が決まりません');
    expect(refusedOf(RC.replace('out: port 4,1', 'out: port 3,3'), 'sens')).toContain('GND は見られません');
  });

  test('雑音を数えるときは、こちらで足した抵抗を黙らせる', () => {
    const source = RC.replace('R1: resistor 1,1 3,1 1k', 'R1: capacitor 1,1 3,1 1n');
    expect(deckOf(source, 'noise dec 5 1 1k')).toContain('R_leak_out out 0 1000000000 noisy=0');
    expect(deckOf(source, 'ac dec 5 1 1k')).not.toContain('noisy');
  });

  test('ほかの電源の ac= は、入口を 1 つに決める解析には入れない', () => {
    const source = RC.replace('  G1:', '  B2: battery 6,1 6,3 5\n  R9: resistor 6,1 4,1 1k\n  G1:').replace('  - 1,3 -- 3,3\n', '  - 1,3 -- 3,3 -- 6,3\n').replace('spice:\n', 'spice:\n  in: V1\n  B2: ac=1\n');
    expect(deckOf(source, 'ac dec 5 1 1k')).toMatch(/V_B2 \S+ 0 DC 5 AC 1/);
    expect(deckOf(source, 'pz')).toMatch(/V_B2 \S+ 0 DC 5\n/);
  });
});

describe('温度と、始めの値', () => {
  const withSpice = (line: string): string => RC.replace('spice:\n', `spice:\n  ${line}\n`);

  test('temp: は素の数でも読み、.temp にする。温度を振るときは使わず、そう言う', () => {
    expect(deckOf(withSpice('temp: 85'))).toContain('.temp 85\n.ac');
    expect(deckOf(withSpice('temp: -40C'))).toContain('.temp -40\n');
    const swept = withSpice('temp: 85');
    expect(deckOf(swept, 'dc temp 0 100 10')).toContain('.dc temp 0 100 10\n');
    expect(deckOf(swept, 'dc temp 0 100 10')).not.toContain('.temp');
    expect(said(swept, 'dc temp 0 100 10')).toContain('temp: は使いません');
    expect(spiceOf(withSpice('temp: 85k')).errors.join()).toContain('85k を読めません');
    expect(spiceOf(withSpice('temp: 2000')).errors.join()).toContain('-270〜1000');
  });

  test('temp という名前の部品があるときは、温度と取り違えずに断る', () => {
    expect(spiceOf(RC.replaceAll('V1', 'temp'), 'dc temp 0 5 1').errors.join()).toContain('温度の意味');
  });

  test('ic= は単位で確かめ、時間波形のときだけ書いて uic で始める', () => {
    const timed = RC.replace('spice:\n', 'spice:\n  V1: freq=1k\n  C1: ic=5V\n');
    expect(deckOf(timed, 'tran 1u 1m')).toContain('C1 out 0 1e-7 IC=5\n');
    expect(deckOf(timed, 'tran 1u 1m')).toContain('.tran 0.000001 0.001 0 0.000001 uic\n');
    expect(said(timed, 'tran 1u 1m')).toContain('動作点を求めずに始めます');
    expect(deckOf(timed)).not.toContain('IC=');
    expect(said(timed)).toContain('時間波形 (tran・fft) を回すときだけ');
    expect(spiceOf(timed.replace('5V', '5')).errors.join()).toContain('5V / 0V / 10mA');
    expect(spiceOf(timed.replace('5V', '5m')).errors.join()).toContain('単位がありません');
    expect(refusedOf(timed.replace('5V', '5mA'), 'tran 1u 1m')).toContain('容量の ic= は電圧');
    expect(spiceOf(timed.replace('C1: ic', 'R1: ic')).errors.join()).toContain('ic= は効きません');
  });

  test('電源と輪になったコイルに抵抗を入れても、ic= は残る', () => {
    expect(deckOf(across('  L1: inductor 1,1 1,5 1m', '  L1: ic=10mA'), 'tran 1u 1m')).toMatch(/L1 N1 coil1 0\.001 IC=0\.01\nR_coil_L1 coil1 0 0\.001/);
  });
});

describe('電流計を見る', () => {
  const meter = across('  A1: ammeter 1,1 5,1\n  R1: resistor 5,1 5,5 1k', '  out: A1');

  test('dc では out: に電流計を書ける。ほかの解析では断る', () => {
    const { deck, meter: seen, output } = spiceOf(meter, 'dc B1 0 5 1');
    expect(deck).toContain('.dc V_B1 0 5 1');
    expect(seen).toEqual({ part: 'A1', element: 'V_A1', type: 'ammeter' });
    expect(output).toBeNull();
    expect(refusedOf(meter, 'tran 1u 1m')).toContain('dc だけです');
  });
});

test('半導体のモデルの、温度で変わる数を足しても、27 ℃ の数は変わらない (EG と XTI だけ)', () => {
  expect(modelOf('1N5819')?.model.params).toBe('IS=3.2u N=1.1 RS=0.06 CJO=250p BV=40 EG=0.69 XTI=2');
  expect(modelOf('1N60')?.model.params).toContain('EG=0.67');
});
