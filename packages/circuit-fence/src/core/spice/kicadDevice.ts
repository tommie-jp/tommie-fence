import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { KicadUnit } from '../kicadPart.ts';
import type { PartSpec } from '../types.ts';

/**
 * KiCad の記号で描いた部品を、**計算では今まである種類 (`resistor` `npn` …) として扱う**ための読み替え。
 *
 * - 汎用の記号 (`Device/R` など) は名前の表で決める。値は、記号の後ろに書いた物か `spice:` から
 * - 型番の記号 (`Diode/` `Transistor_BJT/` `Transistor_FET/`) は、**ピンの名前と説明の字**で決める。型番は値として渡すので、
 *   モデルの選び方 (渡されたモデル → 表 → 標準) は今までの記号と同じになる
 * - **決めきれない物は null** (ダーリントン・抵抗入り・JFET・双方向など)。呼ぶ側が「モデルがありません」と断る。
 *   ピンは番号ではなく名前で結ぶ — 結び違えると、エラーにならずに違う数が出る
 */
export type KicadDevice = {
  /** 今まである種類の名前。抵抗で代用する物は、記号の名前 (`Device/Fuse`)。 */
  readonly type: string;
  /** 値かモデルを引く型番。記号の後ろに書いた値 → 記号の名前。汎用の記号に値が無ければ null。 */
  readonly value: string | null;
  /** 計算での端 (`from` `collector` …) → KiCad のピン。同じ名前のピンが何本もあれば全部。 */
  readonly pins: ReadonlyMap<string, { readonly name: string; readonly anchors: readonly string[] }>;
  /** 電源の記号が決める波の形。種類 (`sine` など) で決まる物には無い。 */
  readonly wave?: SourceWave;
};
export type SourceWave = 'sine' | 'square' | 'pwl';

/** 2 端子の部品として扱うか。 */
export const isTwoEnded = ({ pins }: KicadDevice): boolean => pins.has('from');
/** 開閉する物。`state=off` は「外す」ではなく「開く」。 */
export const isSwitch = (type: string): boolean => /^(switch|button)/.test(type) || type === 'reed';

/** 端の名前 → KiCad のピンの名前か番号。 */
type Ends = Readonly<Record<string, string>>;
const IN_ORDER: Ends = { from: '1', to: '2' };
const DIODE: Ends = { from: 'A', to: 'K' };
const BJT: Ends = { collector: 'C', base: 'B', emitter: 'E' };
const FET: Ends = { drain: 'D', gate: 'G', source: 'S' };
const POT: Ends = { from: '1', to: '3', wiper: '2' };
const SUBSTRATE_BJT: Ends = { ...BJT, substrate: 'Substrate' };
/** 制御電源: 出る側の + と −、見る側の + と −。 */
const CONTROL: Ends = { out: 'N+', ref: 'N-', plus: 'C+', minus: 'C-' };

/** 汎用の記号。`_Small` と `_US` は同じ物の別の絵。 */
const GENERIC: Readonly<Record<string, readonly [type: string, ends: Ends, wave?: SourceWave]>> = {
  'Device/R': ['resistor', IN_ORDER],
  'Device/C': ['capacitor', IN_ORDER],
  'Device/C_Polarized': ['ecap', IN_ORDER],
  'Device/L': ['inductor', IN_ORDER],
  'Device/D': ['diode', DIODE],
  'Device/D_Schottky': ['schottky', DIODE],
  'Device/D_Zener': ['zener', DIODE],
  'Device/LED': ['led', DIODE],
  'Device/Battery': ['battery', IN_ORDER],
  'Device/Battery_Cell': ['battery', IN_ORDER],
  'Device/R_Potentiometer': ['potentiometer', POT],
  'Device/Thermistor_NTC': ['thermistor-ntc', IN_ORDER],
  'Switch/SW_Push': ['button', IN_ORDER],
  'Switch/SW_SPST': ['switch', IN_ORDER],
  'Jumper/Jumper_2_Open': ['switch', IN_ORDER],
  'Jumper/SolderJumper_2_Open': ['switch', IN_ORDER],
  // シミュレーション用の記号。電源は 1 番が + (電流源の電流は、中を 1 番から 2 番へ流れる)。
  'Simulation_SPICE/D': ['diode', DIODE],
  'Simulation_SPICE/NPN': ['npn', BJT],
  'Simulation_SPICE/PNP': ['pnp', BJT],
  'Simulation_SPICE/NMOS': ['nmos', FET],
  'Simulation_SPICE/PMOS': ['pmos', FET],
  'Simulation_SPICE/NMOS_Substrate': ['nmos', { ...FET, bulk: 'Bulk' }],
  'Simulation_SPICE/PMOS_Substrate': ['pmos', { ...FET, bulk: 'Bulk' }],
  'Simulation_SPICE/NJFET': ['njfet', FET],
  'Simulation_SPICE/PJFET': ['pjfet', FET],
  'Simulation_SPICE/VDC': ['vsource', IN_ORDER],
  'Simulation_SPICE/IDC': ['isource', IN_ORDER],
  'Simulation_SPICE/VSIN': ['sine', IN_ORDER],
  'Simulation_SPICE/VPULSE': ['square', IN_ORDER],
  'Simulation_SPICE/VPWL': ['vsource', IN_ORDER, 'pwl'],
  'Simulation_SPICE/ISIN': ['isource', IN_ORDER, 'sine'],
  'Simulation_SPICE/IPULSE': ['isource', IN_ORDER, 'square'],
  'Simulation_SPICE/IPWL': ['isource', IN_ORDER, 'pwl'],
  'Simulation_SPICE/NPN_Substrate': ['npn', SUBSTRATE_BJT],
  'Simulation_SPICE/PNP_Substrate': ['pnp', SUBSTRATE_BJT],
  'Simulation_SPICE/ESOURCE': ['vcvs', CONTROL],
  'Simulation_SPICE/GSOURCE': ['vccs', CONTROL],
  'Simulation_SPICE/SWITCH': ['vswitch', CONTROL],
  'Simulation_SPICE/TLINE': ['delay-line', { out: '1', ref: '2', plus: '3', minus: '4' }],
  'Simulation_SPICE/VOLTMETER_DIFF': ['voltage-probe', { out: 'out', plus: '+', minus: '-' }],
  'Simulation_SPICE/Potentiometer': ['potentiometer', POT],
};
/** 計算できる汎用の記号。どのホストでも計算できるように、内蔵 (`kicad-symbols`) に全部入れてある。 */
export const GENERIC_REFS: readonly string[] = Object.keys(GENERIC);
/** `r=` を書けば、抵抗で代用できる記号。 */
const RESISTIVE: readonly string[] = ['Device/Fuse', 'Device/Polyfuse', 'Device/FerriteBead', 'Device/Buzzer', 'Device/Speaker', 'Motor/Motor_DC'];

const plainRef = (ref: string): string => ref.replace(/(_Small|_US)+$/, '');

const NOT_A_DIODE = /TVS|\bESD\b|transient|suppress|varicap|varactor|photo|bidirectional|tunnel|array|dual|bridge|LED|current.?limit|thyristor/i;
const NOT_A_BJT = /darlington|bias|digital|resistor|dual|pair|array|IGBT|photo/i;
const NOT_A_MOSFET = /dual|depletion|JFET|IGBT|array|pair/i;

function diodeType(words: string): string | null {
  if (NOT_A_DIODE.test(words)) return null;
  if (/zener/i.test(words)) return 'zener';
  return /schottky/i.test(words) ? 'schottky' : 'diode';
}

function bjtType(words: string): string | null {
  if (NOT_A_BJT.test(words)) return null;
  const [isNpn, isPnp] = [/\bNPN\b/i.test(words), /\bPNP\b/i.test(words)];
  return isNpn === isPnp ? null : isNpn ? 'npn' : 'pnp';
}

function fetType(words: string): string | null {
  if (NOT_A_MOSFET.test(words) || !/MOS/i.test(words)) return null;
  const [isN, isP] = [/\bN[- ]?(channel|MOS)/i.test(words), /\bP[- ]?(channel|MOS)/i.test(words)];
  return isN === isP ? null : isN ? 'nmos' : 'pmos';
}

/** 型番の記号のライブラリ → 種類の決め方と、ピンの名前。 */
const BY_LIBRARY: Readonly<Record<string, readonly [typeOf: (words: string) => string | null, ends: Ends]>> = {
  Diode: [diodeType, DIODE],
  Transistor_BJT: [bjtType, BJT],
  Transistor_FET: [fetType, FET],
};

/** ピンを当てる。**余ったピンや足りないピンがあれば null** (知らない形の部品)。 */
function pinsOf(unit: KicadUnit, ends: Ends): KicadDevice['pins'] | null {
  const wanted = Object.values(ends);
  const byNumber = wanted.every((one) => /^\d$/.test(one));
  const keysOf = ({ pin, numbers }: KicadUnit['pins'][number]): readonly string[] => (byNumber ? numbers : [pin.name]);
  if (unit.pins.some((placed) => !keysOf(placed).some((key) => wanted.includes(key)))) return null;
  const pins = new Map(Object.entries(ends).map(([end, name]) =>
    [end, { name, anchors: unit.pins.filter((placed) => keysOf(placed).includes(name)).map(({ anchor }) => anchor) }] as const));
  return [...pins.values()].some(({ anchors }) => anchors.length === 0) ? null : pins;
}

/**
 * 1 ピンのテストポイント。測る所の印で、電流が流れない (外しても数は変わらない) ので、断らずに読み飛ばす。
 * ほかのコネクタは断る — 電源をつなぐ口かもしれず、黙って開くと 0 V を答えにしてしまう。
 */
export function isTestPoint(part: PartSpec): boolean {
  if (part.kind !== 'multi-terminal' || part.type !== KICAD || !part.value?.startsWith('Connector/TestPoint')) return false;
  return kicadUnitOf(part.id, part.value)?.pins.length === 1;
}

const known = new WeakMap<KicadUnit, KicadDevice | null>();

/** 計算での姿。KiCad の部品でないか、決めきれなければ null。 */
export function kicadDeviceOf(part: PartSpec): KicadDevice | null {
  if (part.kind !== 'multi-terminal' || part.type !== KICAD) return null;
  const unit = kicadUnitOf(part.id, part.value);
  if (unit === null || unit.symbol.units !== 1) return null;
  const read = known.get(unit);
  const device = read === undefined ? readDevice(unit) : read;
  if (read === undefined) known.set(unit, device);
  // 記号の後ろに書いた値は、記号の名前の型番より先に使う (KiCad の図でも、部品を決めるのは値の欄)。
  return device === null || part.kicadValue === undefined ? device : { ...device, value: part.kicadValue };
}

function readDevice(unit: KicadUnit): KicadDevice | null {
  const [library = '', name = ''] = unit.ref.split('/');
  const plain = plainRef(unit.ref);
  const generic = GENERIC[plain] ?? (RESISTIVE.includes(plain) ? [plain, IN_ORDER] as const : undefined);
  // 古いライブラリの `Device/Q_NPN_BEC` は、型番でなく形の名前なので、値にはしない。
  const drawn: readonly [string, Ends, SourceWave?] | null = generic ?? (library === 'Device' ? deviceTransistor(name, unit) : null);
  const chosen: typeof drawn = drawn ?? byLibrary(library, unit);
  if (chosen === null) return null;
  const [type, ends, wave] = chosen;
  const pins = pinsOf(unit, ends);
  return pins === null ? null : { type, value: drawn === null ? name : null, pins, ...(wave === undefined ? {} : { wave }) };
}

function deviceTransistor(name: string, { symbol }: KicadUnit): readonly [string, Ends] | null {
  const words = `${name.replaceAll('_', ' ')} ${symbol.properties.Description ?? ''}`;
  const [typeOf, ends] = /^Q_(NPN|PNP)/.test(name) ? [bjtType, BJT] as const : /^Q_[NP]MOS/.test(name) ? [fetType, FET] as const : [() => null, BJT] as const;
  const type = typeOf(words);
  return type === null ? null : [type, ends];
}

function byLibrary(library: string, { symbol }: KicadUnit): readonly [string, Ends] | null {
  if (!Object.hasOwn(BY_LIBRARY, library)) return null;
  const [typeOf, ends] = BY_LIBRARY[library] as (typeof BY_LIBRARY)[string];
  const type = typeOf(`${symbol.properties.Description ?? ''} ${symbol.properties['Sim.Device'] ?? ''}`);
  return type === null ? null : [type, ends];
}
