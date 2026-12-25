import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { compileCircuit, replaceValues } from '../index.ts';

/** GitHub の KiCad の回路図でよく使う記号を、書き替えずに計算する (52 の docs/208)。 */

type PinRow = readonly [number: string, name: string, electrical?: string, at?: readonly [number, number, number]];
const pinText = ([number, name, electrical = 'passive', at]: PinRow, index: number): string => {
  const [x, y, angle] = at ?? [index * 5.08, 0, 0];
  return `(pin ${electrical} line (at ${x} ${y} ${angle}) (length 2.54) (name "${name}") (number "${number}"))`;
};
const symbol = (name: string, units: readonly (readonly PinRow[])[], description = ''): KicadSymbolText => ({
  text: `(kicad_symbol_lib (symbol "${name}" (property "Description" "${description}") ${units.map((pins, unit) => `(symbol "${name}_${unit + 1}_1" ${pins.map((row, index) => pinText(row, index)).join(' ')})`).join(' ')}))`,
});
const TWO: readonly PinRow[] = [['1', ''], ['2', '']];
const amp = (out: string, inn: string, inp: string, kind = 'output'): readonly PinRow[] => [[inp, '+', 'input'], [inn, '-', 'input'], [out, '', kind]];
const throws = (common: string, first: string, second: string): readonly PinRow[] =>
  [[common, 'B', 'passive', [-5.08, 0, 0]], [first, 'A', 'passive', [5.08, 2.54, 180]], [second, 'C', 'passive', [5.08, -2.54, 180]]];
const JUMPER: readonly PinRow[] = [['1', 'A'], ['2', 'C'], ['3', 'B']];
const SOURCES = ['VDC', 'IDC', 'VSIN', 'VPULSE', 'VPWL', 'ISIN', 'IPULSE', 'IPWL', 'VEXP'];
const CONTROL: readonly PinRow[] = [['1', 'N+'], ['2', 'N-'], ['3', 'C+'], ['4', 'C-']];

const SYMBOLS: Record<string, KicadSymbolText> = {
  ...Object.fromEntries(SOURCES.map((name) => [`Simulation_SPICE/${name}`, symbol(name, [TWO])])),
  'Device/R': symbol('R', [TWO]), 'Device/C': symbol('C', [TWO]), 'Device/L': symbol('L', [TWO]), 'Device/D_Zener': symbol('D_Zener', [[['1', 'K'], ['2', 'A']]]),
  'Device/Battery': symbol('Battery', [[['1', '+'], ['2', '-']]]),
  'Device/Q_NPN_BEC': symbol('Q_NPN_BEC', [[['1', 'B'], ['2', 'E'], ['3', 'C']]], 'NPN transistor, base/emitter/collector'),
  'Transistor_BJT/BC857': symbol('BC857', [[['1', 'B'], ['2', 'E'], ['3', 'C']]], '0.1A Ic, 45V Vce, PNP Transistor'),
  'Simulation_SPICE/D': symbol('D', [[['1', 'K'], ['2', 'A']]]),
  'Simulation_SPICE/NPN': symbol('NPN', [[['1', 'C'], ['2', 'B'], ['3', 'E']]]),
  'Simulation_SPICE/PNP': symbol('PNP', [[['1', 'C'], ['2', 'B'], ['3', 'E']]]),
  'Simulation_SPICE/NMOS': symbol('NMOS', [[['1', 'D'], ['2', 'G'], ['3', 'S']]]),
  'Simulation_SPICE/NMOS_Substrate': symbol('NMOS_Substrate', [[['1', 'D'], ['2', 'G'], ['3', 'S'], ['4', 'Bulk']]]),
  'Simulation_SPICE/NJFET': symbol('NJFET', [[['1', 'D'], ['2', 'G'], ['3', 'S']]]),
  'Simulation_SPICE/Potentiometer': symbol('Potentiometer', [[['1', '1'], ['2', '2'], ['3', '3']]]),
  ...Object.fromEntries(['ESOURCE', 'GSOURCE', 'SWITCH'].map((name) => [`Simulation_SPICE/${name}`, symbol(name, [CONTROL])])),
  'Simulation_SPICE/BSOURCE': symbol('BSOURCE', [[['1', 'N+'], ['2', 'N-']]]),
  'Simulation_SPICE/TLINE': symbol('TLINE', [[['1', ''], ['2', ''], ['3', ''], ['4', '']]]),
  'Simulation_SPICE/VOLTMETER_DIFF': symbol('VOLTMETER_DIFF', [[['1', '+'], ['2', '-'], ['3', 'out']]]),
  'Simulation_SPICE/NPN_Substrate': symbol('NPN_Substrate', [[['1', 'C'], ['2', 'B'], ['3', 'E'], ['4', 'Substrate']]]),
  'Simulation_SPICE/OPAMP': symbol('OPAMP', [[['1', '+', 'input'], ['2', '-', 'input'], ['3', 'V+', 'power_in'], ['4', 'V-', 'power_in'], ['5', '', 'output']]]),
  'Amplifier_Operational/TL082': symbol('TL082', [amp('1', '2', '3'), amp('7', '6', '5'), [['8', 'V+', 'power_in'], ['4', 'V-', 'power_in']]]),
  'Amplifier_Operational/TL081': symbol('TL081', [[['1', 'NULL', 'input'], ...amp('6', '2', '3'), ['5', 'NULL', 'input'], ['7', 'V+', 'power_in'], ['4', 'V-', 'power_in'], ['8', 'NC', 'no_connect']]]),
  'Amplifier_Operational/MCP6001U': symbol('MCP6001U', [[...amp('4', '3', '1'), ['5', 'V+', 'power_in'], ['2', 'V-', 'power_in']]]),
  'Amplifier_Operational/OPA2134': symbol('OPA2134', [amp('1', '2', '3'), amp('7', '6', '5'), [['8', 'V+', 'power_in'], ['4', 'V-', 'power_in']]]),
  'Comparator/LM339': symbol('LM339', [amp('2', '4', '5', 'open_collector'), amp('1', '6', '7', 'open_collector'), amp('13', '10', '11', 'open_collector'), amp('14', '8', '9', 'open_collector'), [['3', 'V+', 'power_in'], ['12', 'V-', 'power_in']]]),
  'Timer/NE555': symbol('NE555', [[['1', 'GND'], ['2', 'TR'], ['3', 'Q'], ['4', 'R'], ['5', 'CV'], ['6', 'THR'], ['7', 'DIS'], ['8', 'VCC']]]),
  'Timer/SA555D': symbol('SA555D', [[['1', 'GND'], ['2', 'TRIG'], ['3', 'OUT'], ['4', '~{RST}'], ['5', 'CONT'], ['6', 'THRES'], ['7', 'DISCH'], ['8', 'VCC']]]),
  'Timer/ICM7555xP': symbol('ICM7555xP', [[['1', 'GND'], ['2', 'TRIG'], ['3', 'OUT'], ['4', '~{RST}'], ['5', 'CONT'], ['6', 'THRES'], ['7', 'DISCH'], ['8', 'VCC']]]),
  'Switch/SW_SPDT': symbol('SW_SPDT', [throws('2', '1', '3')]),
  // 共通の端が 1 番の物 (番号と名前では決まらず、向きで決まる)。
  'Switch/SW_SPDT_XKB_DMx-xxxx-1': symbol('SW_SPDT_XKB_DMx-xxxx-1', [[['1', 'A', 'passive', [-5.08, 0, 0]], ['2', 'B', 'passive', [5.08, -2.54, 180]], ['3', 'C', 'passive', [5.08, 2.54, 180]]]]),
  'Jumper/SolderJumper_3_Bridged12': symbol('SolderJumper_3_Bridged12', [JUMPER]),
  'Jumper/SolderJumper_3_Bridged123': symbol('SolderJumper_3_Bridged123', [JUMPER]),
  'Jumper/Jumper_3_Open': symbol('Jumper_3_Open', [JUMPER]),
};

/** ピンを名前のネットへつなぐ。`parts` は `[ID, 記号と値, ピン → ネット]`。 */
type Row = readonly [id: string, written: string, nets: Readonly<Record<string, string>>];
function spiceOf(rows: readonly Row[], spice: readonly string[] = [], more: readonly string[] = []) {
  const nets = [...new Set(rows.flatMap(([, , pins]) => Object.values(pins)))];
  const at = (net: string): string => `${nets.indexOf(net) + 1},19`;
  const source = [
    'parts:', ...rows.map(([id, written], index) => `  ${id}: kicad ${5 + index * 5},5 ${written}`),
    ...nets.map((net) => (net === 'GND' ? `  GND: ground ${at(net)}` : `  ${net}: port ${at(net)}`)), `  R9: resistor ${at(nets[0] ?? '')} ${at('GND')} 1k`, ...more,
    'wires:', ...rows.flatMap(([id, , pins]) => Object.entries(pins).map(([number, net]) => `  - ${id}.${number} -- ${at(net)}`)),
    ...(spice.length === 0 ? [] : ['spice:', ...spice.map((line) => `  ${line}`)]), '',
  ].join('\n');
  const { errors, spice: made } = compileCircuit(source, { spice: true, cards: { ...EMPTY_CARD_TABLE, kicad: SYMBOLS } });
  const text = (list: readonly { readonly message: string }[] = []): string => list.map(({ message }) => message).join('\n');
  return { errors: text(errors), deck: made?.deck ?? '', lines: (made?.deck ?? '').split('\n'), refused: text(made?.refused), assumed: text(made?.assumed), input: made?.input ?? null };
}
const one = (written: string, nets: Readonly<Record<string, string>>, setting = '') => spiceOf([['U1', written, nets]], setting === '' ? [] : [`U1: ${setting}`]);

describe('図に書いた値で計算する', () => {
  test('抵抗・容量・コイル・電池は、記号の後ろの値で回る。spice: に書いた値が先に効く', () => {
    expect(one('Device/R 4k7', { 1: 'A', 2: 'GND' }).lines).toContain('R_U1 A 0 4700');
    expect(one('Device/C 100n', { 1: 'A', 2: 'GND' }).deck).toMatch(/C_U1 A 0 (1e-7|0\.0000001)/);
    expect(one('Device/Battery 9', { 1: 'A', 2: 'GND' }).lines).toContain('V_U1 A 0 DC 9');
    expect(one('Device/R 4k7', { 1: 'A', 2: 'GND' }, 'r=1k').lines).toContain('R_U1 A 0 1000');
  });

  test('値の型番が、記号の名前より先に効く', () => {
    expect(one('Transistor_BJT/BC857 2N3906', { 1: 'BA', 2: 'EM', 3: 'GND' }).lines).toContain('Q_U1 0 BA EM M_2N3906');
    expect(one('Device/D_Zener 5V1', { 1: 'A', 2: 'GND' }).deck).toContain('BV=5.1');
  });

  test('値が無いときは、図の値の書き方も言う', () => {
    expect(one('Device/R', { 1: 'A', 2: 'GND' }).refused).toContain('U1: r=');
  });
});

describe('Simulation_SPICE の記号', () => {
  test('トランジスタは、番号の順を名前で読む', () => {
    expect(one('Simulation_SPICE/NPN', { 1: 'CO', 2: 'BA', 3: 'GND' }).lines).toContain('Q_U1 CO BA 0 M_STD_npn');
    expect(one('Simulation_SPICE/PNP 2N3906', { 1: 'GND', 2: 'BA', 3: 'EM' }).lines).toContain('Q_U1 0 BA EM M_2N3906');
    expect(one('Simulation_SPICE/NMOS', { 1: 'DR', 2: 'GA', 3: 'GND' }).lines).toContain('M_U1 DR GA 0 0 M_STD_nmos');
    expect(one('Simulation_SPICE/NJFET', { 1: 'DR', 2: 'GA', 3: 'GND' }).lines).toContain('J_U1 DR GA 0 M_STD_njfet');
    expect(one('Simulation_SPICE/D', { 1: 'GND', 2: 'AN' }).lines).toContain('D_U1 AN 0 M_STD_diode');
    expect(one('Device/Q_NPN_BEC', { 1: 'BA', 2: 'GND', 3: 'CO' }).lines).toContain('Q_U1 CO BA 0 M_STD_npn');
  });

  test('基板のピンは、ソースと同じネットのときだけ回す', () => {
    expect(one('Simulation_SPICE/NMOS_Substrate', { 1: 'DR', 2: 'GA', 3: 'GND', 4: 'GND' }).lines).toContain('M_U1 DR GA 0 0 M_STD_nmos');
    expect(one('Simulation_SPICE/NMOS_Substrate', { 1: 'DR', 2: 'GA', 3: 'SO', 4: 'GND' }).refused).toContain('Bulk');
    expect(one('Simulation_SPICE/NMOS_Substrate', { 1: 'DR', 2: 'GA', 3: 'GND' }).refused).toContain('Bulk');
  });

  test('電源は + が 1 番。波の電源は、書き方をフェンスの電源と同じにする', () => {
    expect(one('Simulation_SPICE/VDC 12', { 1: 'A', 2: 'GND' }).lines).toContain('V_U1 A 0 DC 12');
    expect(one('Simulation_SPICE/IDC 1m', { 1: 'A', 2: 'GND' }).lines).toContain('I_U1 A 0 DC 0.001');
    const sine = spiceOf([['V1', 'Simulation_SPICE/VSIN 2', { 1: 'A', 2: 'GND' }]], ['analysis: tran 1u 1ms', 'V1: freq=1k']);
    expect(sine.deck).toContain('V1 A 0 SIN(0 2 1000 0 0 0)');
    expect(spiceOf([['V1', 'Simulation_SPICE/VPULSE 1', { 1: 'A', 2: 'GND' }]], ['analysis: tran 1u 1ms', 'V1: freq=1k offset=1']).deck).toMatch(/V1 A 0 (PULSE|PWL)\(/);
  });

  test('KiCad の電源も、利得の入口になる', () => {
    const { refused, input, deck, assumed } = spiceOf([['V1', 'Simulation_SPICE/VSIN 1', { 1: 'A', 2: 'GND' }]], ['analysis: ac dec 10 1 1k', 'out: A']);
    expect(refused).toBe('');
    expect(input).toMatchObject({ part: 'V1', net: 'A', node: 'A', ref: '0' });
    expect(deck).toContain('V1 A 0 DC 0 AC 1');
    expect(assumed).toContain('V1 を ac の入口にして');
    const named = spiceOf([['V1', 'Simulation_SPICE/VDC 5', { 1: 'A', 2: 'GND' }]], ['analysis: ac dec 10 1 1k', 'in: V1', 'out: A']);
    expect(named.errors + named.refused).toBe('');
    expect(named.input).toMatchObject({ part: 'V1' });
  });

  test('可変抵抗', () => {
    expect(one('Simulation_SPICE/Potentiometer 10k', { 1: 'A', 2: 'WIPE', 3: 'GND' }, 'pos=25%').lines).toEqual(expect.arrayContaining(['R_U1_a A WIPE 2500', 'R_U1_b WIPE 0 7500']));
  });

  test('式と、決めきれない波は断る', () => {
    expect(one('Simulation_SPICE/BSOURCE', { 1: 'A', 2: 'GND' }).refused).toContain('SPICE のモデルがありません');
    expect(one('Simulation_SPICE/VEXP', { 1: 'A', 2: 'GND' }).refused).toContain('SPICE のモデルがありません');
  });

  const wave = (written: string, setting: string, analysis = 'tran 1u 1ms') => spiceOf([['X1', written, { 1: 'A', 2: 'GND' }]], [`analysis: ${analysis}`, `X1: ${setting}`]);
  test('波の電流源は、電流で回す', () => {
    const sine = wave('Simulation_SPICE/ISIN 2m', 'freq=1k');
    expect(sine.deck).toContain('I_X1 A 0 SIN(0 0.002 1000 0 0 0)');
    expect(sine.assumed).toContain('0.002 A は振幅');
    expect(wave('Simulation_SPICE/IPULSE 1m', 'freq=1k duty=25% offset=1m').deck).toMatch(/I_X1 A 0 PULSE\(0 0\.002 /);
    expect(wave('Simulation_SPICE/ISIN 2m', '').refused).toContain('周波数が要ります');
  });

  test('折れ線の電源は、時刻と高さを並べる', () => {
    expect(wave('Simulation_SPICE/VPWL', 'pwl=0:0,1m:5,2m:-1').deck).toContain('V_X1 A 0 PWL(0 0 0.001 5 0.002 -1)');
    expect(wave('Simulation_SPICE/IPWL', 'pwl=0:0A,1m:5mA').deck).toContain('I_X1 A 0 PWL(0 0 0.001 0.005)');
    // 時間を回さない解析では、始めの高さ。
    expect(wave('Simulation_SPICE/VPWL', 'pwl=0:3,1m:5', 'op').deck).toContain('V_X1 A 0 DC 3');
    expect(one('Simulation_SPICE/VPWL', { 1: 'A', 2: 'GND' }).refused).toContain('折れ線の点がありません');
  });

  test('折れ線の書き間違いは、所を言って断る', () => {
    const wrong = (points: string): string => wave('Simulation_SPICE/VPWL', `pwl=${points}`).errors;
    expect(wrong('0:0')).toContain('2 つ以上');
    expect(wrong('1m:0,1m:5')).toContain('小さい順');
    expect(wrong('0:0,1:5')).toContain('接頭辞か単位');
    expect(wrong('0:0,1m:{x}')).not.toBe('');
    expect(wrong(Array.from({ length: 10_001 }, (_, at) => `${at}m:0`).join(','))).toContain('10000 個まで');
  });

  test('折れ線と一緒に書くと効かない鍵は、断る', () => {
    expect(wave('Simulation_SPICE/VPWL', 'v=12 pwl=0:0,1m:5').errors).toContain('v= は効きません');
    expect(wave('Simulation_SPICE/ISIN 2m', 'freq=1k pwl=0:0,1m:5mA').errors).toContain('pwl= は効きません');
    expect(wave('Simulation_SPICE/VPWL 5', 'pwl=0:0,1m:5').assumed).toContain('図の値ではなく');
  });

  test('高さの単位は、電圧源なら V、電流源なら A。違えば断る', () => {
    expect(wave('Simulation_SPICE/VPWL', 'pwl=0:0A,1m:5mA').errors).toContain('pwl= は V で書きます');
    expect(wave('Simulation_SPICE/IPWL', 'pwl=0:0V,1m:5mA').errors).toContain('混ざっています');
    expect(wave('Simulation_SPICE/ISIN 2m', 'freq=1k offset=1mV').errors).toContain('offset= は A で書きます');
    const right = wave('Simulation_SPICE/ISIN 2m', 'freq=1k offset=1mA');
    expect(right.errors).toBe('');
    expect(right.deck).toContain('SIN(0.001 0.002 1000');
  });

  const FOUR = { 1: 'A', 2: 'GND', 3: 'B', 4: 'GND' };
  test('制御電源は、利得の数だけを受ける', () => {
    expect(one('Simulation_SPICE/ESOURCE 10', FOUR).lines).toContain('E_U1 A 0 B 0 10');
    expect(one('Simulation_SPICE/ESOURCE', FOUR, 'gain=-100k').lines).toContain('E_U1 A 0 B 0 -100000');
    expect(one('Simulation_SPICE/GSOURCE 1m', FOUR).lines).toContain('G_U1 A 0 B 0 0.001');
    expect(one('Simulation_SPICE/ESOURCE', FOUR).refused).toContain('利得がありません');
    expect(one('Simulation_SPICE/ESOURCE V(1)', FOUR).refused).toContain('数として読めません');
  });

  test('電圧で開閉するスイッチは、閉じる電圧が要る', () => {
    const made = one('Simulation_SPICE/SWITCH', FOUR, 'thr=2.5 hys=100m ron=10');
    expect(made.deck).toMatch(/S_U1 A 0 B 0 (\S+)\n[\s\S]*\.model \1 SW \(VT=2\.5 VH=0\.1 RON=10 ROFF=1000000000000\)/);
    expect(one('Simulation_SPICE/SWITCH', FOUR).refused).toContain('閉じる電圧が分かりません');
    // 区切りと小数点を取り違えると、同じ名前になる 2 つ。
    const two = spiceOf([['S1', 'Simulation_SPICE/SWITCH', FOUR], ['S2', 'Simulation_SPICE/SWITCH', FOUR]], ['S1: thr=1 ron=5.1', 'S2: thr=1 hys=500m ron=1']);
    expect(two.deck?.match(/\.model \S+ SW/g)).toHaveLength(2);
    expect(one('Simulation_SPICE/SWITCH', FOUR, 'thr=1 ron=1k roff=10').refused).toContain('roff は ron より大きく');
  });

  test('線は、通る時間が要る', () => {
    expect(one('Simulation_SPICE/TLINE', FOUR, 'td=10n z0=75').lines).toContain('T_U1 A 0 B 0 Z0=75 TD=1e-8');
    expect(one('Simulation_SPICE/TLINE', FOUR, 'td=10n').assumed).toContain('50 Ω');
    expect(one('Simulation_SPICE/TLINE', FOUR).refused).toContain('通る時間');
  });

  test('差を見る電圧計は、差をそのまま GND から出す', () => {
    expect(spiceOf([['U1', 'Simulation_SPICE/VOLTMETER_DIFF', { 1: 'A', 2: 'B', 3: 'C' }], ['R1', 'Device/R 1k', { 1: 'B', 2: 'GND' }]]).deck).toContain('E_U1 C 0 A B 1');
  });

  test('トランジスタの基板のピンは、計算に入れないと言う (KiCad と同じ)', () => {
    const made = one('Simulation_SPICE/NPN_Substrate', { 1: 'CO', 2: 'BA', 3: 'EM', 4: 'GND' });
    expect(made.lines).toContain('Q_U1 CO BA EM M_STD_npn');
    expect(made.assumed).toContain('Substrate');
    expect(one('Simulation_SPICE/NPN_Substrate', { 1: 'CO', 2: 'BA', 3: 'GND' }).lines).toContain('Q_U1 CO BA 0 M_STD_npn');
  });

  test('OPAMP は、電源のピンで振り切れる標準のオペアンプ。型番を書けばそのモデル', () => {
    const nets = { 1: 'INP', 2: 'INN', 3: 'VP', 4: 'GND', 5: 'OUT' };
    const plain = one('Simulation_SPICE/OPAMP', nets);
    expect(plain.lines).toContain('X_U1 INP INN VP 0 OUT OPA_PLAIN');
    expect(plain.assumed).toContain('標準のオペアンプ');
    expect(one('Simulation_SPICE/OPAMP TL072', nets).lines).toContain('X_U1 INP INN VP 0 OUT OPA_TL072');
    expect(one('Simulation_SPICE/OPAMP XX99', nets).assumed).toContain('XX99');
    expect(one('Simulation_SPICE/OPAMP', { ...nets, 3: 'VP' }, 'gbw=10M').deck).toContain('OPA_PLAIN_10000000');
  });
});

describe('カードの無いオペアンプ・比較器・タイマー', () => {
  const POWER = { 4: 'GND', 8: 'VP' };
  test('ユニットに分かれたオペアンプは、ピンの名前で結ぶ', () => {
    const { lines, refused, assumed } = spiceOf([
      ['U1A', 'Amplifier_Operational/TL082', { 1: 'OA', 2: 'NA', 3: 'PA' }], ['U1B', 'Amplifier_Operational/TL082', { 7: 'OB', 6: 'NB', 5: 'PB' }], ['U1C', 'Amplifier_Operational/TL082', POWER],
    ]);
    expect(refused).toBe('');
    expect(lines).toEqual(expect.arrayContaining(['X_U1A PA NA VP 0 OA OPA_TL082', 'X_U1A_2 PB NB VP 0 OB OPA_TL082']));
    expect(assumed).toContain('TL082');
  });

  test('電源のユニットが無ければ、vp= と vn= で書ける', () => {
    const rows: readonly Row[] = [['U1A', 'Amplifier_Operational/TL082', { 1: 'OA', 2: 'NA', 3: 'GND' }]];
    expect(spiceOf(rows).refused).toContain('vp=5 vn=0');
    const { errors, lines } = spiceOf(rows, ['U1A: vp=15 vn=-15']);
    expect(errors).toBe('');
    expect(lines).toContain('X_U1A 0 NA supply1 supply2 OA OPA_TL082');
  });

  test('1 回路の物も回る。調整のピンに線があれば断る', () => {
    expect(one('Amplifier_Operational/TL081', { 6: 'O', 2: 'N', 3: 'GND', 7: 'VP', 4: 'VN' }).lines).toContain('X_U1 0 N VP VN O OPA_TL081');
    expect(one('Amplifier_Operational/TL081', { 1: 'ADJ', 6: 'O', 2: 'N', 3: 'GND', 7: 'VP', 4: 'VN' }).refused).toContain('NULL');
    expect(one('Amplifier_Operational/MCP6001U', { 4: 'O', 3: 'N', 1: 'P', 5: 'VP', 2: 'GND' }).lines).toContain('X_U1 P N VP 0 O OPA_MCP6001');
  });

  test('比較器は、引き上げの抵抗が要るモデルで回す', () => {
    const { lines, refused, assumed } = spiceOf([['U1B', 'Comparator/LM339', { 1: 'O', 6: 'N', 7: 'P' }], ['U1E', 'Comparator/LM339', { 3: 'VP', 12: 'GND' }]]);
    expect(refused).toBe('');
    expect(lines).toContain('X_U1B P N VP 0 O CMP_LM339');
    expect(assumed).toContain('オープンコレクタ');
  });

  test('記号と値の型番が違えば、値の型番のモデルで回し、そう言う', () => {
    const nets = { 1: 'O', 2: 'N', 3: 'GND' };
    const { lines, assumed } = spiceOf([['U1A', 'Amplifier_Operational/OPA2134 NE5532', nets], ['U1C', 'Amplifier_Operational/OPA2134 NE5532', POWER]]);
    expect(lines).toContain('X_U1A 0 N VP 0 O OPA_NE5532');
    expect(assumed).toContain('NE5532');
  });

  test('モデルの無い型番は、標準で代用せずに断る', () => {
    const { refused } = spiceOf([['U1A', 'Amplifier_Operational/OPA2134', { 1: 'O', 2: 'N', 3: 'GND' }], ['U1C', 'Amplifier_Operational/OPA2134', POWER]]);
    expect(refused).toContain('SPICE のモデルがありません');
  });

  test('古い名前の NE555 と、ほかの会社の 555 を、555 のモデルで回す', () => {
    const nets = { 1: 'GND', 2: 'TR', 3: 'O', 4: 'VP', 6: 'TR', 7: 'DI', 8: 'VP' };
    expect(one('Timer/NE555', nets).deck).toMatch(/X_U1 0 TR O VP open1 TR DI VP NE555/);
    expect(one('Timer/SA555D', nets).deck).toMatch(/X_U1 0 TR O VP open1 TR DI VP NE555/);
    // CMOS の別の品は、数が違うので当てない。
    expect(one('Timer/ICM7555xP', nets).refused).toContain('SPICE のモデルがありません');
  });
});

describe('切り替えスイッチと 3 端子のジャンパ', () => {
  const nets = { 1: 'ONE', 2: 'COM', 3: 'GND' };
  test('共通の端を、state= に書いたピンへつなぐ (名前か番号)', () => {
    expect(one('Switch/SW_SPDT', nets, 'state=A').lines).toContain('R_U1 COM ONE 0.01');
    expect(one('Switch/SW_SPDT', nets, 'state=3').lines).toContain('R_U1 COM 0 0.01');
    expect(one('Switch/SW_SPDT', nets, 'state=off').deck).not.toContain('R_U1');
    expect(one('Switch/SW_SPDT_XKB_DMx-xxxx-1', { 1: 'COM', 2: 'TWO', 3: 'GND' }, 'state=2').lines).toContain('R_U1 COM TWO 0.01');
  });

  test('書いていなければ、選べる名前を言って断る', () => {
    expect(one('Switch/SW_SPDT', nets).refused).toMatch(/state=A か state=C/);
    expect(one('Switch/SW_SPDT', nets, 'state=on').errors).toMatch(/A \/ C \/ off/);
    expect(one('Switch/SW_SPDT', nets, 'state=2').errors).toMatch(/A \/ C \/ off/);
  });

  test('つながない側は、線が無くてよい', () => {
    expect(one('Switch/SW_SPDT', { 1: 'ONE', 2: 'GND' }, 'state=A').refused).toBe('');
    expect(one('Switch/SW_SPDT', { 1: 'ONE', 2: 'GND' }, 'state=C').refused).toBe('');
  });

  test('元からつながった姿のジャンパは、書かなくてもその姿で回し、そう言う', () => {
    const bridged = one('Jumper/SolderJumper_3_Bridged12', nets);
    expect(bridged.lines).toContain('R_U1 COM ONE 0.01');
    expect(bridged.assumed).toContain('記号の姿');
    expect(one('Jumper/SolderJumper_3_Bridged123', nets).lines).toEqual(expect.arrayContaining(['R_U1 COM ONE 0.01', 'R_U1_2 COM 0 0.01']));
    expect(one('Jumper/SolderJumper_3_Bridged12', nets, 'state=3').lines).toContain('R_U1 COM 0 0.01');
    expect(one('Jumper/Jumper_3_Open', nets).refused).toContain('state=');
  });

  test('フェンスの spdt と slide-switch も同じに書ける', () => {
    const source = (state: string): string => ['parts:', '  V1: battery 1,3 1,5 5', '  S1: spdt 4,3', '  R1: resistor 8,2.5 8,5 1k', '  GND: ground 1,5', 'wires:', '  - 1,3 -- S1.com', '  - S1.1 -| 8,2.5', '  - 8,5 -- 1,5', 'spice:', '  analysis: op', `  S1: state=${state}`, ''].join('\n');
    const read = (state: string) => compileCircuit(source(state), { spice: true });
    expect(read('1').errors).toEqual([]);
    expect(read('1').spice?.deck).toMatch(/R_S1 \w+ \w+ 0\.01/);
    expect(read('out1').spice?.deck).toMatch(/R_S1/);
    expect(read('off').spice?.deck).not.toMatch(/R_S1/);
    expect(read('5').errors.map(({ message }) => message).join()).toMatch(/1 \/ 2 \/ off/);
  });
});

test('抵抗の値に u を書ける', () => {
  expect(one('Device/R', { 1: 'A', 2: 'GND' }, 'r=500u').lines).toContain('R_U1 A 0 0.0005');
});

describe('ユニットに分かれた IC の設定', () => {
  const NETS_A = { 1: 'OA', 2: 'NA', 3: 'PA' };
  const NETS_B = { 7: 'OB', 6: 'NB', 5: 'PB' };
  const dual = (a: string, b: string, ...settings: readonly string[]) =>
    spiceOf([['U1A', `Amplifier_Operational/TL082${a}`, NETS_A], ['U1B', `Amplifier_Operational/TL082${b}`, NETS_B], ['R8', 'Device/R 1k', { 1: 'OA', 2: 'GND' }]], settings);

  test('値の型番がユニットで食い違えば、選ばずに断る', () => {
    expect(dual(' NE5532', ' LM358', 'U1A: vp=5 vn=0').refused).toMatch(/U1A と U1B で値の型番が違います/);
    expect(dual(' NE5532', ' NE5532', 'U1A: vp=5 vn=0').deck).toContain('OPA_NE5532');
  });

  test('型番も電圧も、どのユニットに書いてもよい', () => {
    const { errors, refused, deck } = dual('', ' NE5532', 'U1A: vp=5 vn=0');
    expect(errors + refused).toBe('');
    expect(deck).toContain('OPA_NE5532');
    expect(dual('', '', 'U1A: vp=5 vn=0', 'U1B: vp=9 vn=0').refused).toMatch(/U1A と U1B で vp= が違います/);
  });

  test('型番の決まっていない OPAMP でも、gbw=0 は断る', () => {
    expect(one('Simulation_SPICE/OPAMP', { 1: 'INP', 2: 'INN', 3: 'VP', 4: 'GND', 5: 'OUT' }, 'gbw=0').refused).toContain('gbw は 0 より大きい値');
  });
});

describe('opamp の記号に書いた型番', () => {
  const symbolOf = (value: string, setting: string) => {
    const { errors, spice } = compileCircuit(`parts:\n  U1: opamp 3,3 ${value}\n  a: port 1,1\n  b: port 1,5\n  o: port 6,3\n  R1: resistor 6,3 6,5 1k\n  G1: ground 6,5\nwires:\n  - a -- U1.+\n  - b -- U1.-\n  - U1.out -- 6,3\nspice:\n  U1: ${setting}\n`
      .replace('a -- U1', '1,1 -- U1').replace('b -- U1', '1,5 -- U1'), { spice: true });
    const text = (list: readonly { readonly message: string }[] = []): string => list.map(({ message }) => message).join('\n');
    return { errors: text(errors), deck: spice?.deck ?? '', refused: text(spice?.refused), assumed: text(spice?.assumed) };
  };

  test.each([['TL081', 'OPA_TL081'], ['MCP6001', 'OPA_MCP6001'], ['TL074', 'OPA_TL074'], ['LM2904', 'OPA_LM358'], ['LM339', 'CMP_LM339'], ['LM393', 'CMP_LM393']])('部品カードの無い %s も、電源の電圧を書けばそのモデルになる', (value, name) => {
    expect(symbolOf(value, 'vp=5 vn=0').deck).toContain(` ${name}`);
  });

  test('比較器に gbw= は効かないと断り、電源が無ければ書き方を言う', () => {
    expect(symbolOf('LM393', 'vp=5 vn=0 gbw=3M').refused).toContain('gbw= は効きません');
    expect(symbolOf('LM393', 'gbw=1M').assumed).toContain('オープンコレクタ');
  });
});

describe('値の差し替え', () => {
  test('向きの語が参照と値の間にあっても替わり、向きは残る', () => {
    const { source, errors } = replaceValues('parts:\n  R1: kicad 5,3 Device/R r90 mirror 10k\n  R2: kicad 9,3 Device/R r90\n', { R1: '22k', R2: '1k' });
    expect(errors).toEqual([]);
    expect(source).toBe('parts:\n  R1: kicad 5,3 Device/R r90 mirror 22k\n  R2: kicad 9,3 Device/R 1k r90\n');
  });
});

test('開いたスイッチの先だけを見る場所にしたら、0 V を答えにせずに断る', () => {
  const source = (state: string): string => `parts:
  V1: sine 1,1 1,5 1
  G1: ground 1,5
  SW1: spdt 3,1
  R1: resistor 6,3 6,5 1k
  out: port 8,1
wires:
  - 1,1 -- SW1.com
  - SW1.out1 -- 8,1
  - SW1.out2 |- 6,3
  - 6,5 -- 1,5
spice:
  analysis: ac dec 10 1 1k
  SW1: state=${state}
`;
  const refusedOf = (state: string): string => compileCircuit(source(state), { spice: true }).spice?.refused.map(({ message }) => message).join() ?? '';
  expect(refusedOf('out2')).toContain('見る場所 out');
  expect(refusedOf('out1')).toBe('');
});
