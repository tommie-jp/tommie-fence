import { cardKicad, cardKicadRefs, inKicadUnit, isKicadAbsent, kicadPinIds, kicadPinNumbers, kicadPlainName, kicadUnitId, kicadUnitLetters } from 'fence-kit';
import type { KicadGraphic, KicadPin, KicadResult, KicadSymbol } from 'fence-kit';
import { bundledKicadRefs, bundledKicadSymbol, isBundledKicadRef, kicadCardOf, kicadCardPinNames } from 'kicad-symbols';
import { numberingCautions } from './kicadNumbering.ts';
import { turnKicadGraphic, turnKicadPin } from './kicadTurn.ts';
import type { PartType, PinSide, Turn } from './parts.ts';
import { icStepOf } from './tex/icShape.ts';
import type { Address } from './model/address.ts';

/**
 * KiCad の記号で描く部品 (`U1: kicad 3,3 Timer/NE555P`。52 の docs/197)。
 *
 * - **値が記号の参照** (`ライブラリ/記号`)。内蔵の記号 (`kicad-symbols`) → 手元の写し (`.tommie-fence/kicad/`) の順に探す
 * - **ユニットは ID の末尾の大文字** (`U1A` = 1 つ目、`U1AA` = 27 個目。ゲートの `U1A: nand` と同じ決め)
 * - ピンは**番号でいつでも指せる** (`U1.3`、BGA の `U1.A1`。束ねた番号 `[1,15]` はどの番号でも、書かれたままでも)。名前は、対応する同梱カードがあればその名前
 *   (データシートで確かめてある)、無ければ KiCad の名前から飾りを落とした物
 * - 向き (`r90` `mirror`) は、ピンと図形を先に回してから描く (`kicadTurn.ts`)
 */
export const KICAD = 'kicad';

export type KicadPlacedPin = {
  readonly pin: KicadPin;
  /** このピンを指せる番号の綴り。束ねたピン (`[1,15]`) は全部と書かれたまま。同じ番号の 2 本目には無い。 */
  readonly numbers: readonly string[];
  /** 描き手とネットリストが使うアンカー名 (`pin 3`。同じ番号の 2 本目は `pin 3 #2`)。 */
  readonly anchor: string;
  /** 図に刷る名前。カードの名前か、KiCad の書かれたままの名前 (`~{RST}`)。刷らないピンは空。 */
  readonly label: string;
  /** `label` がカードの名前か (KiCad の飾りを読まない)。 */
  readonly fromCard: boolean;
  /** ネットリストでの呼び名。名前で呼べなければ番号 (束ねたピンは先頭の番号)。 */
  readonly id: string;
  /** `id` が名前か (番号でないか)。 */
  readonly isNamed: boolean;
};

export type KicadUnit = {
  readonly ref: string;
  readonly symbol: KicadSymbol;
  readonly unit: number;
  readonly pins: readonly KicadPlacedPin[];
  readonly graphics: readonly KicadGraphic[];
  /** 名前を借りたカードの型番。借りていなければ null。 */
  readonly card: string | null;
  /** 手元の `*.pins.yaml` で名前を決めたピンの数。 */
  readonly given: number;
  /** 番号と名前の食い違い: データシートと番号が違う型番 (`kicadNumbering.ts`)・束ねた 1 本に `*.pins.yaml` が違う名前を付けている・同じ番号のピンが離れて 2 本ある。 */
  readonly cautions: readonly string[];
  /** 記号の出どころ。お知らせで記号の名前に添える字 (内蔵なら空)。 */
  readonly origin: Origin;
};

/** 名前の字がこれより小さい (mm) ピンは、名前が胴に入らないので KiCad が縮めた物 (LM386 の `GAIN` は 0.508、既定は 1.27)。 */
const SMALLEST_NAME = 0.8;
/** オペアンプの入力の名前。三角の中では、カードの `IN+` より KiCad の符号が読みやすく、電源の名前にも重ならない。 */
const SIGN = /^[+-]$/;

const letters = (count: number): string => Array.from({ length: Math.min(count, 4) }, (_, index) => kicadUnitLetters(index + 1)).join('・');

/** 内蔵・手元の写し (`.tommie-fence/kicad/`)・宿主がライブラリから読んだ物 (写していない)。 */
type Origin = '' | ' (手元の写し)' | ' (KiCad のライブラリから)';

type Found = { readonly result: KicadResult; readonly pins: Readonly<Record<string, string>> | null; readonly origin: Origin };

/** 参照の記号を探す。**内蔵が先** — 手元に写しを置いても、内蔵の記号の図は変わらない。 */
function find(ref: string): Found | null {
  if (isBundledKicadRef(ref)) return { result: bundledKicadSymbol(ref), pins: null, origin: '' };
  const mine = cardKicad(ref);
  return mine === undefined ? null : { ...mine, origin: mine.isFromLibrary ? ' (KiCad のライブラリから)' : ' (手元の写し)' };
}

/** 内蔵にも表にも無い記号の、次の手。ライブラリを引いて無かった名前は、写しても描けないので、名前を探し直すように言う。 */
const nextStepFor = (ref: string): string => (isKicadAbsent(ref)
  ? `。KiCad のライブラリからも引けないので、名前を探し直します (VS Code の命令「KiCad の記号を探して挿入」か、part-card search)。ほかのライブラリの記号なら、part-card vendor-kicad ${ref} --from <ライブラリ> で写します`
  : `。KiCad のライブラリにある記号なら、手元 (.tommie-fence/kicad/) に写すと描けます (VS Code の命令「KiCad の記号を探して挿入」か、part-card vendor-kicad ${ref})`);

type Chosen = { readonly symbol: KicadSymbol; readonly unit: number; readonly found: Found } | { readonly problem: string };

function choose(id: string, value: string | null): Chosen {
  if (value === null) {
    return { problem: `${KICAD} には KiCad の記号を「ライブラリ/記号」で書きます (例: Timer/NE555P。内蔵は ${bundledKicadRefs().length} 個)` };
  }
  const found = find(value);
  if (found === null) {
    const [lib = '', name = ''] = value.split('/');
    const near = [...bundledKicadRefs(), ...cardKicadRefs()].filter((ref) => ref.toLowerCase().includes((name || lib).toLowerCase())).slice(0, 6);
    const hint = near.length > 0 ? `近い物: ${near.join(' / ')}` : `内蔵は ${bundledKicadRefs().slice(0, 6).join(' / ')} など ${bundledKicadRefs().length} 個`;
    return { problem: `${KICAD} の記号 ${value} は内蔵にも手元の写しにもありません (${hint})${name === '' ? '' : nextStepFor(value)}` };
  }
  if (!found.result.ok) return { problem: `${KICAD} の記号 ${value} を読めません: ${found.result.error}` };
  const symbol = found.result.value;
  const chosen = kicadUnitId(id);
  if (symbol.units === 1) return { symbol, unit: 1, found };
  if (chosen === null) {
    return { problem: `${value} は ${symbol.units} つのユニットに分かれた記号です。ID の末尾の大文字でユニットを選びます (${id}A・${id}B … ${letters(symbol.units)})` };
  }
  const { letters: letter, unit } = chosen;
  if (unit > symbol.units) return { problem: `${value} のユニットは ${symbol.units} つです (${id} の ${letter} は ${unit} つ目)` };
  return { symbol, unit, found };
}

/** 記号の ID の頭の字 (`U` `Q`。KiCad の Reference) と、ユニットの数。記号が無いか読めなければ null。 */
export function kicadNaming(ref: string): { readonly prefix: string; readonly units: number } | null {
  const result = find(ref)?.result;
  if (result === undefined || !result.ok) return null;
  const { properties, units: count } = result.value;
  const prefix = properties['Reference'] ?? '';
  return { prefix: /^[A-Z]{1,3}$/.test(prefix) ? prefix : 'U', units: count };
}

/** 1 行の読み手が断る理由。描けるなら null。 */
export function kicadProblem(id: string, value: string | null): string | null {
  const chosen = choose(id, value);
  return 'problem' in chosen ? chosen.problem : null;
}

// 記号ごとに覚える。手元の写しは表が変わると別の記号になるので、古い字の答えは残らない。
const units = new WeakMap<KicadSymbol, Map<number, KicadUnit>>();

const turnedUnits = new WeakMap<KicadUnit, Map<string, KicadUnit>>();

/** その部品が描くユニットを、書かれた向きに回した物。描けなければ null (読み手が先に断っている)。 */
export function kicadUnitOf(id: string, value: string | null, turn?: Turn): KicadUnit | null {
  const unit = plainUnitOf(id, value);
  if (unit === null || turn === undefined || (turn.rotate === 0 && !turn.mirror)) return unit;
  const reads = turnedUnits.get(unit) ?? new Map<string, KicadUnit>();
  turnedUnits.set(unit, reads);
  const key = `${turn.rotate}${turn.mirror ? 'm' : ''}`;
  const known = reads.get(key);
  if (known !== undefined) return known;
  const turned: KicadUnit = {
    ...unit,
    pins: unit.pins.map((placed) => ({ ...placed, pin: turnKicadPin(placed.pin, turn) })),
    graphics: unit.graphics.map((graphic) => turnKicadGraphic(graphic, turn)),
  };
  reads.set(key, turned);
  return turned;
}

const stacks = new WeakMap<KicadUnit, ReadonlyMap<string, readonly string[]>>();

/**
 * ピン (アンカー名) → 同じ場所に重なっているピンの全部 (自分を含む)。重なっていないピンは入らない。
 * 公式ライブラリは、何本もある GND や電源を 1 点に重ね、1 本だけを見せる。**KiCad では重なったピンはつながっている。**
 */
export function kicadStacksOf(id: string, value: string | null): ReadonlyMap<string, readonly string[]> {
  const unit = plainUnitOf(id, value);
  if (unit === null) return new Map();
  const known = stacks.get(unit);
  if (known !== undefined) return known;
  const spots = new Map<string, string[]>();
  for (const { pin, anchor } of unit.pins) {
    const spot = `${pin.x},${pin.y}`;
    const some = spots.get(spot);
    if (some === undefined) spots.set(spot, [anchor]);
    else some.push(anchor);
  }
  const found = new Map([...spots.values()].filter((some) => some.length > 1).flatMap((some) => some.map((anchor) => [anchor, some] as const)));
  stacks.set(unit, found);
  return found;
}

type Owners = ReadonlyMap<string, KicadPin>;

/**
 * 番号の綴り → その番号で指すピン。KiCad の記号には、**同じ番号のピンが離れて 2 本ある**物がある (`74xx_IEEE/74278` の 6 番)。
 * 番号は見えているピンのうち先に並ぶほうに決め、もう一方は名前で指す。
 */
function ownersOf(pins: readonly KicadPin[]): Owners {
  const owners = new Map<string, KicadPin>();
  for (const pin of [...pins.filter((one) => !one.hidden), ...pins.filter((one) => one.hidden)]) {
    for (const number of [...kicadPinNumbers(pin.number), pin.number]) if (!owners.has(number)) owners.set(number, pin);
  }
  return owners;
}

const isSamePlace = (one: KicadPin, other: KicadPin): boolean => one.x === other.x && one.y === other.y;

/**
 * ピン → アンカー。同じ番号で離れたピンは、2 本目から ` #2` を付けて分ける (同じだと、名前で書いた線も 1 本目に付く)。
 * 同じ場所に重なるピンは分けない (分けると、同じ点に来る 2 本の線が別のネットになる)。
 */
function anchorsOf(pins: readonly KicadPin[], owners: Owners): ReadonlyMap<KicadPin, string> {
  const seen = new Map<string, number>();
  return new Map(pins.map((pin) => {
    const owner = owners.get(pin.number);
    if (owner === undefined || isSamePlace(owner, pin)) return [pin, `pin ${pin.number}`];
    const nth = (seen.get(pin.number) ?? 1) + 1;
    seen.set(pin.number, nth);
    return [pin, `pin ${pin.number} #${nth}`];
  }));
}

/** 線の端に書けるピンの番号 (`3` `A1` `~`)。`A'` のような番号は、行の中で別の意味になる。 */
const WRITABLE_NUMBER = /^[^\s"'`#:,{}[\]]+$/;

/**
 * 図面のピンを指す綴り。番号で指せるピンは番号、同じ番号を先のピンに取られたピンと、番号を行に書けないピンは名前。どちらでも指せなければ null。
 * まだ部品になっていない所 (KiCad の図面を読むとき) で使う。
 */
export function kicadPinWords(symbol: KicadSymbol, unit: number): ReadonlyMap<KicadPin, string | null> {
  const own = inKicadUnit(symbol.pins, unit);
  const owners = ownersOf(own);
  const names = kicadPinIds(own, () => undefined);
  return new Map(own.map((pin) => {
    const owner = owners.get(pin.number);
    const isOwn = owner === undefined || isSamePlace(owner, pin);
    const number = isOwn ? kicadPinNumbers(pin.number).find((one) => WRITABLE_NUMBER.test(one)) : undefined;
    return [pin, number ?? names.get(pin) ?? null];
  }));
}

/** 番号を先のピンに取られたピンのお知らせ。隠れたピンと、同じ場所に重ねたピンのことは言わない (どちらに引いても図は同じ)。 */
function twinCautions(pins: readonly KicadPlacedPin[], owners: Owners): readonly string[] {
  return pins.filter(({ pin }) => !pin.hidden).flatMap((placed) => kicadPinNumbers(placed.pin.number).flatMap((number) => {
    const owner = pins.find(({ pin }) => pin === owners.get(number));
    if (owner === undefined || owner === placed || isSamePlace(owner.pin, placed.pin)) return [];
    return [`${number} 番のピンが離れて 2 本あります (KiCad の記号のまま)。番号で書くと${owner.isNamed ? ` ${owner.id} ` : '先に並ぶほう'}に引きます。もう一方は${placed.isNamed ? `名前 (${placed.id}) で書きます` : '指せません'}`];
  }));
}

/** 大きさの無い四角。胴から離れた所に紛れている記号があり (`Amplifier_Audio/MAX98396EWB+`)、点が出て、名札もそこまで離れる。 */
const isDot = (graphic: KicadGraphic): boolean =>
  graphic.kind === 'rectangle' && graphic.from[0] === graphic.to[0] && graphic.from[1] === graphic.to[1];

/** 回していないユニット。 */
function plainUnitOf(id: string, value: string | null): KicadUnit | null {
  const chosen = choose(id, value);
  if ('problem' in chosen || value === null) return null;
  const reads = units.get(chosen.symbol) ?? new Map<number, KicadUnit>();
  units.set(chosen.symbol, reads);
  const known = reads.get(chosen.unit);
  if (known !== undefined) return known;

  const cardNames = kicadCardPinNames(value);
  const own = inKicadUnit(chosen.symbol.pins, chosen.unit);
  const given = chosen.found.pins;
  const owners = ownersOf(own);
  const anchors = anchorsOf(own, owners);
  const numbersOf = (pin: KicadPin): readonly string[] => [...new Set([...kicadPinNumbers(pin.number), pin.number])].filter((number) => owners.get(number) === pin);
  /** 確かめてある名前: 部品カードか、手元の `*.pins.yaml`。番号に付いた名前なので、その番号で指すピンだけに当てる。 */
  const givenNames = (pin: KicadPin): readonly string[] =>
    [...new Set([pin.number, ...kicadPinNumbers(pin.number)].flatMap((number) => (given !== null && owners.get(number) === pin && Object.hasOwn(given, number) ? [given[number] ?? ''] : [])))];
  const givenName = (pin: KicadPin): string | undefined => givenNames(pin)[0];
  const cardName = (pin: KicadPin): string | undefined => givenName(pin) ?? (owners.get(pin.number) === pin ? cardNames?.[Number(pin.number) - 1] : undefined);
  // **KiCad が名前を刷らないピン (オペアンプの出力など) には、図でも刷らない** — 記号に字の場所が無い。呼び名にはカードの名前を使う。
  // 字を縮めた名前も刷らない (図の大きさでは読めず、元の大きさでは隣に重なる)。番号は刷るので、どのピンかは分かる。
  const labelOf = (pin: KicadPin): string => {
    if (pin.name === '' || pin.nameSize < SMALLEST_NAME) return '';
    if (SIGN.test(pin.name)) return pin.name === '-' ? '−' : pin.name;
    return cardName(pin) ?? pin.name;
  };
  const ids = kicadPinIds(own, cardName);
  const pins = own.map((pin): KicadPlacedPin => {
    const [name, numbers, anchor] = [ids.get(pin), numbersOf(pin), anchors.get(pin) ?? `pin ${pin.number}`];
    return { pin, numbers, anchor, label: labelOf(pin), fromCard: cardName(pin) !== undefined, id: name ?? numbers[0] ?? anchor.slice('pin '.length), isNamed: name !== undefined };
  });
  const unit: KicadUnit = {
    ref: value, symbol: chosen.symbol, unit: chosen.unit, card: cardNames === null ? null : kicadCardOf(value),
    given: own.filter((pin) => givenName(pin) !== undefined).length, origin: chosen.found.origin,
    cautions: [...numberingCautions(value), ...own.filter((pin) => givenNames(pin).length > 1).map((pin) => `${pin.number} は 1 本のピンなので、名前は ${givenNames(pin)[0]} だけを使います (${givenNames(pin).slice(1).join('・')} は使いません)`), ...twinCautions(pins, owners)],
    graphics: inKicadUnit(chosen.symbol.graphics, chosen.unit).filter((graphic) => !isDot(graphic)),
    pins,
  };
  reads.set(chosen.unit, unit);
  return unit;
}

/** 結ぶ端から胴へ向かう向き → ピンの出ている辺。 */
export const kicadSideOf = (angle: number): PinSide =>
  (angle === 0 ? 'left' : angle === 180 ? 'right' : angle === 90 ? 'bottom' : 'top');

/** 書ける綴り → アンカー。引く側 (`lookupPin`) は小文字にして引くので、小文字の別名も置く。 */
const spellings = (written: string, anchor: string): (readonly [string, string])[] => [[written, anchor], [written.toLowerCase(), anchor]];

/** 記号が見せないピンのアンカー。見えているピンと同じアンカーの物は入れない。KiCad の記号でなければ空。 */
export function hiddenKicadAnchors(id: string, value: string | null): ReadonlySet<string> {
  const pins = plainUnitOf(id, value)?.pins ?? [];
  const shown = new Set(pins.filter(({ pin }) => !pin.hidden).map(({ anchor }) => anchor));
  return new Set(pins.map(({ anchor }) => anchor).filter((anchor) => !shown.has(anchor)));
}

/** ピンの表 (名前でも番号でも指せる)。辺は回す前の物 (引く側が向きのぶん回す)。描けない部品は null。 */
export function kicadChipOf(id: string, value: string | null): PartType | null {
  const unit = kicadUnitOf(id, value);
  if (unit === null) return null;
  return {
    kind: 'multi-terminal',
    symbol: KICAD,
    orient: { rotate: true, mirror: true, signs: false },
    unitTex: null,
    unitSi: null,
    pins: Object.fromEntries([
      // **名前を先に置く** — 先に書いたほうが代表の名前になる (名前付きの DIP と同じ)。
      ...unit.pins.filter((placed) => placed.isNamed).flatMap((placed) => spellings(placed.id, placed.anchor)),
      ...unit.pins.flatMap((placed) => placed.numbers.flatMap((number) => spellings(number, placed.anchor))),
    ]),
    // 同じアンカーに重なるピンでは、番号を持つほうの名前を出す (後に書いたほうが残る)。
    pinNames: Object.fromEntries([...unit.pins.filter((placed) => placed.numbers.length === 0), ...unit.pins.filter((placed) => placed.numbers.length > 0)].map((placed) => [placed.anchor, placed.id])),
    pinRow: Object.fromEntries(unit.pins.map((placed) => [placed.anchor, kicadSideOf(placed.pin.angle)])),
  };
}

const MAX_RENAMED = 6;

/** KiCad の名前から読み替えた呼び名 (番号を付けた・`/` を付けた・`,` を落とした)。飾りを落としただけの物は言わない。 */
function renamedOf(unit: KicadUnit): string {
  const renamed = unit.pins.filter((placed) => !placed.fromCard && placed.isNamed && placed.id !== kicadPlainName(placed.pin.name));
  if (renamed.length === 0) return '';
  const shown = renamed.slice(0, MAX_RENAMED).map((placed) => `${placed.pin.number} 番の ${kicadPlainName(placed.pin.name)} → ${placed.id}`).join('・');
  return `、呼び名の読み替え: ${shown}${renamed.length > MAX_RENAMED ? ` ほか ${renamed.length - MAX_RENAMED} 本` : ''}`;
}

/** お知らせ 1 件。`id` はお知らせを置く部品 (組の先頭)。 */
export type KicadNotice = { readonly id: string; readonly message: string };

const UNCONFIRMED = ' KiCad のまま (データシートで未確認)';

/** ピンの名前の出どころ (`one`)。同じ出どころ (`key`) の部品は 1 件にまとめ、部品ごとに違う分は `extra` に出す。 */
function sourceOf(unit: KicadUnit): { readonly key: string; readonly one: string; readonly extra: string } {
  if (unit.card !== null) return { key: '部品カードから', one: `部品カード ${unit.card} から`, extra: unit.card === unit.symbol.name ? '' : `、部品カード ${unit.card}` };
  if (unit.given === 0) return { key: UNCONFIRMED, one: UNCONFIRMED, extra: '' };
  const one = ` ${unit.given} 本を手元の pins.yaml から${unit.given < unit.pins.length ? `、残りは${UNCONFIRMED}` : ''}`;
  return { key: one, one, extra: '' };
}

/**
 * お知らせ: どの記号で描いたか、ピンの名前の出どころ、置かなかったユニット。
 * **名前の出どころが同じ部品は 1 件にまとめる** — 正しく描けた図に、部品の数だけ同じ字が並ばないように。
 */
export function kicadNotices(parts: readonly { readonly id: string; readonly value: string | null }[]): readonly KicadNotice[] {
  const groups = new Map<string, { readonly id: string; readonly unit: KicadUnit }[]>();
  for (const { id, value } of parts) {
    const unit = kicadUnitOf(id, value);
    if (unit === null) continue;
    const key = `${unit.origin} で描きました (ピンの名前は${sourceOf(unit).key}`;
    groups.set(key, [...(groups.get(key) ?? []), { id, unit }]);
  }
  const detail = (unit: KicadUnit): string => `${unit.symbol.units > 1 ? `、ユニット ${unit.unit}/${unit.symbol.units}` : ''}${renamedOf(unit)}${unit.cautions.map((one) => `、${one}`).join('')}`;
  return [...groups].flatMap(([key, group]): KicadNotice[] => {
    const [first] = group;
    if (first === undefined) return [];
    if (group.length === 1) {
      const { id, unit } = first;
      return [{ id, message: `${id} は KiCad の記号 ${unit.ref}${unit.origin} で描きました (ピンの名前は${sourceOf(unit).one}${detail(unit)})` }];
    }
    const listed = group.map(({ id, unit }) => `${id} = ${unit.ref}${sourceOf(unit).extra}${detail(unit)}`).join(' / ');
    return [{ id: first.id, message: `${group.length} 個の部品は KiCad の記号${key}): ${listed}` }];
  });
}

/** KiCad の 2.54 mm が図で何 cm か。働きで並べた IC のピンの間隔の半分 (既定の間隔なら 0.5 cm = 番地の 1/4)。 */
export const kicadStepOf = (pitch: number): number => icStepOf(pitch) / 2;

/**
 * ピンの結ぶ端の場所 (番地の目盛り)。行か列のどちらかが合う番地へは、`--` でまっすぐ届く。
 * KiCad の座標から数えるので、番地の刻みに乗らないピンでも正しく言える。
 */
export function kicadPinSpot(id: string, value: string | null, anchor: string, at: Address, pitch: number, turn?: Turn): Address | null {
  const pin = kicadUnitOf(id, value, turn)?.pins.find((placed) => placed.anchor === anchor)?.pin;
  if (pin === undefined) return null;
  const cells = kicadStepOf(pitch) / 2.54 / pitch;
  return { row: at.row - pin.y * cells, col: at.col + pin.x * cells };
}

/** 記号が「つながない」(`no_connect`) か「つながなくてよい」(`free`) とするピンのアンカー名。空いていても誤りではない。 */
export const unconnectableAnchors = (id: string, type: string, value: string | null): ReadonlySet<string> => new Set(
  (type === KICAD ? kicadUnitOf(id, value)?.pins ?? [] : []).filter(({ pin }) => pin.electrical === 'no_connect' || pin.electrical === 'free').map(({ anchor }) => anchor));
