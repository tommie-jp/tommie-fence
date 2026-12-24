import { describe, expect, test } from 'vitest';
import { lookupPinoutNames } from 'fence-kit';
import { compileCircuit } from '../index.ts';
import { AMPS, TIMERS, TIMER_PINS, regulatorOf } from './ics.ts';

/** 5 V と GND のある図。左の端 (1,1) が 5 V、下の線 (n,9) が GND。 */
const board = (parts: readonly string[], wires: readonly string[], spice: readonly string[] = [], analysis = 'op'): string => [
  'parts:', '  VCC: vcc 1,1 5V', '  G1: ground 1,9', ...parts.map((line) => `  ${line}`),
  'wires:', ...['1,1 -- 14,1', '1,9 -- 14,9', ...wires].map((line) => `  - ${line}`),
  'spice:', `  analysis: ${analysis}`, ...spice.map((line) => `  ${line}`), '',
].join('\n');

const read = (source: string) => {
  const { spice, errors } = compileCircuit(source, { spice: true });
  const text = (rows: readonly { readonly message: string }[] = []): string => rows.map(({ message }) => message).join('\n');
  return { deck: spice?.deck ?? '', refused: text(spice?.refused), said: text(spice?.assumed), errors: text(errors), elements: spice?.elements ?? [] };
};
/** IC の素子の行から、足の並びを名前 → 節点にする。 */
const wired = (deck: string, element: string): Readonly<Record<string, string>> => {
  const words = new RegExp(`^${element} (.*)$`, 'm').exec(deck)?.[1]?.split(' ') ?? [];
  const pins = new RegExp(`^\\.subckt ${words.at(-1)} (.*)$`, 'm').exec(deck)?.[1]?.split(' ') ?? [];
  expect(words.length).toBe(pins.length + 1);
  return Object.fromEntries(pins.map((pin, index) => [pin, words[index] ?? '']));
};

const LOAD = ['RL: resistor 12,3 12,9 1k', 'out: port 12,3'];
/** 足ごとに違う節点へ、抵抗越しにつなぐ (結び違いが分かるように)。 */
const spread = (pins: readonly string[]) => ({
  parts: pins.map((_, index) => `R${index + 1}: resistor ${10 + index * 0.25},5 ${10 + index * 0.25},9 1k`),
  points: pins.map((_, index) => `${10 + index * 0.25},5`),
});

describe('足の結び方', () => {
  test('モデルの足の名前は、どれも部品カードにある', () => {
    for (const [model, { plus, minus, channels }] of Object.entries(AMPS)) {
      const names = lookupPinoutNames(model)?.names ?? [];
      expect([plus, minus, ...channels.flatMap(({ inp, inn, out }) => [inp, inn, out])].filter((name) => !names.includes(name)), model).toEqual([]);
    }
    for (const [model, { power }] of Object.entries(TIMERS)) expect([...TIMER_PINS, power].filter((name) => !lookupPinoutNames(model)?.names.includes(name)), model).toEqual([]);
  });

  // データシートの番号 (TI SLFS022K、SLOS068AB) を手で書いたもの。カードの名前とは別に突き合わせる。
  test.each([
    ['dip8 5,5 NE555', { gnd: 1, trig: 2, out: 3, reset: 4, cont: 5, thres: 6, disch: 7, vcc: 8 }, 'X_U1'],
    ['ic 5,5 NE555P', { gnd: 1, trig: 2, out: 3, reset: 4, cont: 5, thres: 6, disch: 7, vcc: 8 }, 'X_U1'],
    ['kicad 5,5 Timer/NE555P', { gnd: 1, trig: 2, out: 3, reset: 4, cont: 5, thres: 6, disch: 7, vcc: 8 }, 'X_U1'],
    ['dip8 5,5 LM358N', { out: 1, inn: 2, inp: 3, vn: 4, vp: 8 }, 'X_U1'],
    ['dip8 5,5 LM358N', { out: 7, inn: 6, inp: 5, vn: 4, vp: 8 }, 'X_U1_2'],
    ['dip8 5,5 TL072', { out: 7, inn: 6, inp: 5, vn: 4, vp: 8 }, 'X_U1_2'],
    ['dip14 5,5 LM324', { out: 14, inn: 13, inp: 12, vn: 11, vp: 4 }, 'X_U1_4'],
  ])('%s の番号は、データシートの足につながる (%o)', (written, numbers, element) => {
    const count = written.startsWith('dip14') ? 14 : 8;
    const pins = Array.from({ length: count }, (_, index) => `${index + 1}`);
    const { parts, points } = spread(pins);
    const names = pins.map((_, index) => `p${index + 1}: port ${points[index]}`);
    const { deck, refused } = read(board([`U1: ${written}`, ...parts, ...names], pins.map((pin, index) => `U1.${pin} -- ${points[index]}`)));
    expect(refused).toBe('');
    expect(wired(deck, element)).toEqual(Object.fromEntries(Object.entries(numbers).map(([pin, at]) => [pin, `p${at}`])));
  });

  test('KiCad のユニットに分かれた LM358 は、電源のユニットから電源を取る', () => {
    const parts = ['U1A: kicad 4,3 Amplifier_Operational/LM358', 'U1B: kicad 4,6 Amplifier_Operational/LM358', 'U1C: kicad 8,5 Amplifier_Operational/LM358', ...LOAD, 'inb: port 2,6', 'RB: resistor 2,6 2,9 1k', 'outb: port 6,6'];
    const wires = ['1,1 -- U1A.3', 'U1A.2 -- 12,3', 'U1A.1 -- 12,3', '2,6 -- U1B.5', 'U1B.6 -- 6,6', 'U1B.7 -- 6,6', 'U1C.8 -- 8,1', 'U1C.4 -- 8,9'];
    const { deck, refused, said } = read(board(parts, wires));
    expect(refused).toBe('');
    expect(wired(deck, 'X_U1A')).toEqual({ inp: 'VCC', inn: 'out', out: 'out', vp: 'VCC', vn: '0' });
    expect(wired(deck, 'X_U1A_2')).toEqual({ inp: 'inb', inn: 'outb', out: 'outb', vp: 'VCC', vn: '0' });
    expect(said.match(/LM358/g)).toHaveLength(1);
    // 電源のユニットを描いていなければ、電圧を書かせる。どのユニットに書いてもよい。
    const bare = [parts.filter((line) => !line.startsWith('U1C')), wires.filter((line) => !line.startsWith('U1C'))] as const;
    expect(read(board(...bare)).refused).toContain('電源のユニットが図にありません (描くか、spice: に U1A: vp=5 vn=0');
    expect(read(board(...bare, ['U1B: vp=9 vn=0'])).deck).toContain('V_rail_U1A_vp supply1 0 DC 9');
  });

  test('regulator の記号と KiCad の L7805', () => {
    const wires = ['1,1 -- U1.1', 'U1.2 -- 5,9', 'U1.3 -- 12,3'];
    for (const written of ['regulator 5,3 LM7805', 'regulator 5,3 78L05', 'kicad 5,3 Regulator_Linear/L7805']) {
      const { deck, refused } = read(board([`U1: ${written}`, ...LOAD], wires));
      expect(refused).toBe('');
      expect(wired(deck, 'X_U1')).toEqual({ in: 'VCC', ref: '0', out: 'out' });
    }
  });

  test('型番から引けるレギュレーターと、引かない物', () => {
    expect(['7805', 'L7805CV', 'uA7812', 'LM7815', '78L05', 'UA78L09'].map((name) => regulatorOf(name)?.name)).toEqual(['7805', '7805', '7812', '7815', '78L05', '78L09']);
    expect(['7905', '78M05', '7833', '78L33', 'LM317L', 'LM337', 'AMS1117'].map(regulatorOf)).toEqual(Array.from({ length: 7 }, () => null));
  });
});

describe('間違った回路を回さない', () => {
  const TIMER = ['U1.8 -- 1,1', 'U1.1 -- 5,9', 'U1.2 -- 1,1', 'U1.6 -- 5,9', 'U1.3 -- 12,3'];

  test('555 の RESET の付け忘れは断って直し方を言い、CONT と DISCH は開いていてよい', () => {
    const { refused } = read(board(['U1: dip8 5,5 NE555', ...LOAD], TIMER));
    expect(refused).toContain('RESET (RESET は使わないなら VCC につなぎます)');
    const { deck, said } = read(board(['U1: dip8 5,5 NE555', ...LOAD], [...TIMER, 'U1.4 -- 1,1']));
    expect(wired(deck, 'X_U1')).toMatchObject({ cont: 'open1', disch: 'open2' });
    expect(deck).toContain('.options trtol=1\n');
    expect(said).toContain('自分で書いた代表値のモデル');
  });

  test('オペアンプの電源の足と、片方だけの入力の付け忘れは断る。使っていない回路は数えない', () => {
    const part = ['U1: dip8 5,5 LM358', ...LOAD];
    const follow = ['U1.3 -- 1,1', 'U1.2 -- 12,3', 'U1.1 -- 12,3'];
    expect(read(board(part, follow)).refused).toContain('電源の足がつながっていません: V+ / V-');
    expect(read(board(part, [...follow.slice(1), 'U1.8 -- 1,1', 'U1.4 -- 5,9'])).refused).toContain('IN1+');
    const { deck, said } = read(board(part, [...follow, 'U1.8 -- 1,1', 'U1.4 -- 5,9']));
    expect(deck.match(/^X_/gm)).toHaveLength(1);
    expect(said).toContain('出力 OUT2 がつながっていない回路は数えていません');
  });

  test('モデルに無い型番・足・レギュレーターは断り、外し方を言う', () => {
    const wires = ['1,1 -- U1.1', 'U1.2 -- 5,9', 'U1.3 -- 12,3'];
    for (const written of ['dip8 5,5 NE5532', 'dip8 5,5 LM393', 'dip8 5,5', 'dip28 5,5 ATmega328P', 'regulator 5,3 7905', 'regulator 5,3', 'ic3 5,3 UM66T', 'kicad 5,3 Regulator_Linear/L7905']) {
      expect(read(board([`U1: ${written}`, ...LOAD], wires)).refused, written).toContain('外して計算するなら spice: に U1: state=off');
    }
  });

  test('disto は IC のひずみを数えられないので断り、noise は IC の雑音が無いと言う', () => {
    const source = (analysis: string): string => board(['U1: opamp 5,3 LM358', 'V1: sine 3,3 3,9 100m', 'RL: resistor 12,3 12,9 1k', 'out: port 12,3'], ['3,3 -- U1.+', 'U1.- -- 12,3', 'U1.out -- 12,3'], ['U1: vp=5 vn=0'], analysis);
    expect(read(source('disto dec 10 10 1k')).refused).toContain('disto は U1 のひずみを数えられません');
    expect(read(source('noise dec 10 10 1k')).said).toContain('U1 の中の雑音は数えていません');
  });
});

describe('opamp の記号の電源', () => {
  const amp = (value: string, ...spice: string[]) => read(board([`U1: opamp 5,3 +up${value}`, ...LOAD], ['1,1 -- U1.+', 'U1.- -- 12,3', 'U1.out -- 12,3'], spice));

  test('書かなければ今までどおり理想のまま、書き方を言う', () => {
    const { deck, said } = amp(' LM358');
    expect(deck).toContain('OPAMP_1000000');
    expect(said).toContain('spice: に U1: vp=5 vn=0 と電源の電圧を書きます');
  });

  test('書けば振り切れるモデルになる。型番の無い物は、電源いっぱいまで振れる標準の物', () => {
    const { deck, said } = amp(' LM358P', 'U1: vp=9 vn=-9');
    expect(deck).toContain('V_rail_U1_vp supply1 0 DC 9\nV_rail_U1_vn supply2 0 DC -9\n');
    expect(wired(deck, 'X_U1')).toEqual({ inp: 'VCC', inn: 'out', out: 'out', vp: 'supply1', vn: 'supply2' });
    expect(said).toContain('U1 (LM358P → LM358) を、自分で書いた代表値のモデルで回します');
    expect(amp('', 'U1: vp=5 vn=0 gbw=10M').deck).toContain('OPA_PLAIN_10000000');
    expect(amp(' NJM4580', 'U1: vp=5 vn=0').said).toContain('U1 (NJM4580) は、型番のモデルが無いので標準のオペアンプで回します');
  });

  test('片方だけ・上下が逆は、行番号つきで断る', () => {
    expect(amp('', 'U1: vp=5').errors).toContain('vp= と vn= は両方書きます');
    expect(amp('', 'U1: vp=5 vn=0 gbw=0').refused).toContain('gbw は 0 より大きい値にします');
    expect(amp('', 'U1: vp=0 vn=5').errors).toContain('vp= は vn= より高い電圧にします');
  });
});

describe('外して計算する (state=off)', () => {
  const wires = ['U1.1 -- 5,9', 'U1.8 -- 1,1', 'U1.3 -- 12,3'];
  const parts = (written: string): string[] => [`U1: ${written}`, ...LOAD, 'RP: resistor 12,1 12,3 1k'];

  test('書いた IC だけを外し、外したと言う。書かなければ断る', () => {
    const { deck, said } = read(board(parts('dip8 5,5 ATtiny85'), wires, ['U1: state=off']));
    expect(deck).toContain('RL out 0 1000');
    expect(deck).not.toContain('U1');
    expect(said).toContain('U1 (ATtiny85) は外して計算しました');
    expect(read(board(parts('dip8 5,5 ATtiny85'), wires)).refused).toContain('state=off');
    // もう 1 つの IC は、書かなければ断ったまま。
    expect(read(board([...parts('dip8 5,5 ATtiny85'), 'U2: dip8 8,5 LM386'], [...wires, 'U2.4 -- 8,9'], ['U1: state=off'])).refused).toContain('U2 (dip8)');
  });

  test('モデルのある IC も外せる。KiCad のユニットは 1 つずつ', () => {
    expect(read(board(parts('dip8 5,5 NE555'), wires, ['U1: state=off'])).deck).not.toContain('NE555');
    const two = ['U1A: kicad 4,3 74xx/74HC00', 'U1B: kicad 4,6 74xx/74HC00', ...LOAD, 'RP: resistor 12,1 12,3 1k'];
    expect(read(board(two, ['U1A.3 -- 12,3'], ['U1A: state=off'])).refused).toContain('U1B (kicad)');
    expect(read(board(two, ['U1A.3 -- 12,3'], ['U1A: state=off', 'U1B: state=off'])).deck).toContain('RL out 0 1000');
  });

  test('state=on と、開閉する部品には効かない', () => {
    expect(read(board(parts('dip8 5,5 ATtiny85'), wires, ['U1: state=on'])).errors).toContain('state=off (外して計算する) だけ');
    expect(read(board([...LOAD, 'K1: relay 5,5'], [], ['K1: state=off'])).errors).toContain('relay に state= は効きません');
    expect(read(board([...LOAD, 'Q1: npn 5,5'], [], ['Q1: state=off'])).errors).toContain('npn に state= は効きません');
  });

  test('見る場所が、外した IC にしかつながっていなければ断る', () => {
    const source = board(['U1: dip8 5,5 ATtiny85', 'V1: sine 12,5 12,9 1', 'R1: resistor 12,5 14,9 1k', 'out: port 9,3'], ['U1.8 -- 1,1', 'U1.3 -- 9,3'], ['U1: state=off'], 'ac dec 10 10 1k');
    expect(read(source).refused).toContain('見る場所 out には、計算する部品がつながっていません');
  });
});
