import { isSafeKicadName, kicadPinNumbers, kicadUnitLetters } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { bundledKicadSymbol, isBundledKicadRef } from 'kicad-symbols';
import { fail, fenceError, ok, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import type { FenceError, Result } from '../types.ts';
import type { Draft, DraftPart } from './draft.ts';
import { netNames, partIds } from './names.ts';
import type { NetNames } from './names.ts';
import { paramsOf, spiceWords, writtenValue } from './readSim.ts';
import { isWritable } from './readValue.ts';
import { spotKey } from './sheet.ts';
import type { LibPin, LibSymbol, Mm, Sheet, SheetSymbol } from './sheet.ts';
import { CELL_MM, sheetOffset, turnOf, turnWords } from './units.ts';
import { wirePaths } from './wirePaths.ts';
import type { SpotPin } from './wirePaths.ts';

/**
 * 図面の中間の形を、フェンスの言葉に直す (52 の docs/215)。**位置・向き・線は KiCad のまま写す。**
 * 写せない物は必ずお知らせで言い、つながりを黙って変えない。
 */
export type DraftOptions = {
  readonly title?: string;
  /** 記号を別の名前で読む。鍵は `ライブラリ:記号` か部品の名前、中身は `ライブラリ/記号`。 */
  readonly aliases?: Readonly<Record<string, string>>;
  /** 2 端子の部品をフェンスの電源として書く (採点の道具だけが使う)。`flip` は 2 番のピンを始めに書く。 */
  readonly sources?: Readonly<Record<string, SourceSpec>>;
};
export type SourceSpec = { readonly type: string; readonly value: string; readonly spice?: string; readonly flip?: boolean };

/** 採点の道具が、KiCad のネットリストと突き合わせるための対応。 */
export type DraftLinks = {
  /** KiCad の名札 → 図での名前。 */
  readonly names: ReadonlyMap<string, string>;
  /** フェンスの電源で書いた部品の、フェンスのピン → KiCad のピン。 */
  readonly numbers: ReadonlyMap<string, Readonly<Record<string, string>>>;
  /** 電源の印の名前 (`#PWR01`)。KiCad のネットリストに部品として出ることがある。 */
  readonly signs: ReadonlySet<string>;
};

export type DraftResult = {
  readonly draft: Draft;
  /** 内蔵に無い (か、内蔵とピンの置き場が違う) 記号。 */
  readonly symbols: Readonly<Record<string, KicadSymbolText>>;
  readonly notices: readonly FenceError[];
  readonly links: DraftLinks;
};

/** 図の左上を寄せる番地。 */
const FIRST_CELL = 3;
/** 電源の印の名前を、値の欄ではなくピンの名前から取る版 (KiCad の `FixLegacyPowerSymbolMismatches`)。 */
const POWER_BY_VALUE_SINCE = 20230221;
const FLAG = 'PWR_FLAG';
/** 図面に置いたピンの合計。ピンの多い記号をたくさん置いた図面で詰まらせない。 */
const MOST_PINS = 50_000;
/** 線の端に書けるピンの番号 (`3` `A1` `~`)。 */
const PIN_NUMBER = /^[^\s"'`#:,{}[\]]+$/;
const isGround = (net: string): boolean => /^(GND|0)$/.test(net);

type PlacedPin = { readonly pin: LibPin; readonly at: Mm; readonly heading: number };

/** 組み立ての途中。1 回の読み取りの中だけで書き足す。 */
type Work = {
  readonly sheet: Sheet;
  readonly options: DraftOptions;
  readonly cellAt: (spot: Mm) => string;
  readonly names: NetNames;
  readonly ids: ReadonlyMap<string, string>;
  readonly parts: DraftPart[];
  readonly notices: FenceError[];
  readonly symbols: Map<string, KicadSymbolText>;
  readonly pins: Map<string, SpotPin[]>;
  /** 場所 → そこにある印の名前 (KiCad の字と、図での名前)。 */
  readonly marks: Map<string, string[]>;
  readonly stems: Set<string>;
  readonly signs: Set<string>;
  readonly numbers: Map<string, Readonly<Record<string, string>>>;
  grounds: number;
};

function put<T>(map: Map<string, T[]>, key: string, value: T): void {
  const here = map.get(key);
  if (here === undefined) map.set(key, [value]);
  else here.push(value);
}
const say = (work: Work, message: string, line: number): void => { work.notices.push(fenceError(message, line)); };
const lastName = (libId: string): string => libId.split(':').at(-1) ?? libId;
const lastPart = (ref: string): string => ref.slice(ref.indexOf('/') + 1);
const BARE = { turn: '', symbol: null, value: null, spice: null } as const;

/** 使っている範囲の左上を寄せて、図面の座標を番地にする。番地に乗らない所は、丸めたことを言う。 */
function cellsOf(sheet: Sheet, notices: FenceError[]): (spot: Mm) => string {
  const spots = [...sheet.wires.flat(), ...sheet.symbols.map(({ at }) => at), ...sheet.labels.map(({ at }) => at)];
  const least = (axis: 0 | 1): number => spots.reduce((min, spot) => Math.min(min, spot[axis]), Infinity);
  const corner: Mm = [least(0), least(1)];
  const unit = 10 ** LIMITS.addressDecimals;
  const cell = (value: number, min: number): number => {
    const exact = (value - min) / CELL_MM + FIRST_CELL;
    const rounded = Math.round(exact * unit) / unit;
    if (Math.abs(rounded - exact) > 2e-4) notices.push(fenceError(`図面の ${value} mm は番地に乗らないので、${rounded} に丸めました`, null));
    return rounded;
  };
  return ([x, y]) => `${cell(x, corner[0])},${cell(y, corner[1])}`;
}

function placedPins(found: LibSymbol, { at, angle, mirror, unit }: SheetSymbol): readonly PlacedPin[] {
  const here = found.pins.filter((pin) => pin.unit === 0 || pin.unit === unit || found.units === 1);
  // 電源の印が使うのは 1 本目だけ。
  return (found.isPower ? here.slice(0, 1) : here).map((pin) => {
    const [dx, dy] = sheetOffset([pin.x, pin.y], angle, mirror);
    const turn = pin.angle * Math.PI / 180;
    const [hx, hy] = sheetOffset([Math.cos(turn), Math.sin(turn)], angle, mirror);
    return { pin, at: [at[0] + dx, at[1] + dy], heading: Math.round(Math.atan2(hy, hx) * 180 / Math.PI) };
  });
}

function addGround(work: Work, at: Mm, net: string): void {
  work.grounds += 1;
  const id = `G${work.grounds}`;
  work.parts.push({ ...BARE, id, reference: id, type: 'ground', at: [work.cellAt(at)] });
  put(work.marks, spotKey(at), net);
}

/** 電源の印 (`GND` `+5V`)。 */
function addPower(work: Work, found: LibSymbol, placed: SheetSymbol, at: Mm): void {
  const net = work.sheet.version < POWER_BY_VALUE_SINCE && found.powerName !== null ? found.powerName : placed.value;
  const key = spotKey(at);
  if ((work.marks.get(key) ?? []).includes(net)) {
    say(work, `電源の印 ${safeToken(net)} が同じ場所に 2 つあるので、1 つだけ書きました`, placed.line);
    return;
  }
  work.stems.add(key);
  if (isGround(net)) {
    addGround(work, at, net);
    return;
  }
  const id = work.names.nameOf(net);
  const volts = /^([+-])(\d+)V$/.exec(net);
  // GND と名の付くほかの印 (`GNDA`) は、グラウンドにすると本物の GND とつながってしまう。
  const type = volts !== null ? (volts[1] === '+' ? 'vcc' : 'vee') : /VEE|VSS/i.test(net) ? 'vee' : /GND/.test(net) ? 'port' : 'vcc';
  // 横に倒した印は横に描く。逆さは書けないので、上向きか下向きのまま。
  const turn = type === 'port' ? '' : /^r(?:90|270)/.exec(turnWords(turnOf(placed.angle, placed.mirror)))?.[0] ?? '';
  work.parts.push({ ...BARE, id, reference: id, type, at: [work.cellAt(at)], turn, value: volts === null ? null : `${volts[2]}V` });
  put(work.marks, key, net);
}

/** フェンスの電源として書く部品。負の直流は、フェンスでは値を正にして向きで表す。 */
function sourceOf({ options }: Work, { reference, libId, value }: SheetSymbol): SourceSpec | null {
  if (options.sources !== undefined && Object.hasOwn(options.sources, reference)) return options.sources[reference] ?? null;
  return libId === 'Simulation_SPICE:VDC' && Number(value) < 0 ? { type: 'vsource', value: String(-Number(value)), flip: true } : null;
}

function addSource(work: Work, { reference }: SheetSymbol, source: SourceSpec, pins: readonly PlacedPin[]): boolean {
  const [first, second] = ['1', '2'].map((number) => pins.find(({ pin }) => pin.number === number)?.at);
  if (first === undefined || second === undefined) return false;
  const ends = source.flip === true ? [second, first] : [first, second];
  work.parts.push({ ...BARE, id: work.ids.get(reference) ?? reference, reference, type: source.type, at: ends.map(work.cellAt), value: source.value, spice: source.spice ?? null });
  work.numbers.set(reference, source.flip === true ? { 1: '2', 2: '1' } : { 1: '1', 2: '2' });
  for (const at of [first, second]) put(work.marks, spotKey(at), reference);
  return true;
}

/** `constructor` のような名前で、受け継いだ物を引かない。 */
const aliasOf = (aliases: Readonly<Record<string, string>>, key: string): string | undefined => (Object.hasOwn(aliases, key) ? aliases[key] : undefined);

const pinTable = (pins: readonly LibPin[]): string => pins.map(({ number, unit, x, y }) => [number, unit, x, y].join(' ')).sort().join('|');

/**
 * 記号の、フェンスでの参照。**描くときは同じ名前なら内蔵の記号が先に使われる**ので、
 * 図面の記号 (古い版の物など) とピンの置き場が違えば、別の名前で渡す。
 */
function targetOf(work: Work, found: LibSymbol, { libId, reference }: SheetSymbol): { readonly wanted: string; readonly target: string } {
  const { aliases = {} } = work.options;
  const [library = '', ...rest] = (aliasOf(aliases, reference) ?? aliasOf(aliases, libId) ?? (libId.includes(':') ? libId : `File:${libId}`)).split(/[:/]/);
  // 参照は手元のファイルの名前にもなる。使えない字のある名前は、読めた記号の名前 (検査済み) に替える。
  const written = rest.join(':');
  const wanted = `${library.replace(/[^\w.+-]/g, '_')}/${isSafeKicadName(written) ? written : found.name}`;
  const own = isBundledKicadRef(wanted) ? bundledKicadSymbol(wanted) : null;
  if (own?.ok === true && pinTable(own.value.pins) === pinTable(found.pins)) return { wanted, target: wanted };
  const base = own === null ? wanted : `File_${wanted}`;
  // 図面の中だけで形を変えた記号は、名前が同じでも別の物。先の物を上書きしない。
  for (let count = 1; ; count += 1) {
    const target = count === 1 ? base : `${base}_${count}`;
    const name = target.slice(target.indexOf('/') + 1);
    const text = found.text.replaceAll(`(symbol "${found.name}`, () => `(symbol "${name}`);
    const known = work.symbols.get(target);
    if (known !== undefined && known.text !== text) continue;
    if (known === undefined) {
      work.symbols.set(target, { text });
      if (own !== null) say(work, `${wanted} は内蔵の記号とピンの置き場が違うので、${target} の名前で写しました`, 1);
    }
    return { wanted, target };
  }
}

function addPart(work: Work, found: LibSymbol, placed: SheetSymbol, pins: readonly PlacedPin[]): void {
  const { reference } = placed;
  const base = work.ids.get(reference) ?? reference;
  if (base !== reference) say(work, `部品の名前 ${safeToken(reference)} は ID に使えないので、${safeToken(base)} にしました`, placed.line);
  const id = found.units > 1 ? `${base}${kicadUnitLetters(placed.unit)}` : base;
  const { wanted, target } = targetOf(work, found, placed);
  const params = paramsOf(placed.fields['Sim.Params']);
  // 値はどのユニットにも添える (無いと、フェンスは記号の名前を型番として出す)。
  const given = writtenValue(wanted, placed, params);
  // 番号を付けて分けた記号 (`R2_2`) は、付けた番号が型番として図に出ないよう、元の名前を添える。
  const plain = target.endsWith(`/${lastPart(wanted)}`) ? null : lastPart(wanted);
  const value = given !== null && isWritable(given) ? given : given === null ? plain : null;
  if (given !== null && value === null) say(work, `${safeToken(reference)} の値 ${safeToken(given)} は、空白や記号があって書けないので省いた`, placed.line);
  work.parts.push({
    id, reference, type: 'kicad', at: [work.cellAt(placed.at)], turn: turnWords(turnOf(placed.angle, placed.mirror)),
    symbol: target, value, spice: spiceWords(wanted, placed, params),
  });
  for (const { pin, at, heading } of pins) {
    const [number] = kicadPinNumbers(pin.number);
    if (!PIN_NUMBER.test(number)) {
      say(work, `部品 ${safeToken(reference)} のピンの番号 ${safeToken(number)} は書けないので、つなぎません`, placed.line);
      continue;
    }
    put(work.pins, spotKey(at), { id, number, at, heading, isOpen: pin.electrical === 'no_connect' });
  }
}

function addSymbol(work: Work, placed: SheetSymbol): void {
  const found = work.sheet.library.get(placed.shape);
  // 電源の印は、記号の絵が読めなくても、つなぐ場所だけ分かればフェンスの電源の印で書ける。
  if (found === undefined || (found.symbol === null && !(found.isPower && found.pins.length > 0))) {
    if (found?.pins.length !== 0) say(work, `部品 ${safeToken(placed.reference)} の記号 ${safeToken(placed.shape)} を読めない: ${found?.error ?? 'ファイルに無い'}`, placed.line);
    return;
  }
  const pins = placedPins(found, placed);
  const name = lastName(placed.libId);
  if (found.isPower || name === FLAG) work.signs.add(placed.reference);
  if (name === FLAG) return;
  const [first] = pins;
  if (first !== undefined && (found.isPower || name === '0' || (placed.reference.startsWith('#') && name === 'GND'))) {
    addPower(work, found, placed, first.at);
    return;
  }
  const source = sourceOf(work, placed);
  if (source === null || !addSource(work, placed, source, pins)) addPart(work, found, placed, pins);
}

/** 名札は `port`。`GND` の名札はグラウンドとつながるので、グラウンドの印にする。 */
function addLabels(work: Work): void {
  for (const { text, at, line } of work.sheet.labels) {
    const name = work.names.nameOf(text);
    const here = work.marks.get(spotKey(at)) ?? [];
    if (text === 'GND' && !here.includes('GND')) addGround(work, at, 'GND');
    else if (here.includes(text) || here.includes(name)) say(work, `端子 ${safeToken(text)} は、同じ名前の印と同じ場所なので省きました`, line);
    else {
      work.parts.push({ ...BARE, id: name, reference: name, type: 'port', at: [work.cellAt(at)] });
      put(work.marks, spotKey(at), name);
    }
  }
}

const unique = (notices: readonly FenceError[]): readonly FenceError[] => [...new Map(notices.map((one) => [`${one.line} ${one.message}`, one])).values()];

/** 「つながない印」(`no_connect`) の乗ったピン。重なったピンは、部品ごとに 1 本だけ書けば足りる。 */
function unusedPins(work: Work): readonly string[] {
  const found = new Set<string>();
  let loose = 0;
  for (const at of work.sheet.noConnects) {
    const pins = work.pins.get(spotKey(at)) ?? [];
    if (pins.length === 0) loose += 1;
    for (const { id, number } of new Map(pins.map((pin) => [pin.id, pin])).values()) found.add(`${id}.${number}`);
  }
  if (loose > 0) say(work, `ピンの上に無い「つながない印」は写しません (${loose} 個)`, 1);
  return [...found];
}

export function toDraft(sheet: Sheet, options: DraftOptions = {}): Result<DraftResult> {
  const count = sheet.symbols.reduce((sum, { shape }) => { const found = sheet.library.get(shape); return sum + (found === undefined || found.isPower ? 1 : found.pins.length); }, 0);
  if (count > MOST_PINS) return fail(`図面のピンが多すぎます (${count} 本。${MOST_PINS} 本まで)`, null);
  const notices: FenceError[] = [];
  const ids = partIds(sheet.symbols);
  const work: Work = {
    sheet, options, cellAt: cellsOf(sheet, notices), ids, names: netNames(sheet.symbols, ids), parts: [], notices, symbols: new Map(),
    pins: new Map(), marks: new Map(), stems: new Set(), signs: new Set(), numbers: new Map(), grounds: 0,
  };
  for (const placed of sheet.symbols) addSymbol(work, placed);
  addLabels(work);
  const paths = wirePaths(sheet, { pins: work.pins, marks: new Set(work.marks.keys()), stems: work.stems, cellAt: work.cellAt });
  if (!paths.ok) return paths;
  const { wires, branches } = paths.value;
  const dropped = sheet.dropped.map(({ what, count, line }) => fenceError(`${what}は写しません (${count} 個)`, line));
  return ok({
    draft: { title: options.title ?? null, parts: work.parts, wires, unused: unusedPins(work), analysis: null, input: null, branches },
    symbols: Object.fromEntries(work.symbols), notices: unique([...notices, ...dropped]),
    links: { names: work.names.table, numbers: work.numbers, signs: work.signs },
  });
}
