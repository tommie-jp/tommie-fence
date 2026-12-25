import { describe, expect, it } from 'vitest';
import { clampedLines, reversedLedsOf } from './polarity.ts';
import { namesakeLines, signalLines } from './signalDoubts.ts';

type Part = { readonly id: string; readonly type: string; readonly value?: string };
const net = (refs: string): { readonly refs: readonly string[] } => ({ refs: refs.split(' ') });
const parts = (text: string): Part[] => text.split(' ').map((one) => {
  const [id = '', type = '', value] = one.split(':');
  return value === undefined ? { id, type } : { id, type, value };
});

describe('隣の列へずれた信号の線', () => {
  const RADIO = parts('MCU:pico2 RF:device AD:device PROBE:device');

  it('同じモジュールの 2 本の信号が、同じ線にいる所を言う', () => {
    expect(signalLines([net('MCU.GP3 RF.SCK RF.MOSI'), net('MCU.GP4 RF.MISO')], RADIO)).toEqual([expect.stringContaining('RF.SCK と RF.MOSI が同じ線につながっています')]);
    expect(signalLines([net('MCU.GP2 RF.SCK'), net('MCU.GP3 RF.MOSI AD.DIO0')], RADIO)).toEqual([]);
  });

  it('折り返しの試験 (2 本だけを直につなぐ) には言わない', () => {
    expect(signalLines([net('PROBE.TX PROBE.RX')], RADIO)).toEqual([]);
    expect(signalLines([net('MCU.GP0 MCU.GP1 AD.1+')], RADIO)).toEqual([]);
    expect(signalLines([net('MCU.GP1 PROBE.TX PROBE.RX')], RADIO)).toHaveLength(1);
  });

  it('1 本で兼ねる線・束ねた GPIO・使わない入力をまとめた所には言わない', () => {
    const own = parts('MCU:pico2 SV:device M:device R1:resistor V1:vcc');
    expect(signalLines([net('MCU.TX MCU.RX SV.DATA')], own)).toEqual([]);
    expect(signalLines([net('MCU.GP14 MCU.GP15 R1.1')], own)).toEqual([]);
    expect(signalLines([net('V1 M.CS M.SDI M.VCC')], own)).toEqual([]);
  });

  it('GND の列に入った送信の線を言う', () => {
    expect(signalLines([net('MCU.GND3 PROBE.TX PROBE.UGND')], RADIO)).toEqual([expect.stringContaining('PROBE.TX が GND と同じ所')]);
  });

  it('片方だけがマイコンに届いている I2C を言う。計器とプルアップは相手に数えない', () => {
    const bus = parts('U1:pico2 U2:ic RA:resistor RB:resistor AD:device');
    const right = [net('U1.GP0 U2.SDA RA.2 AD.1+'), net('U1.GP1 U2.SCL RB.2')];
    expect(signalLines(right, bus)).toEqual([]);
    expect(signalLines([net('U2.SDA RA.2 AD.1+'), right[1]!], bus)).toEqual([expect.stringContaining('U2.SDA がマイコンに届いていません')]);
    // マイコンを描かない図 (つなぎ方だけを見せる図)。
    expect(signalLines([net('U2.SDA RA.2'), net('U2.SCL RB.2')], bus)).toEqual([]);
  });
});

describe('名前だけが来ているピン', () => {
  const rows = [{ part: 'U2', pins: [{ name: 'Q0' }, { name: 'Q8' }, { name: "Q8'" }] }];

  it('同じ名前の端子があるのに、空いているピンを言う', () => {
    const own = parts('U2:ic Q8:port L8:led');
    expect(namesakeLines([net('U2.Q0 L8.2'), net('Q8 L8.1')], own, rows)).toEqual([expect.stringContaining('U2.Q8 がどこにもつながっていません')]);
    expect(namesakeLines([net('U2.Q8 Q8 L8.1')], own, rows)).toEqual([]);
    expect(namesakeLines([net("U2.Q8' Q8 L8.1")], own, rows)).toEqual([]);
    // 端子だけを置いた図と、使っていないピン。
    expect(namesakeLines([net('U2.Q0 L8.1')], own, rows)).toEqual([]);
  });
});

describe('IC の出力や交流の先にある LED', () => {
  const isReversed = (nets: readonly { readonly refs: readonly string[] }[], own: readonly Part[]): boolean => reversedLedsOf(nets, own).some(({ id }) => id === 'D1');

  it('オペアンプの出力と GND の間。帰還の先に信号の端子があっても決められる', () => {
    const own = parts('U1:opamp D1:led R1:resistor RH:resistor IN:port VCC:vcc:5V RL:resistor G1:ground');
    const at = (anode: string, cathode: string): { refs: readonly string[] }[] => [net('U1.out R1.1 RH.1'), net('RH.2 U1.+ IN'), net(`R1.2 D1.${anode}`), net(`G1 D1.${cathode}`), net('VCC RL.1')];
    expect(isReversed(at('1', '2'), own)).toBe(false);
    expect(isReversed(at('2', '1'), own)).toBe(true);
  });

  it('電源を描いていないオペアンプの先は、負にも振れるかもしれないので言わない', () => {
    const own = parts('U1:opamp D1:led R1:resistor RH:resistor IN:port G1:ground');
    expect(isReversed([net('U1.out R1.1 RH.1'), net('RH.2 U1.+ IN'), net('R1.2 D1.2'), net('G1 D1.1')], own)).toBe(false);
  });

  it('正負の電源なら、どちら向きも言わない', () => {
    const own = parts('U1:opamp D1:led R1:resistor VEE:vee:-5V R2:resistor G1:ground');
    for (const [a, k] of [['1', '2'], ['2', '1']]) expect(isReversed([net('U1.out R1.1'), net(`R1.2 D1.${a}`), net(`G1 D1.${k}`), net('VEE R2.1')], own)).toBe(false);
  });

  it('整流ダイオードと平滑コンデンサーの先は、+ と決まる', () => {
    const own = parts('T1:transformer D3:diode C1:capacitor R1:resistor D1:led G1:ground W1:sine');
    const at = (anode: string, cathode: string): { refs: readonly string[] }[] => [net('W1.1 T1.A1'), net('T1.B1 D3.1'), net('D3.2 C1.1 R1.1'), net(`R1.2 D1.${anode}`), net(`G1 W1.2 T1.A2 T1.B2 C1.2 D1.${cathode}`)];
    expect(isReversed(at('1', '2'), own)).toBe(false);
    expect(isReversed(at('2', '1'), own)).toBe(true);
  });

  it('昇圧コイルの先は、GND より上にしか振れない', () => {
    const own = parts('B1:battery T1:transformer Q1:npn D1:led G1:ground');
    const at = (anode: string, cathode: string): { refs: readonly string[] }[] => [net('B1.1 T1.A1 T1.B2'), net(`T1.A2 Q1.collector D1.${anode}`), net(`G1 B1.2 Q1.emitter D1.${cathode}`)];
    expect(isReversed(at('1', '2'), own)).toBe(false);
    expect(isReversed(at('2', '1'), own)).toBe(true);
  });

  it('保護のダイオードと同じ向きに並んだ LED を言う', () => {
    const own = parts('R1:resistor D1:led DP:diode');
    expect(clampedLines([net('R1.2 D1.1 DP.2'), net('G D1.2 DP.1')], own)).toEqual([]);
    expect(clampedLines([net('R1.2 D1.2 DP.2'), net('G D1.1 DP.1')], own)).toEqual([expect.stringContaining('D1 と DP が同じ向きで並んでいます')]);
  });
});
