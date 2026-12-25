/**
 * **ピンの名前と部品の種類から、電圧の見当を付ける。** LED の向き (`polarity.ts`) と電源の短絡の検査が使う。
 * 名前だけでは決まらない物が多い — `-` は電池では − の端、オペアンプでは電流の流れない入力、電圧計では測る端。
 */
export type PolarPart = { readonly id: string; readonly type: string; readonly value?: string };

/**
 * ピンの電圧の見当。`either` は高くも低くもなる物 (IC の出力など)、`wave` は負にも振れるかもしれない信号、
 * `charge` はコンデンサーの先 (直流の道が別にあれば、そちらで決まる)。
 */
export type Level = 'plus' | 'minus' | 'either' | 'wave' | 'charge';

export const PLUS = /^(\+|B\+|(VCC|V)\+|(A|D|P)?V(CC|DD)\d*|VIN|VBUS|VSYS|VBAT|(?!0+V$)\d+V\d*|\+\d+(\.\d+)?V)$/i;
export const GROUND = /^((A|D|P)?GND\d*|VSS|[-−]|B-|IN-|RTN|0V)$/i;
export const NEGATIVE = /^(V-|VCC-|VEE|VNEG|-\d+(\.\d+)?V\d*|[-−]V(O(UT)?|DC)?\d*|VO(UT)?\d?-)$/i;
/** 負の電圧を作る IC の型番と働き、負電圧の回路にしか無いピン。出力のピンの名前からは、負と分からない。 */
export const NEGATIVE_MAKER = new RegExp([
  /(?<![\d.])(79[LM]?\d\d|337|7660|1044)[A-Z]*(?![\d.])|\bMAX(232|660)|\bLT1054|\bTPS6040\d|\bLM(2776|828)/,
  /\b(CAP|CFLY|CP|C\d?)-/,
  /(?<![\w.)])[-−]\d+(\.\d+)?\s?V(?![\w.])|負(の\s?-?\d*\s?V|の?電[圧源])/,
  /negative\b(?! edge)|voltage inverter|\binvert(ing|er)\b.{0,40}(regulator|converter|charge|DC)|\bcuk\b|charge.?pump|switched.?capacitor/,
].map(({ source }) => source).join('|'), 'i');
/** 電流のほとんど流れない、オペアンプの入力。LED を光のセンサーに使うと、ここにつなぐ。 */
export const SENSE = /^V?(IN)?[A-D\d]?(IN)?[A-D\d]?[+-]$/i;
/** 測るだけで、電圧を作らないピン (オシロスコープの入力)。 */
export const PROBE = /^([1-4][+-]|CH?[1-4][+-]?)$/i;
const WAVE = /^(W[12]|AWG\d*|WAVEGEN\d*)$/i;
const LOGIC = /^(GP|GPIO|DIO|IO|D|P[A-D]?)\d+$/i;

/** 電流が両向きに通る 2 ピンの部品。ツェナーなどは逆にも流すので、こちらに入れる。 */
export const BOTH = /^(resistor|inductor|switch|button|reed|fuse|ferrite-bead|lamp|speaker(?!-piezo)|buzzer|motor|short|thermistor|photoresistor|varistor|ammeter|potentiometer|slide-switch|spdt|zener|diac|triac|thyristor)/;
export const ONE_WAY = /^(led|diode|schottky)$/;
/** 主電流の通らない、トランジスターの操作のピン。 */
export const CONTROL = /^(B|G|base|gate)$/i;
export const TRANSISTOR = /^(transistor|npn|pnp|phototransistor|[np]mos|[np]jfet|[np]igbt)/;
export const SOURCE = /^(battery|solar|vsource)$/;
/** 電流をほとんど流さないか、電圧を決めないので、無い物と見る。 */
const IDLE = /^(voltmeter|voltage-probe|detector|photodiode|crystal|varicap|mic|earphone|earphone-crystal|speaker-piezo|antenna|flag)$/;
/** 差動の入力を持つ IC。`IN-` も `-` も、電源の − ではない。機器の `IN-` は電源の − のことが多い。 */
const CHIP = /^(dip|sip|ic)\d*/;
const AMPLIFIER = /^(Amplifier|Comparator)|OPAMP/;

const ABSENT: Omit<PolarPart, 'id'> = { type: '' };

export const levelOfName = (name: string): Level | null =>
  (PLUS.test(name) ? 'plus' : GROUND.test(name) || NEGATIVE.test(name) ? 'minus' : null);

export const isZero = (value: string | undefined): boolean => /^[-+−]?0(\.0+)?\s*V?$/i.test(value ?? '');
export const isNegative = (value: string | undefined): boolean => /^[-−]/.test(value ?? '') && !isZero(value);
/** `5` `5V` のほか、`電池9V` のように言葉を添えた物。交流や波形の言葉があれば、直流とは見ない。 */
const isDc = (value: string | undefined): boolean => /^[+-]?\d+(\.\d+)?\s*m?V?$/i.test(value ?? '')
  || (/\d(\.\d+)?\s*V$/i.test(value ?? '') && /電池|電源|直流|battery|DC/i.test(value ?? '') && !/交流|AC|Hz|sin|p-?p|rms/i.test(value ?? ''));

export const isAmplifierInput = ({ type, value }: PolarPart, pin: string): boolean =>
  (CHIP.test(type) && /^V?(\d?IN|IN[A-D\d]?|[A-D]IN)[+-]$/i.test(pin)) || (type === 'kicad' && AMPLIFIER.test(value ?? '') && /[+-]$/.test(pin) && !/^V/i.test(pin));

/** そのピンが電圧を決めるか。決めない物 (抵抗の端など) は null。 */
export function levelOf(part: PolarPart | undefined, id: string, pin: string): Level | null {
  const { type, value } = part ?? ABSENT;
  if (type === 'vcc') return isNegative(value) || isZero(value) ? 'minus' : 'plus';
  if (type === 'vee' || type === 'ground') return 'minus';
  if (type === 'port') return levelOfName(id) ?? (LOGIC.test(id) ? 'either' : 'wave');
  if (SOURCE.test(type)) return type === 'vsource' && !isDc(value) ? 'wave' : /^[1+]$/.test(pin) ? 'plus' : 'minus';
  if (TRANSISTOR.test(type) || BOTH.test(type) || ONE_WAY.test(type) || IDLE.test(type)) return null;
  if (type === 'opamp') return pin === 'out' ? 'either' : null;
  if (type === 'device' && /^OUT[+-]$/i.test(pin)) return pin.endsWith('+') ? 'plus' : 'minus';
  if (/^(capacitor|ecap)/.test(type)) return 'charge';
  if (/^(transformer|sine|square|triangle|isource|tline)/.test(type)) return 'wave';
  if (PROBE.test(pin) || isAmplifierInput({ id, type, ...(value === undefined ? {} : { value }) }, pin)) return null;
  return WAVE.test(pin) ? 'wave' : levelOfName(pin) ?? 'either';
}
