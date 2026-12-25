import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { describe, expect, test } from 'vitest';
import { isBundledKicadRef } from 'kicad-symbols';
import { compileCircuit } from '../index.ts';
import { GENERIC_REFS } from './kicadDevice.ts';

/** KiCad の記号のまま SPICE に書き出す。記号は手で書いた物 (ピンの名前と説明だけが意味を持つ)。 */

type PinRow = readonly [number: string, name: string];
function symbol(pins: readonly PinRow[], words: Readonly<Record<string, string>> = {}): KicadSymbolText {
  const rows = pins.map(([number, name], index) => `(pin passive line (at ${index * 5.08} 0 0) (length 2.54) (name "${name}") (number "${number}"))`);
  const properties = Object.entries(words).map(([key, value]) => `(property "${key}" "${value}")`);
  return { text: `(kicad_symbol_lib (symbol "NAME" ${properties.join(' ')} (symbol "NAME_1_1" ${rows.join(' ')})))` };
}
const TWO: readonly PinRow[] = [['1', ''], ['2', '']];
const DIODE: readonly PinRow[] = [['1', 'K'], ['2', 'A']];
const DRAWN: Record<string, KicadSymbolText> = {
  'Device/R': symbol(TWO), 'Device/C_Polarized': symbol(TWO), 'Device/L': symbol(TWO), 'Device/Fuse': symbol(TWO),
  'Device/LED': symbol(DIODE), 'Device/D_Zener': symbol(DIODE), 'Device/D_TVS': symbol([['1', 'A1'], ['2', 'A2']]),
  'Device/Battery': symbol([['1', '+'], ['2', '-']]), 'Device/R_Potentiometer': symbol([['1', '1'], ['2', '2'], ['3', '3']]),
  'Switch/SW_Push': symbol([['1', '1'], ['2', '2']]),
  'Connector/TestPoint': symbol([['1', '1']]), 'Connector/Conn_01x01': symbol([['1', 'Pin_1']]),
  'Diode/1N4148W': symbol(DIODE, { Description: '75V 0.15A Fast Switching Diode, SOD-123' }),
  'Diode/1N5819': symbol(DIODE, { Description: '40V 1A Schottky Barrier Rectifier Diode' }),
  'Diode/BZX84C5V1': symbol(DIODE, { Description: '5.1V Zener diode' }),
  'Diode/SM6T12A': symbol(DIODE, { Description: '600W unidirectional Transil Transient Voltage Suppressor' }),
  'Diode/PESD5V0S1UL': symbol(DIODE, { Description: 'Unidirectional ESD protection diode, 5V, SOD-882' }),
  'Transistor_BJT/PN2222A': symbol([['1', 'E'], ['2', 'B'], ['3', 'C']], { Description: '1A Ic, 40V Vce, NPN Transistor', 'Sim.Device': 'NPN' }),
  'Transistor_BJT/BC857': symbol([['1', 'B'], ['2', 'E'], ['3', 'C']], { Description: '0.1A Ic, 45V Vce, PNP Transistor' }),
  'Transistor_BJT/TIP120': symbol([['1', 'B'], ['2', 'C'], ['3', 'E']], { Description: '5A Ic, 60V Vce, Silicon Darlington Power NPN Transistor' }),
  'Transistor_FET/AO3400A': symbol([['1', 'G'], ['2', 'S'], ['3', 'D']], { Description: '30V Vds, 5.7A Id, N-Channel MOSFET, SOT-23' }),
  'Transistor_FET/BSS84': symbol([['1', 'G'], ['2', 'S'], ['3', 'D']], { Description: '-0.13A Id, -50V Vds, P-Channel MOSFET, SOT-23' }),
  'Transistor_FET/SO8': symbol([['1', 'S'], ['2', 'S'], ['4', 'G'], ['5', 'D']], { Description: '10A Id, N-Channel MOSFET, SO-8' }),
  'Transistor_FET/BF545A': symbol([['1', 'S'], ['2', 'D'], ['3', 'G']], { Description: 'N-Channel JFET Transistor' }),
  'Regulator_Linear/LM7805_TO220': symbol([['1', 'VI'], ['2', 'GND'], ['3', 'VO']], { Description: 'Positive 1A 35V Linear Regulator, Fixed Output 5V' }),
};

const SYMBOLS = Object.fromEntries(Object.entries(DRAWN).map(([ref, { text }]) => [ref, { text: text.replaceAll('NAME', ref.split('/')[1] ?? '') }]));

/** U1 のピンを、番号ごとにネットへつなぐ。R9 は GND を含む回路にするための抵抗。 */
function spiceOf(ref: string, nets: Readonly<Record<string, string>>, setting = '', more: readonly string[] = []) {
  const ports = [...new Set(Object.values(nets))];
  const at = (net: string): string => `${ports.indexOf(net) + 1},9`;
  const source = [
    'parts:', `  U1: kicad 5,5 ${ref}`, ...ports.map((net) => (net === 'GND' ? `  GND: ground ${at(net)}` : `  ${net}: port ${at(net)}`)),
    `  R9: resistor ${at(ports[0] ?? '')} 9,9 1k`, ...(ports.includes('GND') ? [] : ['  GND: ground 9,9']), ...more,
    'wires:', ...Object.entries(nets).map(([number, net]) => `  - U1.${number} -- ${at(net)}`),
    ...(setting === '' ? [] : ['spice:', `  U1: ${setting}`]), '',
  ].join('\n');
  const { errors, spice } = compileCircuit(source, { spice: true, cards: { ...EMPTY_CARD_TABLE, kicad: SYMBOLS } });
  return {
    errors: errors.map(({ message }) => message),
    lines: (spice?.deck ?? '').split('\n'),
    refused: (spice?.refused ?? []).map(({ message }) => message).join('\n'),
    assumed: (spice?.assumed ?? []).map(({ message }) => message).join('\n'),
    elements: spice?.elements ?? [],
  };
}

test('計算できる汎用の記号は、どれも内蔵にある (写しを置けないホストでも計算できる)', () => {
  expect([...GENERIC_REFS, 'Simulation_SPICE/OPAMP', 'Switch/SW_SPDT'].filter((ref) => !isBundledKicadRef(ref))).toEqual([]);
});

describe('2 端子の KiCad の部品', () => {
  test('抵抗・容量・コイル・電池は、spice: に書いた値で回す', () => {
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }, 'r=1k').lines).toContain('R_U1 A 0 1000');
    expect(spiceOf('Device/C_Polarized', { 1: 'A', 2: 'GND' }, 'c=10u').lines.join('\n')).toMatch(/C_U1 A 0 0\.00001|C_U1 A 0 1e-5|C_U1 A 0 0\.0000/);
    expect(spiceOf('Device/L', { 1: 'A', 2: 'GND' }, 'l=1m').lines.join('\n')).toMatch(/L_U1 A 0 0\.001/);
    expect(spiceOf('Device/Battery', { 1: 'A', 2: 'GND' }, 'v=3').lines).toContain('V_U1 A 0 DC 3');
  });

  test('素子の種類は、読み替えた種類で返す', () => {
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }, 'r=1k').elements).toContainEqual({ part: 'U1', element: 'R_U1', type: 'resistor' });
  });

  test('値が無ければ、spice: の書き方を言う', () => {
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }).refused).toContain('U1: r=');
  });

  test('ヒューズなどは、抵抗として書いたときだけ回し、そう言う', () => {
    const { lines, assumed } = spiceOf('Device/Fuse', { 1: 'A', 2: 'GND' }, 'r=10');
    expect(lines).toContain('R_U1 A 0 10');
    expect(assumed).toContain('10 Ω の抵抗として回します');
    expect(spiceOf('Device/Fuse', { 1: 'A', 2: 'GND' }).refused).toContain('r=');
  });

  test('ダイオードは、番号の順ではなくアノードからカソードへ向ける', () => {
    expect(spiceOf('Diode/1N4148W', { 1: 'CATH', 2: 'ANOD' }).lines).toContain('D_U1 ANOD CATH M_1N4148W');
    expect(spiceOf('Diode/1N5819', { 1: 'CATH', 2: 'ANOD' }).lines).toContain('D_U1 ANOD CATH M_1N5819');
    expect(spiceOf('Diode/BZX84C5V1', { 1: 'CATH', 2: 'ANOD' }).lines.join('\n')).toMatch(/BV=5\.1/);
    expect(spiceOf('Device/D_Zener', { 1: 'CATH', 2: 'ANOD' }, 'model=5V1').lines.join('\n')).toMatch(/BV=5\.1/);
    expect(spiceOf('Device/LED', { 1: 'CATH', 2: 'ANOD' }, 'model=red').lines).toContain('D_U1 ANOD CATH M_LED_red');
  });

  test('スイッチは state= で開閉する。off は「外す」ではなく「開く」', () => {
    expect(spiceOf('Switch/SW_Push', { 1: 'A', 2: 'GND' }, 'state=on').lines).toContain('R_U1 A 0 0.01');
    const off = spiceOf('Switch/SW_Push', { 1: 'A', 2: 'GND' }, 'state=off');
    expect(off.refused).toBe('');
    expect(off.assumed).not.toContain('外して計算');
    expect(spiceOf('Switch/SW_Push', { 1: 'A', 2: 'GND' }).refused).toContain('state=on');
  });

  test('可変抵抗は、2 番がつまみ', () => {
    const { lines } = spiceOf('Device/R_Potentiometer', { 1: 'A', 2: 'WIPE', 3: 'GND' }, 'r=10k pos=25%');
    expect(lines).toContain('R_U1_a A WIPE 2500');
    expect(lines).toContain('R_U1_b WIPE 0 7500');
  });

  test('片方のピンがつながっていなければ、言う', () => {
    expect(spiceOf('Device/R', { 1: 'A' }, 'r=1k').refused).toMatch(/つながっていないピンがあります: 2/);
  });
});

describe('コネクタ', () => {
  test('1 ピンのテストポイントは、断らずに読み飛ばす', () => {
    const { refused, lines } = spiceOf('Connector/TestPoint', { 1: 'A' });
    expect(refused).toBe('');
    expect(lines.join('\n')).not.toContain('U1');
  });

  test('コネクタは、電源の口かもしれないので断り、外し方を言う', () => {
    expect(spiceOf('Connector/Conn_01x01', { 1: 'A' }).refused).toContain('state=off');
  });
});

describe('トランジスタとレギュレーター', () => {
  test('ピンの番号ではなく、名前で結ぶ', () => {
    expect(spiceOf('Transistor_BJT/PN2222A', { 1: 'EM', 2: 'BA', 3: 'CO' }).lines).toContain('Q_U1 CO BA EM M_PN2222');
    expect(spiceOf('Transistor_FET/BSS84', { 1: 'GA', 2: 'SO', 3: 'DR' }).lines).toContain('M_U1 DR GA SO SO M_STD_pmos');
  });

  test('モデルの無い型番は、標準のモデルで代用したと言う', () => {
    const { lines, assumed } = spiceOf('Transistor_FET/AO3400A', { 1: 'GA', 2: 'SO', 3: 'DR' });
    expect(lines).toContain('M_U1 DR GA SO SO M_STD_nmos');
    expect(assumed).toContain('U1 (AO3400A) は標準の nmos のモデルで代用します');
    expect(spiceOf('Transistor_BJT/BC857', { 1: 'BA', 2: 'EM', 3: 'CO' }).assumed).toContain('標準の pnp');
  });

  test('同じ名前のピンが何本もあれば、つながっている 1 本を使い、別々のネットなら断る', () => {
    expect(spiceOf('Transistor_FET/SO8', { 1: 'SO', 4: 'GA', 5: 'DR' }).lines).toContain('M_U1 DR GA SO SO M_STD_nmos');
    expect(spiceOf('Transistor_FET/SO8', { 1: 'SO', 2: 'OTHER', 4: 'GA', 5: 'DR' }).refused).toContain('S');
  });

  test('ピンがつながっていなければ、KiCad の名前で言う', () => {
    expect(spiceOf('Transistor_FET/AO3400A', { 1: 'GA', 2: 'SO' }).refused).toMatch(/つながっていないピンがあります: D/);
  });

  test('カードの無い 78xx も、型番とピンの名前から引く', () => {
    expect(spiceOf('Regulator_Linear/LM7805_TO220', { 1: 'IN', 2: 'GND', 3: 'OUT' }).lines).toContain('X_U1 IN 0 OUT REG_7805');
  });
});

describe('決められない部品は、黙って推測しない', () => {
  test.each([
    ['Device/D_TVS', { 1: 'A', 2: 'GND' }], ['Diode/SM6T12A', { 1: 'A', 2: 'GND' }], ['Diode/PESD5V0S1UL', { 1: 'A', 2: 'GND' }],
    ['Transistor_BJT/TIP120', { 1: 'A', 2: 'B', 3: 'GND' }], ['Transistor_FET/BF545A', { 1: 'A', 2: 'B', 3: 'GND' }],
  ])('%s はモデルが無いと断る', (ref, nets) => {
    expect(spiceOf(ref, nets as unknown as Record<string, string>).refused).toContain('SPICE のモデルがありません');
  });

  test('state=off と書けば、今までどおり外して計算する', () => {
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }, 'state=off').assumed).toContain('外して計算しました');
    expect(spiceOf('Transistor_FET/AO3400A', { 1: 'A', 2: 'GND' }, 'state=off').assumed).toContain('外して計算しました');
  });

  test('効かない鍵は、読み替えた種類の鍵を添えて断る', () => {
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }, 'c=1u').errors.join()).toMatch(/c= は効きません \(書けるのは r= \/ state=\)/);
    expect(spiceOf('Device/R', { 1: 'A', 2: 'GND' }, 'r=1k state=on').errors.join()).toContain('state=off');
  });
});
