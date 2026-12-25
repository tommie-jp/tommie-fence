import { describe, expect, test } from 'vitest';
import { compareNetlists, comparisonLines } from './compare.ts';
import type { ComparedNet, ComparedPart, Comparison } from './compare.ts';

/** 部品の種類と値も渡す突き合わせ。見逃しと言い過ぎのベンチマーク (`npm run bench -- tools --only=compare`) で見つけた形。 */
const net = (name: string, ...refs: string[]): ComparedNet => ({ name, refs });
const part = (id: string, type: string, value?: string): ComparedPart => ({ id, type, ...(value === undefined ? {} : { value }) });

type Figure = { readonly nets: readonly ComparedNet[]; readonly parts: readonly ComparedPart[] };
const compared = (base: Figure, here: Figure, same: readonly string[] = []): Comparison =>
  compareNetlists(base.nets, here.nets, { parts: { base: base.parts, here: here.parts }, same });

const LED: Figure = {
  nets: [net('VCC', 'VCC', 'R1.1'), net('N1', 'R1.2', 'D1.1'), net('GND', 'D1.2', 'G1')],
  parts: [part('VCC', 'vcc', '+5V'), part('R1', 'resistor', '330'), part('D1', 'led', 'red'), part('G1', 'ground')],
};
const BOARD: Figure = {
  nets: [net('+t', 'PS.+', 'R1.1'), net('N1', 'R1.2', 'D1.A'), net('-t', 'D1.K', 'PS.-')],
  parts: [part('PS', 'device'), part('R1', 'resistor', '330'), part('D1', 'led', 'red')],
};
const withNets = (figure: Figure, ...nets: ComparedNet[]): Figure => ({ ...figure, nets });

describe('電源', () => {
  test('回路図の電源と GND の記号を、基板の外の電源の + と - と同じ物として比べる', () => {
    const result = compared(LED, BOARD);
    expect(result).toMatchObject({ ok: true, complete: true, matched: 3, onlyBase: [], onlyHere: [] });
  });

  test('電源の線を抜いた基板に、合わない所を言う', () => {
    const result = compared(LED, withNets(BOARD, net('N9', 'PS.+'), net('+t', 'R1.1'), net('N1', 'R1.2', 'D1.A'), net('-t', 'D1.K', 'PS.-')));
    expect(result.ok).toBe(false);
    expect(result.mismatches).toEqual([{ base: [['R1.1', 'VCC']], here: [['PS.+'], ['R1.1']] }]);
  });

  test('電圧の違う電源が 2 つある図では、どれがどれかを当て推量しない', () => {
    const two: Figure = { nets: [...LED.nets, net('V3', 'V3')], parts: [...LED.parts, part('V3', 'vcc', '+3.3V')] };
    expect(compared(two, BOARD).onlyHere).toEqual([{ part: 'PS', pins: ['+'] }]);
  });

  test('計器の V+ ではなく、電源だけの機器を電源と見る', () => {
    const here: Figure = {
      nets: [net('+t', 'PS.+', 'R1.1'), net('N1', 'R1.2', 'D1.A', 'AD.1+'), net('-t', 'D1.K', 'PS.-', 'AD.GND'), net('N7', 'AD.V+')],
      parts: [...BOARD.parts, part('AD', 'device')],
    };
    expect(compared(LED, here)).toMatchObject({ ok: true, onlyHere: [{ part: 'AD', pins: ['1+', 'V+'] }] });
  });
});

describe('向き', () => {
  test('抵抗が逆でも同じ回路。LED が逆なら違う回路', () => {
    const turned = withNets(BOARD, net('+t', 'PS.+', 'R1.2'), net('N1', 'R1.1', 'D1.A'), net('-t', 'D1.K', 'PS.-'));
    expect(compared(LED, turned)).toMatchObject({ ok: true, complete: true, flipped: [] });
    const led = withNets(BOARD, net('+t', 'PS.+', 'R1.1'), net('N1', 'R1.2', 'D1.K'), net('-t', 'D1.A', 'PS.-'));
    expect(compared(LED, led).ok).toBe(false);
  });

  test('コンデンサーは、片方の図でも電解なら向きを見る', () => {
    const base: Figure = { nets: [net('N1', 'C1.1', 'R1.1'), net('N2', 'C1.2', 'R1.2', 'R2.1')], parts: [part('C1', 'capacitor'), part('R1', 'resistor'), part('R2', 'resistor')] };
    const here = (type: string): Figure => ({ nets: [net('N1', 'C1.2', 'R1.1'), net('N2', 'C1.1', 'R1.2', 'R2.1')], parts: [part('C1', type), part('R1', 'resistor'), part('R2', 'resistor')] });
    expect(compared(base, here('capacitor/ceramic')).ok).toBe(true);
    expect(compared(base, here('capacitor/electrolytic'))).toMatchObject({ ok: false, flipped: ['C1'] });
  });

  test('DIP スイッチは、連ごとに左右が逆でも同じ回路', () => {
    const base: Figure = { nets: [net('N1', 'U1.GP1', 'SW1.A1'), net('N2', 'U1.GP2', 'SW1.A2'), net('GND', 'U1.GND3', 'SW1.B1', 'SW1.B2')], parts: [part('U1', 'pico2'), part('SW1', 'dip-switch4')] };
    const here: Figure = { ...base, nets: [net('N1', 'U1.GP1', 'SW1.B1'), net('N2', 'U1.GP2', 'SW1.B2'), net('-t', 'U1.GND3', 'SW1.A1', 'SW1.A2')] };
    expect(compared(base, here)).toMatchObject({ ok: true, complete: true });
    const crossed: Figure = { ...base, nets: [net('N1', 'U1.GP1', 'SW1.B2'), net('N2', 'U1.GP2', 'SW1.B1'), net('-t', 'U1.GND3', 'SW1.A1', 'SW1.A2')] };
    expect(compared(base, crossed).ok).toBe(false);
  });
});

describe('ピンの呼び名', () => {
  test('可変抵抗は、基板の 2 番 (真ん中) を、回路図のつまみのピンと読む', () => {
    const base: Figure = { nets: [net('N1', 'VR1.1', 'R1.1'), net('N2', 'VR1.wiper', 'Q1.base'), net('GND', 'VR1.2', 'R2.1')], parts: [part('VR1', 'potentiometer', '10k'), part('R1', 'resistor'), part('R2', 'resistor'), part('Q1', 'npn')] };
    const board = (...pins: readonly [string, string, string]): Figure => ({
      nets: [net('N1', `VR1.${pins[0]}`, 'R1.1'), net('N2', `VR1.${pins[1]}`, 'Q1.B'), net('-t', `VR1.${pins[2]}`, 'R2.1')],
      parts: [part('VR1', 'potentiometer/trimmer', '10k'), part('R1', 'resistor'), part('R2', 'resistor'), part('Q1', 'transistor', '2SC1815')],
    });
    expect(compared(base, board('1', '2', '3'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, board('A', 'W', 'B'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, board('1', '3', '2')).ok).toBe(false);
  });

  test('タクトスイッチの 4 ピンを、回路図の 2 ピンのスイッチと読む。トランスの同じ呼び名は読まない', () => {
    const base = (type: string): Figure => ({ nets: [net('N1', 'X1.1', 'R1.1'), net('N2', 'X1.2', 'R2.1')], parts: [part('X1', type), part('R1', 'resistor'), part('R2', 'resistor')] });
    const here = (type: string): Figure => ({ nets: [net('N1', 'X1.1a', 'R1.1'), net('N2', 'X1.2a', 'R2.1'), net('N3', 'X1.1b'), net('N4', 'X1.2b')], parts: [part('X1', type), part('R1', 'resistor'), part('R2', 'resistor')] });
    expect(compared(base('button'), here('button'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base('inductor'), here('device')).unnamed).toHaveLength(1);
  });

  test('マイコンボードの GND は、どのピンを使っても同じ。IC の GND1 と GND2 は別のまま', () => {
    const figure = (type: string, pin: string): Figure => ({ nets: [net('N1', 'U1.GP1', 'R1.1'), net('GND', `U1.${pin}`, 'R1.2')], parts: [part('U1', type), part('R1', 'resistor')] });
    expect(compared(figure('pico2', 'GND3'), figure('pico2', 'GND38'))).toMatchObject({ ok: true, complete: true });
    expect(compared(figure('dip8', 'GND1'), figure('dip8', 'GND2')).complete).toBe(false);
  });

  test('ピンの名前は、大文字と小文字の違いだけなら同じ', () => {
    const figure = (pin: (name: string) => string): Figure => ({ nets: [net('N1', `U1.${pin('IN')}`, 'C1.1'), net('N2', `U1.${pin('OUT')}`, 'C2.1')], parts: [part('U1', 'regulator'), part('C1', 'capacitor'), part('C2', 'capacitor')] });
    expect(compared(figure((name) => name), figure((name) => name.toLowerCase()))).toMatchObject({ ok: true, complete: true });
  });

  test('片方の図にしか出てこない、つないでいないピンは、比べ残しに数えない', () => {
    const base: Figure = { nets: [net('N1', 'U1.GP1', 'R1.1')], parts: [part('U1', 'pico2'), part('R1', 'resistor')] };
    const here: Figure = { ...base, nets: [net('N1', 'U1.GP1', 'R1.1'), net('N2', 'U1.GP2'), net('N3', 'U1.RUN')] };
    expect(compared(base, here)).toMatchObject({ ok: true, complete: true, loose: { base: [], here: [] } });
  });
});

describe('値', () => {
  const valued = (figure: Figure, value: string): Figure => ({ ...figure, parts: figure.parts.map((one) => (one.id === 'R1' ? { ...one, value } : one)) });

  test('抵抗の値が違えば、合ったと言わずに、部品と両方の値を返す', () => {
    const result = compared(LED, valued(BOARD, '3.3k'));
    expect(result).toMatchObject({ ok: false, mismatches: [], values: [{ part: 'R1', base: '330', here: '3.3k' }] });
    expect(comparisonLines('基準', 'この図', result).join('\n')).toContain('値が違う部品: R1 (基準 330 / この図 3.3k)');
  });

  test('書き方が違うだけの同じ値は、違いに数えない', () => {
    for (const [one, other] of [['4.7k', '4k7'], ['4700', '4.7kΩ'], ['0.01u', '10n'], ['0.1uF', '100n'], ['0.1 uF 50V', '100n'], ['100k 1%', '100k'], ['1M', '1000k'], ['330', '330Ω']] as const) {
      expect(compared(valued(LED, one), valued(BOARD, other)).values, `${one} と ${other}`).toEqual([]);
    }
  });

  test('片方に値が無いか、数でなければ、何も言わない', () => {
    expect(compared(LED, valued(BOARD, '金属皮膜')).values).toEqual([]);
    expect(compared(LED, { ...BOARD, parts: BOARD.parts.map(({ id, type }) => ({ id, type })) }).values).toEqual([]);
  });
});

describe('部品の抜けと、名前の違い', () => {
  test('回路図の部品が基板に無ければ、合ったと言わない', () => {
    const base: Figure = { nets: [...LED.nets.slice(0, 2), net('GND', 'D1.2', 'G1', 'C1.2'), net('N5', 'C1.1')], parts: [...LED.parts, part('C1', 'capacitor', '100n')] };
    const result = compared(base, BOARD);
    expect(result).toMatchObject({ ok: false, missing: ['C1'] });
    expect(comparisonLines('基準', 'この図', result).join('\n')).toContain('この図に無い部品: C1');
  });

  test('計器・名札・ゲート 1 個ずつの記号は、抜けに数えない', () => {
    const base: Figure = { nets: [...LED.nets, net('N5', 'M1.1', 'U1A.out'), net('N6', 'OUT')], parts: [...LED.parts, part('M1', 'voltmeter'), part('U1A', 'opamp'), part('OUT', 'port')] };
    const here: Figure = { nets: [...BOARD.nets, net('N8', 'U1.1')], parts: [...BOARD.parts, part('U1', 'dip8', 'NJM4580')] };
    expect(compared(base, here).missing).toEqual([]);
  });

  test('同じ種類の部品が名前だけ違って余っていれば、抜けではなく名前の違いと見る', () => {
    const here: Figure = { nets: [net('+t', 'PS.+', 'Ra.1'), net('N1', 'Ra.2', 'D1.A'), net('-t', 'D1.K', 'PS.-')], parts: [part('PS', 'device'), part('Ra', 'resistor', '330'), part('D1', 'led', 'red')] };
    expect(compared(LED, here).missing).toEqual([]);
  });

  test('同じ型番の IC やボードが 1 個ずつなら、名前が違っても同じ部品として比べ、そう言う', () => {
    const figure = (id: string, type: string): Figure => ({ nets: [net('N1', `${id}.GP1`, 'R1.1'), net('GND', `${id}.GND3`, 'R1.2')], parts: [part(id, type), part('R1', 'resistor')] });
    const result = compared(figure('U1', 'pico2'), figure('MCU', 'pico2'));
    expect(result).toMatchObject({ ok: true, complete: true, renamed: [{ base: 'U1', here: 'MCU' }] });
    expect(comparisonLines('基準', 'この図', result).join('\n')).toContain('名前が違う同じ部品として比べた物: U1 と MCU');
    const chip = (id: string, type: string): Figure => ({ nets: [net('N1', `${id}.OUT`, 'R1.1'), net('GND', `${id}.GND`, 'R1.2')], parts: [part(id, type, 'NE555'), part('R1', 'resistor')] });
    expect(compared(chip('U1', 'ic'), chip('IC1', 'dip8')).renamed).toEqual([{ base: 'U1', here: 'IC1' }]);
    expect(compared(figure('U1', 'pico2'), figure('MCU', 'arduino-nano')).renamed).toEqual([]);
  });
});

describe('計器', () => {
  const base: Figure = {
    nets: [net('N1', 'W1.1', 'R1.1'), net('N2', 'R1.2', 'C1.1', 'M1.1'), net('GND', 'W1.2', 'C1.2', 'M1.2', 'G1')],
    parts: [part('W1', 'sine'), part('R1', 'resistor'), part('C1', 'capacitor'), part('G1', 'ground'), { id: 'M1', type: 'voltmeter', label: '$\\mathrm{CH1}$' }],
  };
  const board = (probe: string, ...rest: readonly string[]): Figure => ({
    nets: [net('N1', 'AD.W1', 'R1.1', ...rest), net('N2', 'R1.2', 'C1.1', probe), net('-t', 'C1.2', 'AD.1-', 'AD.GND')],
    parts: [part('AD', 'device', 'Analog Discovery 3'), part('R1', 'resistor'), part('C1', 'capacitor')],
  });

  test('CH1 の電圧計と W1 の信号源を、計器の 1+ 1- W1 と同じ物として比べる', () => {
    expect(compared(base, board('AD.1+'))).toMatchObject({ ok: true, complete: true, matched: 3 });
  });

  test('プローブを違う所に当てた図には、違うと言う', () => {
    const wrong: Figure = { ...board('AD.1+'), nets: [net('N1', 'AD.W1', 'R1.1', 'AD.1+'), net('N2', 'R1.2', 'C1.1'), net('-t', 'C1.2', 'AD.1-', 'AD.GND')] };
    expect(compared(base, wrong).ok).toBe(false);
  });

  test('回路図に描いていないプローブは、見るだけなので「同じ回路」を妨げない。名前は残す', () => {
    const { onlyHere, complete } = compared(base, board('AD.1+', 'AD.2+'));
    expect({ onlyHere, complete }).toEqual({ onlyHere: [{ part: 'AD', pins: ['2+'] }], complete: true });
  });

  test('回路図の電流計は、基板図に無ければ直結と見る', () => {
    const withMeter: Figure = { nets: [net('VCC', 'VCC', 'A1.1'), net('N0', 'A1.2', 'R1.1'), ...LED.nets.slice(1)], parts: [...LED.parts, part('A1', 'ammeter')] };
    expect(compared(withMeter, BOARD)).toMatchObject({ ok: true, complete: true });
  });
});

describe('オペアンプ', () => {
  const base: Figure = {
    nets: [net('IN', 'R1.1'), net('N1', 'R1.2', 'U1.-', 'R2.1'), net('N2', 'U1.out', 'R2.2'), net('VCC', 'VCC', 'R3.1'), net('N3', 'R3.2', 'U1.+', 'C1.1'), net('GND', 'G1', 'C1.2')],
    parts: [part('U1', 'opamp', 'LM358'), part('R1', 'resistor'), part('R2', 'resistor'), part('R3', 'resistor'), part('C1', 'capacitor'), part('VCC', 'vcc', '5V'), part('G1', 'ground')],
  };
  const board = (plus: string, minus: string, out: string, supply = 'U1.V+'): Figure => ({
    nets: [
      net('N0', 'R1.1'), net('N1', 'R1.2', minus, 'R2.1'), net('N2', out, 'R2.2'), net('+t', 'PS.+', 'R3.1', ...(supply === '' ? [] : [supply])),
      net('N3', 'R3.2', plus, 'C1.1'), net('-t', 'PS.-', 'U1.V-', 'C1.2'), ...(supply === '' ? [net('N9', 'U1.V+')] : []),
      ...['IN1+', 'IN1-', 'OUT1', 'IN2+', 'IN2-', 'OUT2'].map((pin) => `U1.${pin}`).filter((ref) => ![plus, minus, out].includes(ref)).map((ref) => net(ref, ref)),
    ],
    parts: [part('PS', 'device'), part('U1', 'dip8', 'LM358'), ...base.parts.filter(({ type }) => ['resistor', 'capacitor'].includes(type))],
  });

  test('回路図の三角の記号を、IC のどちらの回路に使っていても同じ回路と読む', () => {
    for (const unit of [1, 2]) {
      expect(compared(base, board(`U1.IN${unit}+`, `U1.IN${unit}-`, `U1.OUT${unit}`)), `${unit} 番`).toMatchObject({ ok: true, complete: true });
    }
  });

  test('+ と - の取り違え・別の回路の出力との取り違え・IC の電源の抜けには、違うと言う', () => {
    expect(compared(base, board('U1.IN1-', 'U1.IN1+', 'U1.OUT1')).ok).toBe(false);
    expect(compared(base, board('U1.IN1+', 'U1.IN1-', 'U1.OUT2')).ok).toBe(false);
    expect(compared(base, board('U1.IN1+', 'U1.IN1-', 'U1.OUT1', '')).ok).toBe(false);
  });
});

describe('描き方が違う同じ物', () => {
  test('並列にして作った値は、合わせた値で比べる', () => {
    const base: Figure = { nets: [net('N1', 'C1.1', 'R1.1'), net('N2', 'C1.2', 'R1.2')], parts: [part('C1', 'capacitor', '20n'), part('R1', 'resistor', '50')] };
    const here = (value: string): Figure => ({
      nets: [net('N1', 'C1.1', 'C1b.1', 'R1.1', 'R1b.1'), net('N2', 'C1.2', 'C1b.2', 'R1.2', 'R1b.2')],
      parts: [part('C1', 'capacitor', '10n'), part('C1b', 'capacitor', value), part('R1', 'resistor', '100'), part('R1b', 'resistor', '100')],
    });
    expect(compared(base, here('10n')).values).toEqual([]);
    expect(compared(base, here('1n')).values).toEqual([{ part: 'C1', base: '20n', here: '10n' }]);
  });

  test('2 端子で使った可変抵抗は、つまみと使わない端をつないでも、端を開けても同じ', () => {
    const base: Figure = { nets: [net('N1', 'VR1.1', 'R1.1'), net('N2', 'VR1.2', 'R2.1')], parts: [part('VR1', 'potentiometer'), part('R1', 'resistor'), part('R2', 'resistor')] };
    const here = (...nets: ComparedNet[]): Figure => ({ ...base, nets });
    expect(compared(base, here(net('N1', 'VR1.1', 'R1.1'), net('N2', 'VR1.2', 'R2.1'), net('N3', 'VR1.3')))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, here(net('N1', 'VR1.1', 'R1.1'), net('N2', 'VR1.2', 'VR1.3', 'R2.1')))).toMatchObject({ ok: true, complete: true });
  });
});

describe('見落としと言い過ぎの直し', () => {
  const RC: Figure = { nets: [net('N1', 'C1.1', 'R1.1'), net('N2', 'C1.2', 'R1.2')], parts: [part('C1', 'capacitor', '100n'), part('R1', 'resistor', '1k')] };

  test('値の同じ部品に、並列の部品を足しただけなら、値が違うとは言わない', () => {
    const here: Figure = { nets: [net('N1', 'C1.1', 'C2.1', 'R1.1'), net('N2', 'C1.2', 'C2.2', 'R1.2')], parts: [...RC.parts, part('C2', 'capacitor', '10u')] };
    expect(compared(RC, here)).toMatchObject({ ok: true, complete: false, values: [], onlyHere: [{ part: 'C2', pins: ['1', '2'] }] });
  });

  test('抵抗の小文字の m は、ミリかメガか決まらないので比べない。M はメガと読む', () => {
    const valued = (value: string): Figure => ({ ...RC, parts: [RC.parts[0]!, part('R1', 'resistor', value)] });
    expect(compared(valued('0.1'), valued('100m')).values).toEqual([]);
    expect(compared(valued('1M'), valued('1m')).values).toEqual([]);
    expect(compared(valued('1M'), valued('2M')).values).toHaveLength(1);
    expect(compared(valued('1meg'), valued('1M')).values).toEqual([]);
  });

  test('トライアックは、ゲートの側の端 (回路図の 2) が T1。逆に挿した図には違うと言う', () => {
    const base: Figure = { nets: [net('N1', 'T1.1', 'RL.1'), net('N2', 'T1.gate', 'RG.1'), net('GND', 'T1.2', 'RK.1')], parts: [part('T1', 'triac'), ...['RL', 'RG', 'RK'].map((id) => part(id, 'resistor'))] };
    const here = (top: string, bottom: string, gate = 'G'): Figure => ({ ...base, nets: [net('N1', `T1.${top}`, 'RL.1'), net('N2', `T1.${gate}`, 'RG.1'), net('-t', `T1.${bottom}`, 'RK.1')] });
    expect(compared(base, here('T2', 'T1'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, here('MT2', 'MT1'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, here('T1', 'T2')).ok).toBe(false);
  });

  test('論理ゲートの記号を、オペアンプの回路として数えない', () => {
    const base: Figure = {
      nets: [net('N1', 'U1.+', 'R1.1'), net('N2', 'U1.-', 'U1.out', 'U2A.in 1'), net('N3', 'U2A.out', 'R2.1')],
      parts: [part('U1', 'opamp', 'MCP6001'), part('U2A', 'nand'), part('R1', 'resistor'), part('R2', 'resistor')],
    };
    const here: Figure = {
      nets: [net('N1', 'U1.IN+', 'R1.1'), net('N2', 'U1.IN-', 'U1.OUT', 'U2.1'), net('N3', 'U2.3', 'R2.1')],
      parts: [part('U1', 'dip8', 'MCP6001'), part('U2', 'dip14', '74HC00'), part('R1', 'resistor'), part('R2', 'resistor')],
    };
    expect(compared(base, here)).toMatchObject({ ok: true, mismatches: [], matched: 2 });
  });

  test('オペアンプが 8 個あっても、IC の中のどの回路に当てたかを探し当てる', () => {
    const stages = [['U1', 'A', 4], ['U1', 'B', 3], ['U1', 'C', 2], ['U1', 'D', 1], ['U2', 'A', 2], ['U2', 'B', 1], ['U2', 'C', 4], ['U2', 'D', 3]] as const;
    const figure = (pin: (at: number, role: '+' | '-' | 'out') => string): readonly ComparedNet[] => stages.flatMap((_, at) => [
      net(`in${at}`, `R${at}.2`, pin(at, '+')), net(`fb${at}`, pin(at, 'out'), pin(at, '-'), ...(at + 1 < stages.length ? [`R${at + 1}.1`] : [])),
    ]);
    const resistors = stages.map((_, at) => part(`R${at}`, 'resistor'));
    const base: Figure = { nets: figure((at, role) => `${stages[at]![0]}${stages[at]![1]}.${role}`), parts: [...stages.map(([chip, unit]) => part(`${chip}${unit}`, 'opamp')), ...resistors] };
    const here: Figure = {
      nets: figure((at, role) => `${stages[at]![0]}.${role === 'out' ? 'OUT' : 'IN'}${stages[at]![2]}${role === 'out' ? '' : role}`),
      parts: [part('U1', 'dip14', 'LM324'), part('U2', 'dip14', 'LM324'), ...resistors],
    };
    expect(compared(base, here)).toMatchObject({ ok: true, complete: true, mismatches: [] });
  });

  test('別々の名前で描いたオペアンプ 2 個を、2 回路入りの IC 1 個に載せた基板とも比べる', () => {
    const base: Figure = {
      nets: [net('N1', 'U1.+', 'R1.1'), net('N2', 'U1.-', 'U1.out', 'R2.1'), net('N3', 'U2.+', 'R2.2'), net('N4', 'U2.-', 'U2.out', 'R3.1')],
      parts: [part('U1', 'opamp'), part('U2', 'opamp'), ...['R1', 'R2', 'R3'].map((id) => part(id, 'resistor'))],
    };
    const here = (one: number, two: number): Figure => ({
      nets: [net('N1', `U1.IN${one}+`, 'R1.1'), net('N2', `U1.IN${one}-`, `U1.OUT${one}`, 'R2.1'), net('N3', `U1.IN${two}+`, 'R2.2'), net('N4', `U1.IN${two}-`, `U1.OUT${two}`, 'R3.1')],
      parts: [part('U1', 'dip8', 'LM358'), ...['R1', 'R2', 'R3'].map((id) => part(id, 'resistor'))],
    });
    expect(compared(base, here(1, 2))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, here(2, 1))).toMatchObject({ ok: true, complete: true });
  });

  test('並びの多すぎる図では、割り当てを当て推量せず、比べ残しに出す', () => {
    const letters = [...'ABCDEFGHIJKL'];
    const resistors = letters.flatMap((letter) => [part(`R1${letter}x`, 'resistor'), part(`R2${letter}x`, 'resistor')]);
    const nets = (pin: (letter: string, role: '+' | '-' | 'out') => string): readonly ComparedNet[] =>
      letters.flatMap((letter) => [net(`a${letter}`, `R1${letter}x.1`, pin(letter, '+')), net(`b${letter}`, `R2${letter}x.1`, pin(letter, '-'), pin(letter, 'out'))]);
    const base: Figure = { nets: nets((letter, role) => `U1${letter}.${role}`), parts: [...letters.map((letter) => part(`U1${letter}`, 'opamp')), ...resistors] };
    const here: Figure = {
      nets: nets((letter, role) => `X${(letters.indexOf(letter) + 5) % 3}.${role === 'out' ? 'OUT' : 'IN'}${Math.floor(((letters.indexOf(letter) + 5) % 12) / 3) + 1}${role === 'out' ? '' : role}`),
      parts: [part('X0', 'dip14'), part('X1', 'dip14'), part('X2', 'dip14'), ...resistors],
    };
    expect(compared(base, here)).toMatchObject({ mismatches: [], complete: false });
  });

  test('基板図を基準にしても、回路図のゲート 1 個ずつの記号と IC を同じ物と見る', () => {
    const schematic: Figure = { nets: [net('N1', 'U1A.+', 'R1.1'), net('N2', 'U1A.-', 'U1A.out', 'R2.1')], parts: [part('U1A', 'opamp', 'LM358'), part('R1', 'resistor'), part('R2', 'resistor')] };
    const board: Figure = { nets: [net('N1', 'U1.IN1+', 'R1.1'), net('N2', 'U1.IN1-', 'U1.OUT1', 'R2.1')], parts: [part('U1', 'dip8', 'LM358'), part('R1', 'resistor'), part('R2', 'resistor')] };
    expect(compared(board, schematic)).toMatchObject({ ok: true, missing: [], matched: 2 });
  });

  describe('電源の電圧', () => {
    const supply = (figure: Figure, id: string, value: string): Figure => ({ ...figure, parts: figure.parts.map((one) => (one.id === id ? { ...one, value } : one)) });
    test('基板の外の電源に書いた電圧が回路図と違えば、値の違いとして言う', () => {
      expect(compared(LED, supply(BOARD, 'PS', '電源 12V'))).toMatchObject({ ok: false, mismatches: [], values: [{ part: 'PS', base: '+5V', here: '電源 12V' }] });
    });
    test.each(['5V', 'DC 5 V 1A', '5.0V', '電源', '0-12V 可変', '3.3V / 5V'])('「%s」なら、違うとは言わない', (label) => {
      expect(compared(LED, supply(BOARD, 'PS', label))).toMatchObject({ ok: true, values: [] });
    });
    test('電池どうしの電圧の違いも言う', () => {
      const cell = (volts: string): Figure => ({ nets: [net('+', 'V1.1', 'R1.1'), net('-', 'V1.2', 'R1.2')], parts: [part('V1', 'battery', volts), part('R1', 'resistor')] });
      expect(compared(cell('9V'), cell('3V'))).toMatchObject({ ok: false, values: [{ part: 'V1', base: '9V', here: '3V' }] });
      expect(compared(cell('9'), cell('9V'))).toMatchObject({ ok: true, values: [] });
    });
  });

  test('信号源の戻りが GND でない回路図では、戻りを黙って捨てずに、比べ残しに出す', () => {
    const base: Figure = { nets: [net('N1', 'W1.1', 'R1.1'), net('N2', 'W1.2', 'R1.2', 'C1.1'), net('GND', 'C1.2', 'G1')], parts: [part('W1', 'sine'), part('R1', 'resistor'), part('C1', 'capacitor'), part('G1', 'ground')] };
    const here: Figure = { nets: [net('N1', 'AD.W1', 'R1.1'), net('N2', 'R1.2', 'C1.1'), net('-t', 'C1.2', 'AD.GND')], parts: [part('AD', 'device'), part('R1', 'resistor'), part('C1', 'capacitor')] };
    expect(compared(base, here)).toMatchObject({ complete: false, loose: { base: ['W1.2'] } });
  });

  test('GND の記号の無い回路図では、信号源の戻りを計器の GND と比べる', () => {
    const base: Figure = { nets: [net('N1', 'W1.1', 'R1.1'), net('N2', 'R1.2', 'C1.1'), net('N3', 'W1.2', 'C1.2')], parts: [part('W1', 'sine'), part('R1', 'resistor'), part('C1', 'capacitor')] };
    const here = (ground: string): Figure => ({ nets: [net('N1', 'AD.W1', 'R1.1'), net('N2', 'R1.2', 'C1.1', ...(ground === 'N2' ? ['AD.GND'] : [])), net('N3', 'C1.2', ...(ground === 'N3' ? ['AD.GND'] : []))], parts: [part('AD', 'device'), part('R1', 'resistor'), part('C1', 'capacitor')] });
    expect(compared(base, here('N3'))).toMatchObject({ ok: true, complete: true });
    expect(compared(base, here('N2')).ok).toBe(false);
  });

  test('same で計器のピンを教えた電流計は、直結と見なさずに比べる', () => {
    const base: Figure = { nets: [net('VCC', 'VCC', 'A1.1'), net('N0', 'A1.2', 'R1.1'), ...LED.nets.slice(1)], parts: [...LED.parts, part('A1', 'ammeter')] };
    const here: Figure = {
      nets: [net('+t', 'PS.+', 'AD.1+'), net('N0', 'AD.1-', 'R1.1'), net('N1', 'R1.2', 'D1.A'), net('-t', 'D1.K', 'PS.-')],
      parts: [...BOARD.parts, part('AD', 'device')],
    };
    expect(compared(base, here, ['A1.1=AD.1+', 'A1.2=AD.1-'])).toMatchObject({ ok: true, complete: true, unused: [] });
  });
});

test('部品を渡さなければ、今までどおりネットだけを比べる', () => {
  const result = compareNetlists(LED.nets, BOARD.nets);
  expect(result).toMatchObject({ values: [], missing: [], renamed: [] });
  expect(result.onlyHere).toEqual([{ part: 'PS', pins: ['+', '-'] }]);
});
