import { lookupBoardPart } from './parts/boards.ts';
import { lookupDiscrete } from './parts/discretes.ts';
import { parseMicrohenries, parseOhms, parsePicofarads, splitValue } from './values.ts';

/**
 * 突き合わせ (`compare.ts`) のうち、**部品の種類と値を知っているから言えること**。
 *
 * ネットリストだけでは、`R1` が抵抗か LED か、`GND8` と `GND23` が同じ物かが分からない。種類が分かれば、
 * 向きの無い部品の逆・同じ基板の別の GND・つまみのピンの呼び名を、当て推量でなく決められる。
 * 値の違いと部品の抜けも、ネットの組には表れない (基板図から部品を消すと、比べる組が減るだけ)。
 *
 * **種類の分からない部品には何も言わない。** 純関数。
 */

/**
 * 部品 1 つ。`type` は図の種類の名前 (`resistor`・`capacitor/electrolytic`・`pico2`)。値の無い部品は `value` が無い。
 * `label` は記号に添えた字 (`l=`)。計器の端 (`CH1`・`W1`) を知るのに使う。
 */
export type ComparedPart = { readonly id: string; readonly type: string; readonly value?: string; readonly label?: string };

/** 値の違う部品と、それぞれの図に書かれた値。 */
export type ValueMismatch = { readonly part: string; readonly base: string; readonly here: string };

/** 名前が違うが、同じ部品と見た物。 */
export type RenamedPart = { readonly base: string; readonly here: string };

export type PartsTable = ReadonlyMap<string, ComparedPart>;

export const headOf = (type: string): string => type.split('/', 1)[0]!;

/** `label: Pico 2` と書いた機器は、そのマイコンボードとして読む (回路図では、使うピンだけの箱で描くことが多い)。 */
function asBoard(part: ComparedPart): ComparedPart {
  if (part.type !== 'device' || part.value === undefined) return part;
  const words = part.value.trim().toLowerCase().split(/[\s-]+/);
  const type = [words.join(''), words.join('-')].find((name) => lookupBoardPart(name) !== null);
  return type === undefined ? part : { ...part, type };
}

/** 同じ ID が 2 度出る部品 (`sheets:` の図) は、先に書いた方で見る。 */
export const partsTable = (parts: readonly ComparedPart[]): PartsTable =>
  new Map([...parts].reverse().map((part) => [part.id, asBoard(part)]));

// ---- 向き

const SYMMETRIC = new Set([
  'resistor', 'resistor-var', 'inductor', 'ferrite-bead', 'capacitor', 'capacitor-var', 'crystal', 'ceramic-resonator', 'fuse', 'lamp',
  'switch', 'switch-nc', 'button', 'button-nc', 'reed', 'photoresistor', 'thermistor', 'thermistor-ntc', 'thermistor-ptc', 'varistor', 'diac',
  'speaker', 'speaker-piezo', 'earphone', 'earphone-crystal', 'short', 'sip2', 'terminal2',
]);
const POLAR_CAPACITOR = /\/(electrolytic|tantalum)$/;

/** 2 本を入れ替えても同じ回路になる部品か。 */
export const isSymmetric = ({ type }: ComparedPart): boolean => SYMMETRIC.has(headOf(type)) && !POLAR_CAPACITOR.test(type);

/** 端の 2 本を入れ替えても同じ部品 (可変抵抗は回す向き、切り替えスイッチは倒す向きになるだけ)。トライアックはゲートが T1 の側なので、入れ替えられない。 */
const END_SWAPS: Readonly<Record<string, readonly [string, string]>> = {
  potentiometer: ['1', '2'], 'slide-switch': ['1', '2'], spdt: ['1', '2'],
};

/** 3 本以上のピンのうち、入れ替えてよい 2 本の組。DIP スイッチは連ごと (`A1` と `B1`)。接点には向きが無い。 */
export function lanesOf({ type }: ComparedPart, pins: ReadonlySet<string>): readonly (readonly [string, string])[] {
  const ends = Object.hasOwn(END_SWAPS, headOf(type)) ? END_SWAPS[headOf(type)] : undefined;
  if (ends !== undefined) return ends.every((pin) => pins.has(pin)) ? [ends] : [];
  if (!headOf(type).startsWith('dip-switch')) return [];
  return [...pins].filter((pin) => /^A\d+$/.test(pin)).map((pin) => [pin, `B${pin.slice(1)}`] as const).filter(([, other]) => pins.has(other));
}

// ---- ピンの呼び名

type Reading = Readonly<Record<string, string>>;

/** 全部のピンが収まる表だけを当てる (`with` のピンがいることも確かめる)。 */
const PIN_READINGS: readonly { readonly type: RegExp; readonly with: string; readonly to: Reading }[] = [
  // 可変抵抗の真ん中のピンは、つまみ。回路図は `1` `wiper` `2`、基板は穴の順。
  { type: /^potentiometer$/, with: '3', to: { 1: '1', 2: 'wiper', W: 'wiper', 3: '2' } },
  { type: /^potentiometer$/, with: 'W', to: { A: '1', W: 'wiper', B: '2' } },
  // 切り替えスイッチの真ん中のピンは、共通。
  { type: /^(slide-switch|spdt)$/, with: '3', to: { 1: '1', 2: 'C', 3: '2' } },
  { type: /^(slide-switch|spdt)$/, with: 'in', to: { in: 'C', 'out 1': '1', 'out 2': '2' } },
  // タクトスイッチの同じ側の 2 本は、中でつながっている。
  { type: /^button(-nc)?$/, with: '1a', to: { '1a': '1', '1b': '1', '2a': '2', '2b': '2' } },
  { type: /^button(-nc)?$/, with: '4', to: { 1: '1', 2: '1', 3: '2', 4: '2' } },
  // トランスは、穴を 1 次・2 次の順に書く。
  { type: /^transformer$/, with: '4', to: { 1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2' } },
  // トライアックの回路図の記号は、ゲートが `2` の側から出る。ゲートのある側が T1。
  { type: /^triac$/, with: 'gate', to: { 1: '1', 2: '2', gate: 'G' } },
  { type: /^triac$/, with: 'MT1', to: { MT2: '1', MT1: '2', G: 'G' } },
  { type: /^triac$/, with: 'T1', to: { T2: '1', T1: '2', G: 'G' } },
  { type: /^thyristor$/, with: 'gate', to: { 1: 'A', 2: 'K', gate: 'G' } },
  // 横置きの SMA は、GND のピンが 2 本ある (胴でつながっている)。
  { type: /^sma$/, with: '3', to: { 1: '1', 2: '2', 3: '2' } },
];

const BOARD_GROUND = /^GND\d+$/;

/** 番号で書いた 3 ピンの部品の、型番で決まるピンの名前 (`LM317` の 1 番は `ADJ`)。 */
function namesByModel({ value }: ComparedPart, pins: ReadonlySet<string>): Reading | null {
  if (value === undefined || pins.size !== 3 || !['1', '2', '3'].every((pin) => pins.has(pin))) return null;
  const names = lookupDiscrete('regulator', value.trim())?.names;
  return names?.length === 3 ? Object.fromEntries(names.map((name, index) => [`${index + 1}`, name])) : null;
}

/** 信号と GND の 2 本の機器を、相手の図の 2 端子の信号源 (`1` `2`) と読む。 */
function signalPins({ type }: ComparedPart, pins: ReadonlySet<string>, mates: ReadonlySet<string> | undefined): Reading | null {
  if (type !== 'device' || pins.size !== 2 || !pins.has('GND') || mates?.size !== 2 || !mates.has('1') || !mates.has('2')) return null;
  return Object.fromEntries([...pins].map((pin) => [pin, pin === 'GND' ? '2' : '1']));
}

/** 種類で決まるピンの読み替え。無ければ null。`mates` は相手の図の同じ部品のピン。 */
export function pinReading(
  part: ComparedPart | undefined, pins: ReadonlySet<string>, mates: ReadonlySet<string> | undefined,
): ((pin: string) => string) | null {
  if (part === undefined) return null;
  const isNumbered = mates === undefined || [...mates].every((pin) => /^\d+$/.test(pin));
  const named = (isNumbered ? null : namesByModel(part, pins)) ?? signalPins(part, pins, mates);
  if (named !== null) return (pin) => named[pin]!;
  const type = headOf(part.type);
  const found = PIN_READINGS.find((one) => one.type.test(type) && pins.has(one.with) && [...pins].every((pin) => Object.hasOwn(one.to, pin)));
  if (found !== undefined) return (pin) => found.to[pin]!;
  // マイコンボードの GND は、どのピンも基板の中で 1 つ。IC の GND1 / GND2 は別の物があるので、ボードだけで見る。
  return lookupBoardPart(type) === null ? null : (pin) => (BOARD_GROUND.test(pin) ? 'GND' : pin);
}

// ---- 値

/** 値の読み方。種類の頭の語で選ぶ。 */
const VALUE_READERS: Readonly<Record<string, (text: string) => number | null>> = {
  resistor: parseOhms, 'resistor-var': parseOhms, potentiometer: parseOhms,
  capacitor: parsePicofarads, 'capacitor-var': parsePicofarads, ecap: parsePicofarads,
  inductor: parseMicrohenries,
};
const SAME_VALUE = 1e-6;
/** 抵抗の小文字の `m`。回路図ではミリ、カラーコードの読みではメガで、どちらのつもりか決まらない。 */
const MILLI_OR_MEGA = /\dm(?:Ω|\d|$)/;
const isUnclear = (type: string, text: string): boolean => VALUE_READERS[type] === parseOhms && MILLI_OR_MEGA.test(text.normalize('NFKC'));

const readValue = ({ type, value }: ComparedPart): number | null => {
  const head = splitValue(value ?? '').head;
  const kind = headOf(type);
  return head === '' || !Object.hasOwn(VALUE_READERS, kind) || isUnclear(kind, head) ? null : VALUE_READERS[kind]!(head);
};

/** 並列にした部品の合わせた値。容量は足し算、抵抗とインダクタンスは逆数の和。 */
const inParallel = (type: string, values: readonly number[]): number =>
  (/^(capacitor|ecap)/.test(type) ? values.reduce((sum, one) => sum + one, 0) : 1 / values.reduce((sum, one) => sum + 1 / one, 0));

const isSameValue = (one: number, other: number): boolean => Math.abs(one - other) <= Math.max(one, other) * SAME_VALUE;

/**
 * 値が違うか。片方でも数として読めなければ、違うとは言わない。`beside` は、この図でその部品と並列の、基準に無い部品。
 * **単体の値が同じなら同じ。** 並列の部品は、値を作るためとは限らない (足しただけのパスコン)。
 */
export function differsInValue(base: ComparedPart, here: ComparedPart, beside: readonly ComparedPart[] = []): boolean {
  const one = readValue(base);
  const own = readValue(here);
  if (one === null || own === null || isSameValue(one, own)) return false;
  const others = beside.filter((part) => familyOf(part) === familyOf(here)).map(readValue).filter((value) => value !== null);
  return others.length === 0 || !isSameValue(one, inParallel(headOf(here.type), [own, ...others]));
}

// ---- 部品の抜けと、名前の違い

const FAMILIES: readonly (readonly [string, RegExp])[] = [
  ['抵抗', /^(resistor(-var)?|potentiometer)$/],
  ['コンデンサー', /^(capacitor(-var)?|ecap)$/],
  ['コイル', /^(inductor|ferrite-bead)$/],
  ['ダイオード', /^(diode|schottky|zener|led|varicap|photodiode)$/],
  ['トランジスター', /^(transistor|npn|pnp|[np]mos(-[a-z]+)?|[np]jfet|phototransistor|dip4|sip4)$/],
  ['水晶', /^(crystal|ceramic-resonator)$/],
  ['スイッチ', /^(switch(-nc)?|button(-nc)?|slide-switch|spdt|dip-switch\d+)$/],
  ['センサー', /^(photoresistor|thermistor(-[np]tc)?)$/],
  ['同軸コネクター', /^sma$/],
  ['トランス', /^transformer(-ct2?)?$/],
  ['リレー', /^relay$/],
  ['IC', /^(ic|ic3|dip\d+|sip\d+|regulator)$/],
];
export const familyOf = ({ type }: ComparedPart): string | null =>
  (lookupBoardPart(headOf(type)) !== null ? 'ボード' : FAMILIES.find(([, pattern]) => pattern.test(headOf(type)))?.[0] ?? null);

/** IC の中の 1 つを描く記号。基板の IC 1 個に何個入るかは分からないので、数は比べない。 */
export const GATE = /^(opamp|and|or|nand|nor|xor|xnor|not|buffer)$/;

/** `U1A` (ゲート 1 個ずつの記号) の、基板の部品の名前。 */
export const packageOf = (id: string): string => id.replace(/(?<=\d)[A-Za-z]$/, '');

/** 基準の図の部品のうち、この図に無い物。**同じ仲間の部品がこの図に余っていれば、名前の違いかもしれないので言わない。** */
export function missingParts(base: PartsTable, here: PartsTable): readonly string[] {
  /** 相手の図に無い部品。`U1` と `U1A` (ゲート 1 個ずつの記号) は、どちらの図が基準でも同じ IC。 */
  const without = (mine: PartsTable, theirs: PartsTable): readonly ComparedPart[] => {
    const packages = new Set([...theirs.keys()].map(packageOf));
    return [...mine.values()].filter(({ id }) => !theirs.has(id) && !theirs.has(packageOf(id)) && !packages.has(id));
  };
  const absent = without(base, here);
  const extra = without(here, base);
  const count = (parts: readonly ComparedPart[], family: string): number => parts.filter((part) => familyOf(part) === family).length;
  const hasChip = [...here.values()].some((part) => familyOf(part) === 'IC');
  const hasGate = extra.some((part) => GATE.test(headOf(part.type)));
  return absent.filter((part) => {
    if (GATE.test(headOf(part.type))) return !hasChip;
    const family = familyOf(part);
    if (family === 'IC' && hasGate) return false;
    return family !== null && count(absent, family) > count(extra, family);
  }).map(({ id }) => id);
}

/** 1 つの図に 1 つなら取り違えようの無い印。マイコンボードの種類か、IC の型番。 */
function markOf(part: ComparedPart): string | null {
  const type = headOf(part.type);
  if (lookupBoardPart(type) !== null) return type;
  return familyOf(part) === 'IC' && part.value !== undefined ? part.value.trim().toUpperCase() : null;
}

/** 名前が違うが、同じ型番の IC・同じ種類のボードが、どちらの図にも 1 つずつしか無い物。 */
export function renamedParts(base: PartsTable, here: PartsTable): readonly RenamedPart[] {
  const single = (parts: PartsTable): ReadonlyMap<string, string> => {
    const marks = [...parts.values()].flatMap((part) => {
      const mark = markOf(part);
      return mark === null ? [] : [[mark, part.id] as const];
    });
    return new Map(marks.filter(([mark]) => marks.filter(([other]) => other === mark).length === 1));
  };
  const others = single(here);
  return [...single(base)].flatMap(([mark, id]) => {
    const other = others.get(mark);
    return other === undefined || other === id || here.has(id) || base.has(other) ? [] : [{ base: id, here: other }];
  });
}
