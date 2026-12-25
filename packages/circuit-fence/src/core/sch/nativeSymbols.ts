import type { KicadPin } from 'fence-kit';
import { bundledKicadSymbol } from 'kicad-symbols';
import type { PinSide } from '../parts.ts';
import type { Mm } from './sheet.ts';
import { graphicSpots, sheetOffset } from './units.ts';

/**
 * フェンスの種類 → 内蔵の KiCad の記号と、ピンの番号の対応 (52 の docs/215)。
 * **極性のある部品は、逆に書いてもネットは合い、回路だけが逆になる。** KiCad のピンの名前 (K・A・+・−) と突き合わせて試験で確かめる。
 */
export type NativeSymbol = {
  /** 使う記号。両端の間に入らなければ、次の小さい物を試す。 */
  readonly refs: readonly string[];
  /** 先の番地と後の番地に来るピン (2 端子)。 */
  readonly ends?: readonly [from: string, to: string];
  /** ほかのピンのアンカー名 → 番号。 */
  readonly pins?: Readonly<Record<string, string>>;
};

const two = (from: string, to: string, ...refs: readonly string[]): NativeSymbol => ({ refs, ends: [from, to] });
const plain = (...refs: readonly string[]): NativeSymbol => two('1', '2', ...refs);
/** 先の番地がアノードか + で、KiCad では 2 番 (ダイオードの 1 番はカソード、計器とランプの 1 番は −)。 */
const second = (...refs: readonly string[]): NativeSymbol => two('2', '1', ...refs);
const many = (ref: string, pins: Readonly<Record<string, string>>): NativeSymbol => ({ refs: [ref], pins });
const FET = { gate: 'G', drain: 'D', source: 'S' };
const FET_GDS = { gate: '1', drain: '2', source: '3' };

const CHANGEOVER = { in: '2', 'out 1': '1', 'out 2': '3' };
/** ピンの番号が、フェンスと KiCad で同じ部品。 */
const numberedPins = (count: number): Readonly<Record<string, string>> => Object.fromEntries(Array.from({ length: count }, (_, index) => [`pin ${index + 1}`, String(index + 1)]));

export const NATIVE_SYMBOLS: ReadonlyMap<string, NativeSymbol> = new Map<string, NativeSymbol>([
  ['resistor', plain('Device/R', 'Device/R_Small')], ['resistor-var', plain('Device/R_Variable')], ['photoresistor', plain('Device/R_Photo')], ['varistor', plain('Device/Varistor')],
  ['thermistor', plain('Device/Thermistor')], ['thermistor-ntc', plain('Device/Thermistor_NTC')], ['thermistor-ptc', plain('Device/Thermistor_PTC')],
  ['potentiometer', { refs: ['Device/R_Potentiometer'], ends: ['1', '3'], pins: { wiper: '2' } }],
  ['capacitor', plain('Device/C', 'Device/C_Small')], ['ecap', plain('Device/C_Polarized', 'Device/C_Polarized_Small')], ['capacitor-var', plain('Device/C_Variable')],
  ['inductor', plain('Device/L', 'Device/L_Small')], ['ferrite-bead', plain('Device/FerriteBead')], ['crystal', plain('Device/Crystal', 'Device/Crystal_Small')], ['fuse', plain('Device/Fuse')],
  ['diode', second('Device/D', 'Device/D_Small')], ['zener', second('Device/D_Zener', 'Device/D_Zener_Small')], ['schottky', second('Device/D_Schottky', 'Device/D_Schottky_Small')],
  ['led', second('Device/LED', 'Device/LED_Small')], ['photodiode', second('Device/D_Photo')], ['varicap', second('Device/D_Capacitance')],
  ['thyristor', { refs: ['Device/Q_SCR_AGK'], ends: ['1', '3'], pins: { gate: '2' } }],
  ['battery', plain('Device/Battery')], ['solar', plain('Device/Solar_Cells')],
  ['vsource', plain('Simulation_SPICE/VDC')], ['sine', plain('Simulation_SPICE/VSIN')], ['square', plain('Simulation_SPICE/VPULSE')], ['isource', plain('Simulation_SPICE/IDC')],
  ['switch', plain('Switch/SW_SPST')], ['button', plain('Switch/SW_Push')], ['button-nc', plain('Switch/SW_Push_Open')], ['reed', plain('Switch/SW_Reed')],
  ['speaker', plain('Device/Speaker')], ['speaker-piezo', plain('Device/Speaker_Crystal')], ['buzzer', plain('Device/Buzzer')], ['motor', plain('Motor/Motor_DC')],
  ['mic', second('Device/Microphone')], ['earphone', second('Device/Earphone')], ['lamp', second('Device/Lamp')],
  ['ammeter', second('Device/Ammeter_DC')], ['voltmeter', second('Device/Voltmeter_DC')], ['ohmmeter', second('Device/Ohmmeter')], ['galvanometer', second('Device/Galvanometer')],
  ['antenna', many('Device/Antenna', { '1': '1' })],
  ['npn', many('Device/Q_NPN', { base: 'B', collector: 'C', emitter: 'E' })], ['pnp', many('Device/Q_PNP', { base: 'B', collector: 'C', emitter: 'E' })],
  ['phototransistor', many('Device/Q_Photo_NPN', { collector: '1', emitter: '2' })],
  ['nmos', many('Device/Q_NMOS', FET)], ['pmos', many('Device/Q_PMOS', FET)], ['nmos-e', many('Device/Q_NMOS', FET)], ['pmos-e', many('Device/Q_PMOS', FET)],
  ['nmos-d', many('Device/Q_NMOS_Depletion', FET)], ['pmos-d', many('Device/Q_PMOS_Depletion', FET)],
  ['njfet', many('Device/Q_NJFET_GDS', FET_GDS)], ['pjfet', many('Device/Q_PJFET_GDS', FET_GDS)], ['nigbt', many('Device/Q_NIGBT_GCE', { gate: '1', collector: '2', emitter: '3' })],
  ['spdt', many('Switch/SW_SPDT', CHANGEOVER)], ['slide-switch', many('Switch/SW_SPDT', CHANGEOVER)],
  // ゲートの近くの端が A1。
  ['triac', { refs: ['Device/Q_Triac'], ends: ['A2', 'A1'], pins: { gate: 'G' } }], ['diac', plain('Device/DIAC')],
  // KiCad の記号には極性の点が無い。巻線の端は、図で同じ場所に出るピンにする (2 次の 3 番は下)。
  ['transformer', many('Device/Transformer_1P_1S', { A1: '1', A2: '2', B1: '4', B2: '3' })],
  ['transformer-ct', many('Device/Transformer_1P_SS', { A1: '1', A2: '2', B1: '5', CT: '4', B2: '3' })],
  ['sma', many('Connector/Conn_Coaxial', numberedPins(2))],
  ...[2, 3, 4, 5, 6, 8].map((count) => [`sip${count}`, many(`Connector_Generic/Conn_01x0${count}`, numberedPins(count))] as const),
  ...[2, 3].map((count) => [`terminal${count}`, many(`Connector/Screw_Terminal_01x0${count}`, numberedPins(count))] as const),
]);

type Turned = { readonly angle: 0 | 90 | 180 | 270; readonly mirror: 'x' | null };
/** 記号の絵の、置き場からの広がり (図面の向き。y は下向き)。 */
export type Extent = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
export type NativePlace = Turned & {
  readonly extent: Extent;
  readonly ref: string;
  readonly at: Mm;
  /** 番号 → 図面の上の場所。 */
  readonly spots: ReadonlyMap<string, Mm>;
};

/** 置き場を探すときの、フェンスのピン。 */
export type WantedPin = { readonly number: string; readonly at: Mm; readonly side: PinSide };

const EXACT = 1e-6;
const round = (value: number): number => Math.round(value * 1e4) / 1e4;
const TURNS: readonly Turned[] = ([null, 'x'] as const).flatMap((mirror) => ([0, 90, 180, 270] as const).map((angle) => ({ angle, mirror })));
/** ピンの線は胴へ向かうので、出ている辺はその反対。 */
const SIDES: Readonly<Record<string, PinSide>> = { '1,0': 'left', '-1,0': 'right', '0,1': 'top', '0,-1': 'bottom' };

const pinsOf = (ref: string): readonly KicadPin[] => { const found = bundledKicadSymbol(ref); return found?.ok ? found.value.pins : []; };
const turned = (pin: KicadPin, { angle, mirror }: Turned): Mm => sheetOffset([pin.x, pin.y], angle, mirror);

function sideOf(pin: KicadPin, { angle, mirror }: Turned): PinSide | undefined {
  const heading = pin.angle * Math.PI / 180;
  const [x, y] = sheetOffset([Math.cos(heading), Math.sin(heading)], angle, mirror);
  return SIDES[`${Math.round(x) + 0},${Math.round(y) + 0}`];
}

/** 絵とピンを囲む四角を、向きに合わせて回した物。 */
function extentOf(ref: string, { angle, mirror }: Turned): Extent {
  const found = bundledKicadSymbol(ref);
  const [xs, ys] = [[0], [0]];
  for (const [x, y] of found?.ok ? found.value.graphics.flatMap(graphicSpots) : []) { const [dx, dy] = sheetOffset([x, y], angle, mirror); xs.push(dx); ys.push(dy); }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

const placeAt = (ref: string, pins: readonly KicadPin[], turn: Turned, at: Mm): NativePlace => ({
  ref, ...turn, at, extent: extentOf(ref, turn), spots: new Map(pins.map((pin) => { const [x, y] = turned(pin, turn); return [pin.number, [round(at[0] + x), round(at[1] + y)] as const]; })),
});

/** 2 端子の部品を、両端の真ん中に置く。斜めか、両端の間にどの記号も入らなければ null。`more` はワイパーとゲート。 */
export function placeBetween({ refs, ends }: NativeSymbol, [start, end]: readonly [Mm, Mm], more: WantedPin | null): NativePlace | null {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  if (ends === undefined || Math.min(Math.abs(dx), Math.abs(dy)) > EXACT) return null;
  for (const ref of refs) {
    const pins = pinsOf(ref);
    const [from, to, third] = [...ends, more?.number].map((number) => pins.find((pin) => pin.number === number));
    if (from === undefined || to === undefined || (more !== null && third === undefined)) continue;
    for (const turn of TURNS) {
      const [a, b] = [turned(from, turn), turned(to, turn)];
      const [px, py] = [b[0] - a[0], b[1] - a[1]];
      if (Math.abs(px * dy - py * dx) > EXACT || px * dx + py * dy <= 0 || Math.hypot(px, py) > Math.hypot(dx, dy) + EXACT) continue;
      if (more !== null && third !== undefined && sideOf(third, turn) !== more.side) continue;
      return placeAt(ref, pins, turn, [round((start[0] + end[0] - a[0] - b[0]) / 2), round((start[1] + end[1] - a[1] - b[1]) / 2)]);
    }
  }
  return null;
}

/** 左右に出るピンは行、上下に出るピンは列が合えば、フェンスでまっすぐ引いた線がまっすぐのまま届く。 */
const crossOf = (side: PinSide): 0 | 1 => (side === 'left' || side === 'right' ? 1 : 0);

/** 多端子の部品を、ピンの出る向きが全部合うように置く。行と列は、いちばん多くのピンが合う所にする。 */
export function placeAround({ refs }: NativeSymbol, middle: Mm, wanted: readonly WantedPin[]): NativePlace | null {
  for (const ref of refs) {
    const pins = pinsOf(ref);
    for (const turn of TURNS) {
      const pairs = wanted.map((want) => ({ want, pin: pins.find((pin) => pin.number === want.number) }));
      if (pairs.some(({ want, pin }) => pin === undefined || sideOf(pin, turn) !== want.side)) continue;
      const shift = (axis: 0 | 1): number => {
        // ピンが 1 本だけ (アンテナ) なら、そのピンを番地にぴったり置く。
        const shifts = pairs.filter(({ want }) => pairs.length === 1 || crossOf(want.side) === axis).map(({ want, pin }) => round(want.at[axis] - (pin === undefined ? 0 : turned(pin, turn)[axis])));
        const count = (value: number): number => shifts.filter((one) => one === value).length;
        // 同じ数なら、ずれのいちばん小さい真ん中寄りの物。
        return [...shifts].sort((a, b) => count(b) - count(a) || Math.abs(a - middle[axis]) - Math.abs(b - middle[axis]))[0] ?? middle[axis];
      };
      // 上と下 (右と左) の並びが逆さまになる置き方は捨てる。
      const at: Mm = [shift(0), shift(1)];
      const isOrdered = pairs.every(({ want, pin }) => pairs.every((other) => {
        if (pin === undefined || other.pin === undefined || other.want.side !== want.side) return true;
        const axis = crossOf(want.side);
        return Math.sign(turned(pin, turn)[axis] - turned(other.pin, turn)[axis]) === Math.sign(round(want.at[axis] - other.want.at[axis]));
      }));
      if (isOrdered) return placeAt(ref, pins, turn, at);
    }
  }
  return null;
}
