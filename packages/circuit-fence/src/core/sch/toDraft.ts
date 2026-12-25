import { isSafeKicadName, kicadUnitLetters } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { bundledKicadSymbol, isBundledKicadRef } from 'kicad-symbols';
import { fail, fenceError, ok, safeToken } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import type { FenceError, Result } from '../types.ts';
import type { Draft, DraftPart } from './draft.ts';
import { distinctSymbols, netNames, partIds } from './names.ts';
import type { NetNames } from './names.ts';
import { isOverruled, paramsOf, spiceWords, writtenValue } from './readSim.ts';
import { kicadPinWords } from '../kicadPart.ts';
import { isKicadValue } from '../kicadValue.ts';
import { isWritable } from './readValue.ts';
import { netText, spotKey } from './sheet.ts';
import type { LibPin, LibSymbol, Mm, Sheet, SheetSymbol } from './sheet.ts';
import { confirmDraft, refusedValues } from './confirm.ts';
import { withoutFlagStubs } from './flags.ts';
import { FLAG, isOn, placedPins, powerNetOf } from './placed.ts';
import type { PlacedPin } from './placed.ts';
import { sheetNets } from './sheetNets.ts';
import { gridOf, turnOf, turnWords } from './units.ts';
import { TOO_CUT, isTooCut, wirePaths } from './wirePaths.ts';
import type { SpotPin } from './wirePaths.ts';

/**
 * 図面の中間の形を、フェンスの言葉に直す (52 の docs/215)。**位置・向き・線は KiCad のまま写す。**
 * 写せない物は必ずお知らせで言い、つながりを黙って変えない。
 */
export type DraftOptions = {
  readonly title?: string;
  /** 写す先に、同じ参照で中身の違う記号がもうあるか。あれば番号を付けて分ける (先の記号で描いてしまわないように)。 */
  readonly isTaken?: (ref: string, text: string) => boolean;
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

/** お知らせ 1 件に並べるピンの数。 */
const MOST_NAMED = 60;
/** 図の左上を寄せる番地。 */
const FIRST_CELL = 3;
/** 図面に置いたピンの合計。ピンの多い記号をたくさん置いた図面で詰まらせない。 */
const MOST_PINS = 50_000;
/** 同じ記号が同じ場所に重なっているときに、右下へずらす番地。 */
const APART = 0.25;
const isGround = (net: string): boolean => /^(GND|0)$/.test(net);

/** 線の途中にあり、丸も、線の端も、ほかのピンや名札も無い所。 */
function adriftIn(sheet: Sheet): (spot: Mm) => boolean {
  const counts = new Map<string, number>();
  const pins = sheet.symbols.flatMap((symbol) => { const found = sheet.library.get(symbol.shape); return found === undefined ? [] : placedPins(found, symbol).map(({ at }) => at); });
  for (const at of pins) counts.set(spotKey(at), (counts.get(spotKey(at)) ?? 0) + 1);
  const held = new Set([...sheet.wires.flat(), ...sheet.junctions, ...sheet.labels.map(({ at }) => at)].map(spotKey));
  return (spot) => !held.has(spotKey(spot)) && (counts.get(spotKey(spot)) ?? 0) <= 1 && sheet.wires.some((wire) => isOn(wire, spot));
}

/** 組み立ての途中。1 回の読み取りの中だけで書き足す。 */
type Work = {
  readonly sheet: Sheet;
  readonly options: DraftOptions;
  readonly cellAt: (spot: Mm) => string;
  /** 1 マスの長さ (mm)。 */
  readonly cellMm: number;
  /** 線の途中に乗っているだけで、何にもつながらない所か。 */
  readonly isAdrift: (spot: Mm) => boolean;
  readonly names: NetNames;
  readonly ids: ReadonlyMap<string, string>;
  readonly symbolIds: ReadonlySet<string>;
  readonly parts: DraftPart[];
  /** 記号の置いてある番地と、同じ番地に次に置くときのずらす数。 */
  readonly taken: Map<string, number>;
  readonly notices: FenceError[];
  readonly symbols: Map<string, KicadSymbolText>;
  readonly pins: Map<string, SpotPin[]>;
  /** 場所 → そこにある印の名前 (KiCad の字と、図での名前)。 */
  readonly marks: Map<string, string[]>;
  readonly stems: Set<string>;
  readonly signs: Set<string>;
  readonly numbers: Map<string, Readonly<Record<string, string>>>;
  /** つながりを確かめる端。 */
  readonly ends: { readonly part: number; readonly pin: string | null; readonly at: Mm; readonly isHidden: boolean; readonly isOpen: boolean }[];
  grounds: number;
};

function put<T>(map: Map<string, T[]>, key: string, value: T): void {
  const here = map.get(key);
  if (here === undefined) map.set(key, [value]);
  else here.push(value);
}
const say = (work: Work, message: string, line: number): void => { work.notices.push(fenceError(message, line)); };
const listed = (pins: readonly string[]): string => `${pins.slice(0, MOST_NAMED).map(safeToken).join(' ')}${pins.length > MOST_NAMED ? ` ほか ${pins.length - MOST_NAMED} 本` : ''}`;
/** 人が次に開くファイルの名前。途中で切ると探せないので、`safeToken` より長く残す。図面の中の字なので、括って、リンクになる字を落とす。 */
const FILE_LENGTH = 120;
const fileWords = (file: string): string => `「${file.replace(/[<>"`[\]「」\p{C}]+/gu, ' ').slice(0, FILE_LENGTH)}」`;
const lastName = (libId: string): string => libId.split(':').at(-1) ?? libId;
const lastPart = (ref: string): string => ref.slice(ref.indexOf('/') + 1);
const BARE = { turn: '', symbol: null, value: null, spice: null } as const;

/** 使っている範囲の左上を寄せて、図面の座標を番地にする。番地に乗らない所は、0.3 µm までのずれで丸める。 */
function cellsOf(sheet: Sheet): { readonly pitch: number; readonly cellMm: number; readonly cellAt: (spot: Mm) => string } {
  const spots = [...sheet.wires.flat(), ...sheet.symbols.map(({ at }) => at), ...sheet.labels.map(({ at }) => at)];
  const least = (axis: 0 | 1): number => spots.reduce((min, spot) => Math.min(min, spot[axis]), Infinity);
  const most = (axis: 0 | 1): number => spots.reduce((max, spot) => Math.max(max, spot[axis]), -Infinity);
  const corner: Mm = [least(0), least(1)];
  const { cellMm, pitch } = gridOf(Math.max(most(0) - corner[0], most(1) - corner[1]), LIMITS.columns - FIRST_CELL);
  const unit = 10 ** LIMITS.addressDecimals;
  const cell = (value: number, min: number): number => Math.round(((value - min) / cellMm + FIRST_CELL) * unit) / unit;
  return { pitch, cellMm, cellAt: ([x, y]) => `${cell(x, corner[0])},${cell(y, corner[1])}` };
}

/** 印と名札は、書いた部品と場所を控える。 */
const addEnd = (work: Work, at: Mm): void => { work.ends.push({ part: work.parts.length - 1, pin: null, at, isHidden: false, isOpen: false }); };

function addGround(work: Work, at: Mm, net: string): void {
  const isTaken = (id: string): boolean => work.symbolIds.has(id);
  do work.grounds += 1; while (isTaken(`G${work.grounds}`));
  const id = `G${work.grounds}`;
  work.parts.push({ ...BARE, id, reference: id, type: 'ground', at: [work.cellAt(at)] });
  addEnd(work, at);
  put(work.marks, spotKey(at), net);
}

/** 電源の印 (`GND` `+5V`)。 */
function addPower(work: Work, found: LibSymbol, placed: SheetSymbol, at: Mm): void {
  const net = found.isPower ? powerNetOf(work.sheet, found, placed) : netText(placed.value);
  if (net === null) {
    say(work, `電源の印 ${safeToken(placed.value)} は、ピンの種類が電源の入力でなく、KiCad では名前でつながらないので写しません`, placed.line);
    return;
  }
  const key = spotKey(at);
  if ((work.marks.get(key) ?? []).includes(net)) {
    say(work, `電源の印 ${safeToken(net)} が同じ場所に 2 つあるので、1 つだけ書きました`, placed.line);
    return;
  }
  // フェンスでは、線の途中に置いた印は線につながる。KiCad ではつながらないので、写すと別の回路になる。
  if (work.isAdrift(at)) {
    say(work, `電源の印 ${safeToken(net)} は、線の途中に置いてあるだけで、KiCad ではどこにもつながっていないので写しません`, placed.line);
    return;
  }
  if (isGround(net)) {
    // グラウンドは名前だけの端子にできないので、先に置いた印のほうを端子にする。
    const here = work.cellAt(at);
    const before = work.parts.findIndex(({ type, at: [cell] }) => (type === 'vcc' || type === 'vee') && cell === here);
    const sign = work.parts[before];
    if (sign !== undefined) work.parts[before] = { ...BARE, id: sign.id, reference: sign.reference, type: 'port', at: sign.at };
    work.stems.add(key);
    addGround(work, at, net);
    return;
  }
  const id = work.names.nameOf(net);
  const volts = /^([+-])(\d+(?:\.\d+)?)V$/.exec(net);
  // GND と名の付くほかの印 (`GNDA`) は、グラウンドにすると本物の GND とつながってしまう。
  // 印を 2 つ同じ場所に置くことはできない。2 つめは名前だけの端子にする (つながりは同じ)。
  if (work.stems.has(key)) {
    addTerminal(work, net, at);
    return;
  }
  const type = volts !== null ? (volts[1] === '+' ? 'vcc' : 'vee') : /VEE|VSS/i.test(net) ? 'vee' : /GND/.test(net) ? 'port' : 'vcc';
  work.stems.add(key);
  // 横に倒した印は横に描く。逆さは書けないので、上向きか下向きのまま。
  const turn = type === 'port' ? '' : /^r(?:90|270)/.exec(turnWords(turnOf(placed.angle, placed.mirror)))?.[0] ?? '';
  work.parts.push({ ...BARE, id, reference: id, type, at: [work.cellAt(at)], turn, value: volts === null ? null : `${volts[2]}V` });
  addEnd(work, at);
  put(work.marks, key, net);
}

/** フェンスの電源として書く部品 (採点の道具が名指しした物だけ)。 */
const sourceOf = ({ options }: Work, { reference }: SheetSymbol): SourceSpec | null =>
  (options.sources !== undefined && Object.hasOwn(options.sources, reference) ? options.sources[reference] ?? null : null);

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

const pinKey = ({ number, unit, x, y }: Pick<LibPin, 'number' | 'unit' | 'x' | 'y'>): string => [number, unit, x, y].join(' ');
/** ピン → フェンスで指す綴り。 */
const pinWords = ({ symbol, units }: LibSymbol, unit: number): ReadonlyMap<string, string | null> =>
  new Map(symbol === null ? [] : [...kicadPinWords(symbol, units === 1 ? 1 : unit)].map(([pin, word]) => [pinKey(pin), word]));

const pinTable = (pins: readonly Pick<LibPin, 'number' | 'unit' | 'x' | 'y'>[]): string => pins.map(pinKey).sort().join('|');

/**
 * 記号の、フェンスでの参照。**描くときは同じ名前なら内蔵の記号が先に使われる**ので、
 * 図面の記号 (古い版の物など) とピンの置き場が違えば、別の名前で渡す。
 */
function targetOf(work: Work, found: LibSymbol, { libId, reference }: SheetSymbol): { readonly wanted: string; readonly target: string } {
  const { aliases = {} } = work.options;
  const [library = '', ...rest] = (aliasOf(aliases, reference) ?? aliasOf(aliases, libId) ?? (libId.includes(':') ? libId : `File:${libId}`)).split(/[:/]/);
  // 参照は手元のファイルの名前にもなる。使えない字のある名前は、読めた記号の名前 (検査済み) に替える。
  const written = rest.join(':');
  const isRenamed = !isSafeKicadName(written);
  const wanted = `${library.replace(/[^\w.+-]/g, '_')}/${isRenamed ? found.name : written}`;
  const own = isBundledKicadRef(wanted) ? bundledKicadSymbol(wanted) : null;
  // 名前を直した記号は、直した名前がたまたま内蔵と同じでも別の物 (ピンの働きが違うことがある)。
  if (!isRenamed && own?.ok === true && pinTable(own.value.pins) === pinTable(found.pins)) return { wanted, target: wanted };
  const base = own === null ? wanted : `File_${wanted}`;
  let isCrowded = false;
  // 図面の中だけで形を変えた記号は、名前が同じでも別の物。先の物を上書きしない。
  for (let count = 1; ; count += 1) {
    const target = count === 1 ? base : `${base}_${count}`;
    const name = target.slice(target.indexOf('/') + 1);
    const text = found.text.replaceAll(`(symbol "${found.name}`, () => `(symbol "${name}`);
    const known = work.symbols.get(target);
    if (known !== undefined && known.text !== text) continue;
    // 参照は手元のファイルの名前になる。大文字と小文字を分けないディスクで、別の記号と重ならないようにする。
    if (known === undefined && [...work.symbols.keys()].some((key) => key.toLowerCase() === target.toLowerCase())) continue;
    if (known === undefined && work.options.isTaken?.(target, text) === true) {
      isCrowded = true;
      continue;
    }
    if (known === undefined) {
      work.symbols.set(target, { text });
      if (isCrowded) say(work, `記号の置き場に、中身の違う同じ名前の記号 ${base} があるので、${target} の名前で写しました`, 1);
      if (own !== null) say(work, `${wanted} は内蔵の記号と${isRenamed ? '名前が重なる' : 'ピンの置き場が違う'}ので、${target} の名前で写しました`, 1);
    }
    return { wanted, target };
  }
}

/** 置く番地。同じ記号が同じ場所にもうあれば、見えるようにずらす。線はピンの名前で引くので、つながりは変わらない。 */
function clearSpot(work: Work, target: string, { at: [x, y], reference, line }: SheetSymbol): string {
  const step = APART * work.cellMm;
  const keyAt = (count: number): string => `${target} ${work.cellAt([x + count * step, y + count * step])}`;
  const first = keyAt(0);
  let count = work.taken.get(first) ?? 0;
  while (work.taken.has(keyAt(count))) count += 1;
  work.taken.set(keyAt(count), 1);
  work.taken.set(first, count + 1);
  if (count > 0) say(work, `部品 ${safeToken(reference)} は、同じ記号と同じ場所に重なっているので、${count * APART} マス右下にずらしました`, line);
  return work.cellAt([x + count * step, y + count * step]);
}

function addPart(work: Work, found: LibSymbol, placed: SheetSymbol, pins: readonly PlacedPin[]): void {
  const { reference } = placed;
  const base = work.ids.get(reference) ?? reference;
  if (base !== reference) say(work, `部品の名前 ${safeToken(reference)} は ID に使えないので、${safeToken(base)} にしました`, placed.line);
  const id = found.units > 1 ? `${base}${kicadUnitLetters(placed.unit)}` : base;
  const { wanted, target } = targetOf(work, found, placed);
  const written = placed.shape.slice(placed.shape.indexOf(':') + 1);
  if (written !== found.name) say(work, `記号の名前 ${safeToken(written)} は参照に使えないので、${safeToken(found.name)} にしました`, 1);
  if (found.madeNumbers.length > 0) {
    say(work, `記号 ${safeToken(found.name)} の番号の無いピンに、仮の番号 ${listed(found.madeNumbers)} を付けました`, 1);
    work.numbers.set(reference, Object.fromEntries(found.madeNumbers.map((number) => [number, ''])));
  }
  const params = paramsOf(placed.fields['Sim.Params']);
  // 値はどのユニットにも添える (無いと、フェンスは記号の名前を型番として出す)。
  const given = writtenValue(wanted, placed, params);
  // 番号を付けて分けた記号 (`R2_2`) は、付けた番号が型番として図に出ないよう、元の名前を添える。
  const plain = target.endsWith(`/${lastPart(wanted)}`) ? null : lastPart(wanted);
  const value = given === null ? plain : isWritable(given) && isKicadValue(id, wanted, given) ? given : null;
  if (given !== null && value === null) say(work, `${safeToken(reference)} の値 ${safeToken(given)} は、この記号の値として書けないので省いた`, placed.line);
  if (/\sic=/.test(placed.value)) say(work, `${safeToken(reference)} の初めの電圧・電流 (ic=) は写しません`, placed.line);
  if (value !== null && isOverruled(wanted, placed, value)) say(work, `${safeToken(reference)} は、値の欄が ${safeToken(placed.value)}、計算の欄が ${safeToken(value)} なので、計算の欄のほうを書きました`, placed.line);
  work.parts.push({
    id, reference, type: 'kicad', at: [clearSpot(work, target, placed)], turn: turnWords(turnOf(placed.angle, placed.mirror)),
    symbol: target, value, spice: spiceWords(wanted, placed, params),
  });
  const words = pinWords(found, placed.unit);
  for (const { pin, at, heading } of pins) {
    const number = words.get(pinKey(pin)) ?? null;
    if (number === null) {
      say(work, `部品 ${safeToken(reference)} のピン ${safeToken(pin.number)} は、番号でも名前でも指せないので、つなぎません`, placed.line);
      continue;
    }
    work.ends.push({ part: work.parts.length - 1, pin: number, at, isHidden: pin.hiddenNet !== null, isOpen: pin.electrical === 'no_connect' });
    put(work.pins, spotKey(at), { id, number, at, heading, isOpen: pin.electrical === 'no_connect' });
  }
}

function addSymbol(work: Work, placed: SheetSymbol): void {
  const found = work.sheet.library.get(placed.shape);
  // 電源の印は、記号の絵が読めなくても、つなぐ場所だけ分かればフェンスの電源の印で書ける。
  if (found === undefined || (found.symbol === null && !(found.isPower && found.pins.length > 0))) {
    if (found?.pins.length === 0) say(work, `部品 ${safeToken(placed.reference)} はピンが無いので写しません`, placed.line);
    else say(work, `部品 ${safeToken(placed.reference)} の記号 ${safeToken(placed.shape)} を読めない: ${found?.error ?? 'ファイルに無い'}`, placed.line);
    return;
  }
  if (placed.isAlternate) say(work, `部品 ${safeToken(placed.reference)} はもう 1 つの形 (De Morgan) で置いてありますが、ふつうの形で写します。つながりを確かめてください`, placed.line);
  const pins = placedPins(found, placed);
  const name = lastName(placed.libId);
  if (found.isPower || name === FLAG) work.signs.add(placed.reference);
  if (name === FLAG || (found.name.startsWith(FLAG) && powerNetOf(work.sheet, found, placed) === null)) return;
  const [first] = pins;
  if (first !== undefined && (found.isPower || name === '0' || (placed.reference.startsWith('#') && name === 'GND'))) {
    addPower(work, found, placed, first.at);
    return;
  }
  const source = sourceOf(work, placed);
  if (source === null || !addSource(work, placed, source, pins)) addPart(work, found, placed, pins);
}

/** ネットの名前だけの端子。 */
function addTerminal(work: Work, net: string, at: Mm): void {
  if (isGround(net)) {
    addGround(work, at, net);
    return;
  }
  const name = work.names.nameOf(net);
  work.parts.push({ ...BARE, id: name, reference: name, type: 'port', at: [work.cellAt(at)] });
  addEnd(work, at);
  put(work.marks, spotKey(at), name);
}

/** 名札は `port`。`GND` の名札はグラウンドとつながるので、グラウンドの印にする。 */
function addLabels(work: Work): void {
  for (const { text, at, line } of work.sheet.labels) {
    const name = work.names.nameOf(text);
    const here = work.marks.get(spotKey(at)) ?? [];
    if (here.includes(text) || here.includes(name)) say(work, `端子 ${safeToken(text)} は、同じ名前の印と同じ場所なので省きました`, line);
    else addTerminal(work, text, at);
  }
}

/**
 * 隠れた電源のピンが名前でつなぐ分。線の来ているピンは、KiCad では 2 つのネットを 1 つにするので、同じ名前の端子を添える。
 * 線の無いピンは、図では見えずつながらないので、KiCad でつながることだけを言う。
 */
function joinHidden(work: Work): void {
  const { rootOf, rootOfName, hasName, isTouched } = sheetNets(work.sheet, { hasHidden: false });
  const wired = new Map<string, Map<string, Mm>>();
  const loose = new Map<string, string[]>();
  for (const placed of work.sheet.symbols) {
    const found = work.sheet.library.get(placed.shape);
    if (found === undefined || found.isPower || found.symbol === null) continue;
    for (const { pin, at } of placedPins(found, placed)) {
      if (pin.hiddenNet === null) continue;
      if (!isTouched(at)) put(loose, pin.hiddenNet, `${placed.reference}.${pin.number}`);
      else {
        const spots = wired.get(pin.hiddenNet) ?? new Map<string, Mm>();
        if (!spots.has(rootOf(at))) spots.set(rootOf(at), at);
        wired.set(pin.hiddenNet, spots);
      }
    }
  }
  for (const [net, spots] of wired) {
    if (!hasName(net) && spots.size < 2) continue;
    for (const [root, at] of spots) if (root !== rootOfName(net)) addTerminal(work, net, at);
  }
  for (const [net, pins] of loose) {
    if (hasName(net) || wired.has(net) || pins.length > 1 || (isGround(net) && work.grounds > 0)) say(work, `隠れた電源のピン ${listed(pins)} は、KiCad では名前でネット ${safeToken(net)} につながります。図ではつなぎません`, 1);
  }
}

/** お知らせに並べる、子のシートのファイルの数。 */
const MAX_FILES = 10;

const unique = (notices: readonly FenceError[]): readonly FenceError[] => [...new Map(notices.map((one) => [`${one.line} ${one.message}`, one])).values()];

/** 「つながない印」(`no_connect`) の乗ったピン。重なったピンは、部品ごとに 1 本だけ書けば足りる。 */
function unusedPins(work: Work): readonly string[] {
  const found = new Set<string>();
  let loose = 0;
  for (const at of new Map(work.sheet.noConnects.map((spot) => [spotKey(spot), spot])).values()) {
    const pins = work.pins.get(spotKey(at)) ?? [];
    if (pins.length === 0) loose += 1;
    for (const { id, number } of new Map(pins.map((pin) => [pin.id, pin])).values()) found.add(`${id}.${number}`);
  }
  if (loose > 0) say(work, `ピンの上に無い「つながない印」は写しません (${loose} 個)`, 1);
  return [...found];
}

export function toDraft(given: Sheet, options: DraftOptions = {}): Result<DraftResult> {
  const { symbols, origins } = distinctSymbols(given.symbols);
  const whole: Sheet = { ...given, symbols };
  const count = whole.symbols.reduce((sum, { shape }) => { const found = whole.library.get(shape); return sum + (found === undefined || found.isPower ? 1 : found.pins.length); }, 0);
  if (count > MOST_PINS) return fail(`図面のピンが多すぎます (${count} 本。${MOST_PINS} 本まで)`, null);
  const sheet = withoutFlagStubs(whole);
  if (isTooCut(sheet)) return fail(TOO_CUT, null);
  const notices: FenceError[] = [];
  const ids = partIds(sheet.symbols, ({ shape }) => (sheet.library.get(shape)?.units ?? 1) > 1);
  const { pitch, cellMm, cellAt } = cellsOf(sheet);
  const work: Work = {
    sheet, options, cellAt, cellMm, isAdrift: adriftIn(sheet), ids, names: netNames(sheet.symbols, ids), symbolIds: new Set(ids.values()), parts: [], taken: new Map(), notices, symbols: new Map(),
    pins: new Map(), marks: new Map(), stems: new Set(), signs: new Set(), numbers: new Map(), ends: [], grounds: 0,
  };
  for (const [name, origin] of origins) say(work, `部品 ${safeToken(origin)} が 2 つ以上あるので、${safeToken(name)} と分けました`, sheet.symbols.find(({ reference }) => reference === name)?.line ?? 1);
  for (const [from, to] of sheet.renamed) say(work, `名札 ${safeToken(from)} は、バスの中で ${safeToken(to)} とつながっているので、${safeToken(to)} と書きました`, 1);
  for (const { text, line } of sheet.unread) say(work, `バスの名札 ${safeToken(text)} の中の線を読めないので、バスでつながる分を写せません。つながりを確かめてください`, line);
  if (sheet !== whole) say(work, `電源の旗 (${FLAG}) と、旗だけにつながる線・名札は写しません`, 1);
  for (const placed of sheet.symbols) addSymbol(work, placed);
  addLabels(work);
  joinHidden(work);
  const off = [...new Set(sheet.symbols.filter(({ isOnBoard, shape }) => !isOnBoard && sheet.library.get(shape)?.isPower !== true).map(({ reference }) => reference))];
  if (off.length > 0) say(work, `基板に載せない部品 ${off.slice(0, MOST_NAMED).map(safeToken).join(' ')} も描きます (その印は写しません。KiCad のネットリストには出ない部品です)`, 1);
  const paths = wirePaths(sheet, { pins: work.pins, marks: new Set(work.marks.keys()), stems: work.stems, cellAt: work.cellAt });
  if (!paths.ok) return paths;
  const { wires, branches } = paths.value;
  const dropped = sheet.dropped.map(({ what, count, line, files = [] }) => fenceError(
    `${what}は写しません (${count} 個)${files.length === 0 ? '' : `。別のファイルなので、1 つずつ読みます: ${files.slice(0, MAX_FILES).map(fileWords).join('')}${files.length > MAX_FILES ? ` ほか ${files.length - MAX_FILES} 個` : ''}`}`, line));
  const named = work.parts.map((part) => ({ ...part, reference: origins.get(part.reference) ?? part.reference }));
  const written: Draft = { title: options.title ?? null, pitch, parts: named, wires, unused: unusedPins(work), analysis: null, input: null, branches };
  const refused = refusedValues(written, Object.fromEntries(work.symbols));
  for (const { reference, value } of named.filter((_, index) => refused.has(index))) say(work, `${safeToken(reference)} の値 ${safeToken(value ?? '')} は、フェンスの値として書けないので省いた`, 1);
  const draft: Draft = { ...written, parts: named.map((part, index) => (refused.has(index) ? { ...part, value: null } : part)) };
  const { rootOf, isTouched } = sheetNets(sheet);
  // 線の無い隠れた電源のピンは、もう言ってある。「つながない」と決めた端子は、線が来ていても、重ねてあってもつながない。
  const ends = work.ends.filter(({ at, isHidden }) => !isHidden || isTouched(at)).map(({ part, pin, at, isOpen }) => ({ part, pin, root: isOpen ? `open ${part} ${spotKey(at)}` : rootOf(at) }));
  const wireEnds = new Set(sheet.wires.flat().map(spotKey));
  const shut = [...new Set(work.ends.filter(({ at, isOpen }) => isOpen && wireEnds.has(spotKey(at))).map(({ part, pin }) => `${named[part]?.reference ?? ''}.${pin ?? ''}`))];
  if (shut.length > 0) say(work, `種類が「つながない」のピン ${listed(shut)} には線が来ていますが、KiCad ではつながらないので、線だけを写します`, 1);
  notices.push(...confirmDraft(draft, Object.fromEntries(work.symbols), ends));
  return ok({
    draft,
    symbols: Object.fromEntries(work.symbols), notices: unique([...notices, ...dropped]),
    links: { names: work.names.table, numbers: work.numbers, signs: work.signs },
  });
}
