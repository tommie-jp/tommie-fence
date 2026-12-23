import { inKicadUnit, kicadPlainName } from 'fence-kit';
import type { KicadGraphic, KicadPin, KicadSymbol } from 'fence-kit';
import { bundledKicadRefs, bundledKicadSymbol, kicadCardOf, kicadCardPinNames } from 'kicad-symbols';
import type { PartType, PinSide } from './parts.ts';
import { icStepOf } from './tex/icShape.ts';
import type { Address } from './model/address.ts';

/**
 * KiCad の記号で描く部品 (`U1: kicad 3,3 Timer/NE555P`。52 の docs/197)。
 *
 * - **値が記号の参照** (`ライブラリ/記号`)。描けるのは内蔵の記号 (`kicad-symbols`) だけ
 * - **ユニットは ID の末尾の大文字** (`U1A` = 1 つ目。ゲートの `U1A: nand` と同じ決め)
 * - ピンは**番号でいつでも指せる** (`U1.3`)。名前は、対応する同梱カードがあればその名前
 *   (データシートで確かめてある)、無ければ KiCad の名前から飾りを落とした物
 * - 向きは書けない (記号の中の字の向きが決まらない)
 */
export const KICAD = 'kicad';

export type KicadPlacedPin = {
  readonly pin: KicadPin;
  /** 描き手とネットリストが使うアンカー名 (`pin 3`)。 */
  readonly anchor: string;
  /** 図に刷る名前。カードの名前か、KiCad の書かれたままの名前 (`~{RST}`)。刷らないピンは空。 */
  readonly label: string;
  /** `label` がカードの名前か (KiCad の飾りを読まない)。 */
  readonly fromCard: boolean;
  /** ネットリストでの呼び名。名前で呼べなければ番号。 */
  readonly id: string;
};

export type KicadUnit = {
  readonly ref: string;
  readonly symbol: KicadSymbol;
  readonly unit: number;
  readonly pins: readonly KicadPlacedPin[];
  readonly graphics: readonly KicadGraphic[];
  /** 名前を借りたカードの型番。借りていなければ null。 */
  readonly card: string | null;
};

/** ID の末尾の回路の字 (`U1A` の `A`)。直前が数字のときだけ (`gateNumbers.ts` と同じ)。 */
const UNIT_LETTER = /^.*\d([A-Z])$/;
/** 部品カードのピンの名前に使える字 (fence-kit の `pinNames.ts` と同じ)。 */
const NAME_CHARS = /^[A-Za-z0-9_+\-/.'*]+$/;

/** 名前の字がこれより小さい (mm) ピンは、名前が胴に入らないので KiCad が縮めた物 (LM386 の `GAIN` は 0.508、既定は 1.27)。 */
const SMALLEST_NAME = 0.8;
/** オペアンプの入力の名前。三角の中では、カードの `IN+` より KiCad の符号が読みやすく、電源の名前にも重ならない。 */
const SIGN = /^[+-]$/;

const letters = (count: number): string => Array.from({ length: Math.min(count, 4) }, (_, index) => String.fromCharCode(65 + index)).join('・');

type Chosen = { readonly symbol: KicadSymbol; readonly unit: number } | { readonly problem: string };

function choose(id: string, value: string | null): Chosen {
  if (value === null) {
    return { problem: `${KICAD} には KiCad の記号を「ライブラリ/記号」で書きます (例: Timer/NE555P。内蔵は ${bundledKicadRefs().length} 個)` };
  }
  const read = bundledKicadSymbol(value);
  if (!read.ok) {
    const [lib = '', name = ''] = value.split('/');
    const near = bundledKicadRefs().filter((ref) => ref.toLowerCase().includes((name || lib).toLowerCase())).slice(0, 6);
    const hint = near.length > 0 ? `近い物: ${near.join(' / ')}` : `内蔵は ${bundledKicadRefs().slice(0, 6).join(' / ')} など ${bundledKicadRefs().length} 個`;
    return { problem: `${KICAD} の記号 ${value} は内蔵にありません (${hint})` };
  }
  const symbol = read.value;
  const letter = UNIT_LETTER.exec(id)?.[1];
  if (symbol.units === 1) return { symbol, unit: 1 };
  if (letter === undefined) {
    return { problem: `${value} は ${symbol.units} つのユニットに分かれた記号です。ID の末尾の大文字でユニットを選びます (${id}A・${id}B … ${letters(symbol.units)})` };
  }
  const unit = letter.charCodeAt(0) - 64;
  if (unit > symbol.units) return { problem: `${value} のユニットは ${symbol.units} つです (${id} の ${letter} は ${unit} つ目)` };
  return { symbol, unit };
}

/** 1 行の読み手が断る理由。描けるなら null。 */
export function kicadProblem(id: string, value: string | null): string | null {
  const chosen = choose(id, value);
  return 'problem' in chosen ? chosen.problem : null;
}

const units = new Map<string, KicadUnit>();

/** その部品が描くユニット。描けなければ null (読み手が先に断っている)。 */
export function kicadUnitOf(id: string, value: string | null): KicadUnit | null {
  const chosen = choose(id, value);
  if ('problem' in chosen || value === null) return null;
  const key = `${value}#${chosen.unit}`;
  const known = units.get(key);
  if (known !== undefined) return known;

  const cardNames = kicadCardPinNames(value);
  const own = inKicadUnit(chosen.symbol.pins, chosen.unit);
  const cardName = (pin: KicadPin): string | undefined => cardNames?.[Number(pin.number) - 1];
  // **KiCad が名前を刷らないピン (オペアンプの出力など) には、図でも刷らない** — 記号に字の場所が無い。呼び名にはカードの名前を使う。
  // 字を縮めた名前も刷らない (図の大きさでは読めず、元の大きさでは隣に重なる)。番号は刷るので、どのピンかは分かる。
  const labelOf = (pin: KicadPin): string => {
    if (pin.name === '' || pin.nameSize < SMALLEST_NAME) return '';
    if (SIGN.test(pin.name)) return pin.name === '-' ? '−' : pin.name;
    return cardName(pin) ?? pin.name;
  };
  const plainOf = (pin: KicadPin): string => cardName(pin) ?? kicadPlainName(pin.name);
  const usable = (name: string): boolean =>
    NAME_CHARS.test(name) && !/^\d+$/.test(name) && own.filter((other) => plainOf(other).toLowerCase() === name.toLowerCase()).length === 1;
  const unit: KicadUnit = {
    ref: value, symbol: chosen.symbol, unit: chosen.unit, card: cardNames === null ? null : kicadCardOf(value),
    graphics: inKicadUnit(chosen.symbol.graphics, chosen.unit),
    pins: own.map((pin) => ({
      pin, anchor: `pin ${pin.number}`, label: labelOf(pin), fromCard: cardNames !== null,
      id: usable(plainOf(pin)) ? plainOf(pin) : pin.number,
    })),
  };
  units.set(key, unit);
  return unit;
}

/** 結ぶ端から胴へ向かう向き → ピンの出ている辺。 */
export const kicadSideOf = (angle: number): PinSide =>
  (angle === 0 ? 'left' : angle === 180 ? 'right' : angle === 90 ? 'bottom' : 'top');

/** ピンの表 (名前でも番号でも指せる)。描けない部品は null。 */
export function kicadChipOf(id: string, value: string | null): PartType | null {
  const unit = kicadUnitOf(id, value);
  if (unit === null) return null;
  const named = unit.pins.filter((placed) => placed.id !== placed.pin.number);
  return {
    kind: 'multi-terminal',
    symbol: KICAD,
    orient: { rotate: false, mirror: false, signs: false },
    unitTex: null,
    unitSi: null,
    pins: Object.fromEntries([
      // **名前を先に置く** — 先に書いたほうが代表の名前になる (名前付きの DIP と同じ)。
      ...named.flatMap((placed) => [[placed.id, placed.anchor], [placed.id.toLowerCase(), placed.anchor]]),
      ...unit.pins.map((placed) => [placed.pin.number, placed.anchor]),
    ]),
    pinNames: Object.fromEntries(unit.pins.map((placed) => [placed.anchor, placed.id])),
    pinRow: Object.fromEntries(unit.pins.map((placed) => [placed.anchor, kicadSideOf(placed.pin.angle)])),
  };
}

/** お知らせ: どの記号で描いたか、ピンの名前の出どころ、置かなかったユニット。 */
export function kicadNotice(id: string, value: string | null): string | null {
  const unit = kicadUnitOf(id, value);
  if (unit === null) return null;
  const names = unit.card === null
    ? 'ピンの名前は KiCad のまま (データシートで未確認)'
    : `ピンの名前は部品カード ${unit.card} から`;
  const multi = unit.symbol.units > 1 ? `、ユニット ${unit.unit}/${unit.symbol.units}` : '';
  return `${id} は KiCad の記号 ${unit.ref} で描きました (${names}${multi})`;
}

/** KiCad の 2.54 mm が図で何 cm か。働きで並べた IC のピンの間隔の半分 (既定の間隔なら 0.5 cm = 番地の 1/4)。 */
export const kicadStepOf = (pitch: number): number => icStepOf(pitch) / 2;

/**
 * ピンの結ぶ端が乗る番地の行か列。横へ出るピンは行、縦へ出るピンは列が合えば `--` でまっすぐ入る。
 * KiCad の座標から数えるので、番地の刻みに乗らないピンでも正しく言える。
 */
export function kicadPinLine(id: string, value: string | null, anchor: string, at: Address, pitch: number): { readonly axis: 'h' | 'v'; readonly value: number } | null {
  const pin = kicadUnitOf(id, value)?.pins.find((placed) => placed.anchor === anchor)?.pin;
  if (pin === undefined) return null;
  const cells = kicadStepOf(pitch) / 2.54 / pitch;
  return pin.angle === 0 || pin.angle === 180 ? { axis: 'h', value: at.row - pin.y * cells } : { axis: 'v', value: at.col + pin.x * cells };
}
