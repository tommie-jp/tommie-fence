import { withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { normalizeNewlines } from '../newlines.ts';
import { parseFence } from '../parser/parseFence.ts';
import { partTypeOf, pinPlaces } from '../parts.ts';
import { KICAD } from '../kicadPart.ts';
import { kicadDeviceOf } from '../spice/kicadDevice.ts';
import { cellOf } from '../types.ts';
import type { PartSpec } from '../types.ts';
import { DEFAULT_PITCH, formatAddress } from './address.ts';
import type { Address } from './address.ts';
import { buildCircuit } from './circuit.ts';
import { unusedRefs } from './unused.ts';

/**
 * 図の**見た目の事実** (間の広さ・電源の描き方・升目)。良し悪しは言わない — 言うのは使う側 (fence-mcp の `tips.ts`)。
 *
 * どれも回路としては正しいので、エラーにもお知らせにも出ない。番地を書いた人 (AI) は図を見るまで気づけない。
 */
export type CircuitLooks = {
  readonly pitch: number;
  /** 部品 (記号) の数。 */
  readonly parts: number;
  /** ピンの多い箱 (IC・ボード) のピンの本数。箱そのものが場所を取る分を、間の広さから引くのに使う。 */
  readonly boxPins: readonly number[];
  /** 番地の広がり (cm)。1 列や 1 行に並ぶ図は 1 マスと見る。 */
  readonly width: number;
  readonly height: number;
  /** 作業用の升目 (`grid: on`) を出しているか。 */
  readonly grid: boolean;
  /** 線で引き回す電源 (`battery` と、値が直流の電圧の `vsource`)。 */
  readonly supplies: readonly { readonly id: string; readonly type: string; readonly value: string; readonly plus: string; readonly minus: string }[];
  /** LED の ID (書いた順)。 */
  readonly leds: readonly string[];
  /** 電流が両向きに通る 2 端子の部品 (抵抗・コイル・スイッチなど) の ID。 */
  readonly through: readonly string[];
  /**
   * 全部の部品の種類と値 (書いた順)。電源の記号・端子・機器も入る。電源の記号の値は符号付きの電圧 (`+5V`)。
   * KiCad の記号は、働きが分かれば今まである種類で言う (`Device/LED` → `led`)。`label` は記号に添えた字 (`l=CH1`)。
   */
  readonly kinds: readonly { readonly id: string; readonly type: string; readonly value?: string; readonly label?: string }[];
  /** 使わないと書いてあるピン (`unused:`) の、ネットリストでの呼び名と番号。 */
  readonly unused: readonly string[];
  /** コンデンサーの ID。 */
  readonly capacitors: readonly string[];
};

const SUPPLIES: ReadonlySet<string> = new Set(['battery', 'vsource']);

const THROUGH = /^(resistor|inductor|capacitor|switch|fuse|lamp|thermistor|photoresistor)/;

/** これより多いピンの箱を、大きい箱と見る。 */
const BIG_BOX_PINS = 8;

const pinCountOf = (part: PartSpec): number => {
  const type = part.kind === 'multi-terminal' ? partTypeOf(part) : null;
  return type === null ? 0 : pinPlaces(type).length;
};

const cellsOfPart = (part: PartSpec): readonly Address[] => (part.kind === 'two-terminal' ? [part.from, part.to] : [part.at]);

const spanOf = (values: readonly number[]): number => Math.max(1, Math.max(...values) - Math.min(...values));

/** 計算はできないが、名前で働きの分かる KiCad の記号。 */
const KICAD_KINDS: readonly (readonly [RegExp, string])[] = [
  [/^Device\/D_Photo/, 'photodiode'],
  [/^Device\/L(_|$)/, 'inductor'],
  [/^(Device\/(Polyf|F)use|Fuse\/)/, 'fuse'],
  [/^Device\/FerriteBead/, 'ferrite-bead'],
  [/^Device\/Speaker_Crystal/, 'speaker-piezo'],
  [/^Device\/(Buzzer|Speaker)/, 'speaker'],
  [/^Device\/Lamp/, 'lamp'],
  [/^(Motor\/|Device\/ElectromagneticActor)/, 'motor'],
  [/^Relay\//, 'relay'],
  [/^(Transformer\/|Device\/Transformer)/, 'transformer'],
  [/^Device\/Ammeter/, 'ammeter'],
  [/^Device\/(Voltmeter|Galvanometer|Oscilloscope|FrequencyCounter|Ohmmeter)/, 'voltmeter'],
  [/^Device\/Solar_Cell/, 'solar'],
  [/^Device\/Microphone/, 'mic'],
  [/^Device\/Earphone/, 'earphone'],
  [/^Device\/Crystal/, 'crystal'],
  [/^power\/(GND|Earth|VSS)/, 'ground'],
  [/^power\/(-|VEE)/, 'vee'],
  [/^power\/(\+|HT$|V(AA|BUS|CC|DD|DC|D$|MEM|PP|S$))/, 'vcc'],
  // 交流の端子は、負にも振れる。
  [/^power\/(AC$|LINE$|NEUT$|VAC$|PRI_)/, 'sine'],
  // `PWR_FLAG` は検査のための印で、電圧を決めない。残りも、名前だけでは電圧が分からない。
  [/^power\//, 'flag'],
];

function kindOf(part: PartSpec): string {
  if (part.type !== KICAD) return part.type;
  const known = kicadDeviceOf(part)?.type;
  if (known !== undefined && !known.includes('/')) return known;
  const ref = part.kind === 'multi-terminal' ? part.value ?? '' : '';
  return KICAD_KINDS.find(([names]) => names.test(ref))?.[1] ?? part.type;
}

/** 部品が 1 つも読めなければ null。 */
export function looksOfCircuit(input: string, cards?: CardTable): CircuitLooks | null {
  return withCards(cards, () => {
    const { doc } = parseFence(normalizeNewlines(input));
    const { circuit } = buildCircuit(doc);
    if (circuit.parts.length === 0) return null;
    const cells = [
      ...circuit.parts.flatMap(cellsOfPart),
      ...circuit.wires.flatMap(({ from, to }) => [cellOf(from), cellOf(to)]).filter((cell) => cell !== null),
    ];
    const pitch = doc.style.pitch ?? DEFAULT_PITCH;
    return {
      pitch,
      parts: circuit.parts.length,
      boxPins: circuit.parts.map((part) => pinCountOf(part)).filter((count) => count > BIG_BOX_PINS),
      width: spanOf(cells.map(({ col }) => col)) * pitch,
      height: spanOf(cells.map(({ row }) => row)) * pitch,
      grid: doc.style.grid === true,
      supplies: circuit.parts.flatMap((part) => (part.kind === 'two-terminal' && SUPPLIES.has(part.type)
        ? [{ id: part.id, type: part.type, value: part.value ?? '', plus: formatAddress(part.from), minus: formatAddress(part.to) }]
        : [])),
      through: circuit.parts.filter(({ kind, type }) => kind === 'two-terminal' && THROUGH.test(type)).map(({ id }) => id),
      kinds: circuit.parts.map((part) => {
        // KiCad の記号の `value` は記号の名前なので、後ろに書いた値 (`Device/R 330`) があればそちら。
        const value = part.kind === 'one-terminal' ? part.supply : (part.kind === 'multi-terminal' ? part.kicadValue : undefined) ?? part.value;
        const label = part.kind === 'two-terminal' ? part.label : null;
        return { id: part.id, type: kindOf(part), ...(value == null ? {} : { value }), ...(label == null ? {} : { label }) };
      }),
      unused: unusedRefs(circuit),
      capacitors: circuit.parts.filter(({ type }) => type.startsWith('capacitor')).map(({ id }) => id),
      leds: circuit.parts.filter(({ type }) => type === 'led').map(({ id }) => id),
    };
  });
}
