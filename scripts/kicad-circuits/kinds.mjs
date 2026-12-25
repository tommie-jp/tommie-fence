// 回路の型。部品 1 つに、周りの部品と、計算して見る数を付ける。**ピンは役割の名前で書く** (番号には `circuitOf` が直す)。
//
// 型は `{ nets, around, rails?, sim? }` を返す:
// - `nets`   役割 → ネット。`null` はつながない
// - `around` 周りの部品 `[ID, 種類, 値, ネット, ネット]`。向きのある部品は + 側かアノードを先に書く
// - `sim`    計算 `{ analysis, spice, with, see }`。`spice` は試す部品の欄、`with` は周りの部品の値の差し替え、
//            `see` は `[見る値の名前, 手で計算した値, 許す差]`

/** 電源のネット。同じ電圧の電源記号は 1 つのネットになるので、名前は電圧から付ける。 */
export const railOf = (volts) => `${volts < 0 ? 'N' : 'V'}${String(Math.abs(volts)).replace('.', '_')}`;
const [V5, V12, N12] = [railOf(5), railOf(12), railOf(-12)];

const divider = ({ first, last }) => ({
  nets: { [first]: V5, [last]: 'OUT' },
  around: [['R1', 'resistor', '1k', 'OUT', 'GND']],
  sim: [{ analysis: 'op', spice: 'r=1k', see: [['v.OUT', 2.5, 0.001]] }],
});

const lowpass = ({ first, last }) => ({
  nets: { [first]: 'OUT', [last]: 'GND' },
  around: [['V1', 'sine', '1', 'IN', 'GND'], ['R1', 'resistor', '1k', 'IN', 'OUT']],
  // 1 / (2π × 1 kΩ × 100 nF)
  sim: [{ analysis: 'ac dec 50 10 1M', spice: 'c=100n', see: [['highHz', 1591.5, 5]] }],
});

const resonance = ({ first, last }) => ({
  nets: { [first]: 'MID', [last]: 'OUT' },
  around: [['V1', 'sine', '1', 'IN', 'GND'], ['R1', 'resistor', '10', 'IN', 'MID'], ['C1', 'capacitor', '100n', 'OUT', 'GND']],
  // f0 = 1 / (2π√LC) = 50.33 kHz、Q = √(L/C) / R = 3.162、山は f0 × √(1 − 1/2Q²)
  sim: [{ analysis: 'ac dec 100 1k 1M', spice: 'l=100u', see: [['peakHz', 49056, 300]] }],
});

const throughPart = (sim) => ({ first, last }) => ({
  nets: { [first]: V5, [last]: 'OUT' }, around: [['R1', 'resistor', '1k', 'OUT', 'GND']], sim,
});

const led = () => ({
  nets: { A: 'LED', K: 'GND' }, around: [['R1', 'resistor', '330', V5, 'LED']],
  sim: [{ analysis: 'op', spice: 'model=red', see: [['v.LED', 1.9, 0.2]] }],
});

const rectifier = () => ({
  nets: { A: 'IN', K: 'OUT' },
  around: [['V1', 'sine', '10', 'IN', 'GND', 'freq=50'], ['R1', 'resistor', '1k', 'OUT', 'GND']],
  sim: [{ analysis: 'tran 20u 40m', spice: '', see: [['OUT.max', 9.4, 0.4], ['OUT.min', 0, 0.02]] }],
});

const transistor = ({ top, control, bottom, isHigh }) => () => ({
  nets: isHigh ? { [bottom]: V5, [control]: 'CTRL', [top]: 'OUT' } : { [top]: 'OUT', [control]: 'CTRL', [bottom]: 'GND' },
  around: [['V1', 'vsource', '5', 'DRV', 'GND'], ['R1', 'resistor', '10k', 'DRV', 'CTRL'], ['R2', 'resistor', '1k', ...(isHigh ? ['OUT', 'GND'] : [V5, 'OUT'])]],
  sim: [
    { analysis: 'op', spice: '', with: { V1: '5' }, see: [['v.OUT', 0, 0.2]] },
    { analysis: 'op', spice: '', with: { V1: '0' }, see: [['v.OUT', 5, 0.2]] },
  ],
});

const supply = ({ roles }) => ({
  nets: { IN: V5, OUT: 'OUT', GND: 'GND', NC: null, ...(roles.has('EN') ? { EN: V5 } : {}), ...(roles.has('BYP') ? { BYP: 'BYP' } : {}) },
  around: [
    ['C1', 'capacitor', '1u', V5, 'GND'], ['C2', 'capacitor', '10u', 'OUT', 'GND'], ['R1', 'resistor', '100', 'OUT', 'GND'],
    ...(roles.has('BYP') ? [['C3', 'capacitor', '470p', 'BYP', 'GND']] : []),
  ],
});

/** 78xx と 78Lxx。`volts` は出る電圧、`isSmall` は 100 mA の小さい物 (負荷を軽くする)。 */
const regulator = ({ part: { volts = 5, isSmall = false } }) => ({
  nets: { IN: 'IN', OUT: 'OUT', GND: 'GND', NC: null },
  around: [['V1', 'vsource', `${volts + 7}`, 'IN', 'GND'], ['C1', 'capacitor', '330n', 'IN', 'GND'], ['C2', 'capacitor', '100n', 'OUT', 'GND'], ['R1', 'resistor', isSmall ? '1k' : '100', 'OUT', 'GND']],
  // 出る電圧より 1 V だけ高い入力では、要る入出力の差 (約 2 V、小さい物は 1.7 V) に足りず、下がる。
  sim: [
    { analysis: 'op', spice: '', with: { V1: `${volts + 7}` }, see: [['v.OUT', volts, volts * 0.02]] },
    { analysis: 'op', spice: '', with: { V1: `${volts + 1}` }, see: [['v.OUT', volts - (isSmall ? 0.7 : 1), 0.3]] },
  ],
});

/** 出る電圧を抵抗 2 本で決める物。1.25 V × (1 + 750 / 240) に、ADJ から出る 50 μA × 750 Ω を足す。 */
const adjustable = () => ({
  nets: { IN: 'IN', OUT: 'OUT', ADJ: 'ADJ' },
  around: [
    ['V1', 'vsource', '12', 'IN', 'GND'], ['C1', 'capacitor', '1u', 'IN', 'GND'], ['C2', 'capacitor', '10u', 'OUT', 'GND'],
    ['R1', 'resistor', '240', 'OUT', 'ADJ'], ['R2', 'resistor', '750', 'ADJ', 'GND'], ['R3', 'resistor', '100', 'OUT', 'GND'],
  ],
  sim: [{ analysis: 'op', spice: '', with: { V1: '12' }, see: [['v.OUT', 5.194, 0.05]] }],
});

const negative = () => ({
  nets: { IN: N12, OUT: 'OUT', GND: 'GND', NC: null },
  around: [['C1', 'capacitor', '330n', 'GND', N12], ['C2', 'capacitor', '100n', 'GND', 'OUT'], ['R1', 'resistor', '100', 'OUT', 'GND']],
});

const zener = () => ({
  nets: { K: 'OUT', A: 'GND' }, around: [['R1', 'resistor', '1k', V12, 'OUT']],
  sim: [{ analysis: 'op', spice: 'model=5V1', see: [['v.OUT', 5.1, 0.15]] }],
});

const timer = () => ({
  nets: { VCC: V5, GND: 'GND', RESET: V5, DISCH: 'DIS', THRES: 'TC', TRIG: 'TC', CONT: 'CV', OUT: 'OUT' },
  around: [['R1', 'resistor', '1k', V5, 'DIS'], ['R2', 'resistor', '10k', 'DIS', 'TC'], ['C1', 'capacitor', '100n', 'TC', 'GND'], ['C2', 'capacitor', '10n', 'CV', 'GND']],
  // 1 / (ln 2 × (R1 + 2 × R2) × C) = 687 Hz
  sim: [{ analysis: 'tran 2u 20m', spice: '', see: [['OUT.hertz', 687, 14]] }],
});

/** 1 倍と 10 倍の抵抗の、反転しない増幅 (11 倍)。箱に入っている回路を全部同じにつなぐ。 */
const opamp = ({ roles }) => {
  const names = [...roles.keys()];
  const channels = names.filter((name) => /OUT/.test(name)).map((out) => {
    const mark = out.replace('OUT', '');
    const input = (sign) => names.find((name) => name === `IN${mark}${sign}` || name === `${mark}IN${sign}`);
    return { out, plus: input('+'), minus: input('-') };
  });
  const isPlus = (name) => ['V+', 'VCC+', 'VCC'].includes(name);
  const nets = Object.fromEntries(names.map((name) => [name, isPlus(name) ? V12 : /^V/.test(name) ? N12 : null]));
  channels.forEach(({ out, plus, minus }, index) => Object.assign(nets, { [out]: `OUT${index + 1}`, [plus]: 'IN', [minus]: `FB${index + 1}` }));
  return {
    nets,
    around: [
      ['V1', 'vsource', '0.1', 'IN', 'GND'],
      ...channels.flatMap((_channel, index) => [
        [`R${index * 2 + 1}`, 'resistor', '10k', `OUT${index + 1}`, `FB${index + 1}`], [`R${index * 2 + 2}`, 'resistor', '1k', `FB${index + 1}`, 'GND'],
      ]),
    ],
    sim: [{ analysis: 'op', spice: '', see: channels.map((_channel, index) => [`v.OUT${index + 1}`, 1.1, 0.01]) }],
  };
};

/** 比較器。1 つめは + が高く (引き上げの抵抗で 5 V)、残りは − が高い (0 V の近く)。 */
const comparator = ({ roles }) => {
  const channels = [...roles.keys()].filter((name) => /OUT/.test(name)).map((out) => out.replace('OUT', ''));
  const nets = { VCC: V12, GND: 'GND' };
  channels.forEach((mark, index) => Object.assign(nets, { [`${mark}OUT`]: `OUT${index + 1}`, [`${mark}IN+`]: index === 0 ? 'IN' : 'GND', [`${mark}IN-`]: index === 0 ? 'GND' : 'IN' }));
  return {
    nets,
    around: [['V1', 'vsource', '0.1', 'IN', 'GND'], ...channels.map((_mark, index) => [`R${index + 1}`, 'resistor', '10k', V5, `OUT${index + 1}`])],
    // L は 0.5 mA を吸うときの電圧 (データシートの 4 mA で 0.15 V から、比例で 0.019 V)。
    sim: [{ analysis: 'op', spice: '', see: channels.map((_mark, index) => (index === 0 ? ['v.OUT1', 5, 0.01] : [`v.OUT${index + 1}`, 0.019, 0.01])) }],
  };
};

const crystal = ({ roles }) => ({
  nets: { A: 'X1', B: 'X2', ...(roles.has('GND') ? { GND: 'GND' } : {}) },
  around: [['C1', 'capacitor', '22p', 'X1', 'GND'], ['C2', 'capacitor', '22p', 'X2', 'GND']],
});

/** 電源の役割 → 電圧。ここに無い役割は、名前を付けた端子へ出す。 */
const SUPPLIES = {
  VCC: 5, VDD: 5, VBUS: 5, '+5V': 5, '5V': 5, VS: 5, AVCC: 5, VREF: 5, VCC1: 5, VCC2: 12, VIN: 9,
  '3V3': 3.3, IOVDD: 3.3, USB_VDD: 3.3, ADC_AVDD: 3.3, VREG_VIN: 3.3, DVDD: 1.1,
};
const GROUNDS = ['GND', 'GROUND', 'VSS', 'DGND', 'AGND', 'GND1', 'EPAD', 'SHIELD', 'TESTEN', 'VEE'];
/** 端子の名前に使えない字を替える (`/CS` → `nCS`、`D+` → `Dp`)。 */
const portOf = (role) => role.replace(/^\//, 'n').replace(/\+$|^\+/, 'p').replace(/-$|^-/, 'm').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)/, 'P').replace(/^(?=[RCVU]\d+$)/, 'P');

/** 電源・GND と、名前を付けた端子だけ。電源ごとにバイパスコンデンサを付ける。 */
const box = ({ roles }) => {
  const names = [...roles.keys()];
  const nets = Object.fromEntries(names.map((name) => [name,
    name === 'NC' ? null : SUPPLIES[name] !== undefined ? railOf(SUPPLIES[name]) : GROUNDS.includes(name) ? 'GND' : portOf(name)]));
  const rails = [...new Set(names.filter((name) => SUPPLIES[name] !== undefined).map((name) => railOf(SUPPLIES[name])))];
  // GND の役割が無い部品 (スイッチや抵抗の束) は、つなぐピンのうち先頭の 1 本を抵抗で GND へ落とす。0 V の基準が無い回路は読めない。
  const around = names.some((name) => GROUNDS.includes(name))
    ? rails.map((rail, index) => [`C${index + 1}`, 'capacitor', '100n', rail, 'GND'])
    : [['R1', 'resistor', '1k', Object.values(nets).find((net) => net !== null), 'GND']];
  return { nets, around };
};

export const KINDS = {
  through: ({ roles }) => throughPart(undefined)({ first: [...roles.keys()][0], last: [...roles.keys()][1] }),
  divider, lowpass, resonance, led, rectifier, zener, regulator, adjustable, negative, timer, opamp, comparator, crystal, box,
  ldo: supply,
  contact: throughPart([
    { analysis: 'op', spice: 'state=on', see: [['v.OUT', 5, 0.001]] },
    { analysis: 'op', spice: 'state=off', see: [['v.OUT', 0, 0.001]] },
  ]),
  // 5 V × 1 kΩ / (1 kΩ + 10 Ω)
  series: throughPart([{ analysis: 'op', spice: 'r=10', see: [['v.OUT', 4.9505, 0.0001]] }]),
  battery: () => ({ nets: { '+': 'OUT', '-': 'GND' }, around: [['R1', 'resistor', '1k', 'OUT', 'GND']], sim: [{ analysis: 'op', spice: 'v=3', see: [['v.OUT', 3, 0.001]] }] }),
  // つまみは 1 番の側から 25 % の所。
  pot: () => ({ nets: { END1: V5, WIPER: 'OUT', END2: 'GND' }, around: [['R1', 'resistor', '1M', 'OUT', 'GND']], sim: [{ analysis: 'op', spice: 'r=10k pos=25%', see: [['v.OUT', 3.743, 0.001]] }] }),
  npn: transistor({ top: 'C', control: 'B', bottom: 'E', isHigh: false }),
  pnp: transistor({ top: 'C', control: 'B', bottom: 'E', isHigh: true }),
  nmos: transistor({ top: 'D', control: 'G', bottom: 'S', isHigh: false }),
  pmos: transistor({ top: 'D', control: 'G', bottom: 'S', isHigh: true }),
  clamp: ({ first, last }) => ({ nets: { [first]: 'LINE', [last]: 'GND' }, around: [['R1', 'resistor', '1k', 'IN', 'LINE']] }),
  // 番号で書けば、KiCad の記号でも `spdt` でも同じ端を指す。
  selector: () => ({ nets: { COM: 'OUT', NO: V5, NC: 'GND' }, around: [['R1', 'resistor', '1k', 'OUT', 'GND']], sim: [
    { analysis: 'op', spice: 'state=1', see: [['v.OUT', 5, 0.001]] },
    { analysis: 'op', spice: 'state=off', see: [['v.OUT', 0, 0.001]] },
  ] }),
  point: () => ({ nets: { T: 'MID' }, around: [['R1', 'resistor', '1k', V5, 'MID'], ['R2', 'resistor', '1k', 'MID', 'GND']], sim: [{ analysis: 'op', spice: '', see: [['v.MID', 2.5, 0.001]] }] }),
};

/** ネットの名前 → 電圧。電源でなければ null。 */
export function voltsOf(net) {
  const [, sign, whole, part] = /^([VN])(\d+)(?:_(\d+))?$/.exec(net) ?? [];
  return sign === undefined ? null : Number(`${sign === 'N' ? '-' : ''}${whole}.${part ?? 0}`);
}

/** 部品 1 つの回路。`nets` は番号 → ネット、`ends` は役割 → ネット。 */
export function circuitOf(part, roles) {
  const byRole = Map.groupBy([...roles], ([, role]) => role);
  const [first, last] = [...roles.values()];
  const { nets: ends, around, sim = [] } = KINDS[part.kind]({ roles: byRole, first, last, part });
  const unknown = [...byRole.keys()].filter((role) => ends[role] === undefined);
  if (unknown.length > 0) throw new Error(`型 ${part.kind} が決めていない役割があります: ${unknown.join(' / ')}`);
  return { nets: new Map([...roles].map(([number, role]) => [number, ends[role]])), ends, around, sim };
}
