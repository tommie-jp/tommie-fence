import { kicadUnitLetters } from 'fence-kit';
import { LIMITS } from '../limits.ts';
import type { SheetSymbol } from './sheet.ts';

/** KiCad の名札と電源の名前を、フェンスの ID に直す (52 の docs/215)。 */

/** ID に使えない字を落とす。`~{RST}` `/OUT` `+5V` の飾りは、名前が残る形に直す。 */
export const safeName = (text: string): string =>
  text.replace(/[{}~]/g, '').replace(/^\//, '').replace(/^\+/, 'P').replace(/^-/, 'N').replace(/[^\w-]/g, '_');

/**
 * 番号を振る前の図面には、同じ名前の部品が何個もある (`R?` `R?`)。2 つめからは番号を付けて分ける。
 * 同じ記号の、まだ無いユニットなら、同じ部品の続きとみなす (図面の中で形を変えた記号も、ライブラリの名前が同じなら同じ物)。返す `origins` は、付けた名前 → 図面の名前。
 */
export function distinctSymbols(symbols: readonly SheetSymbol[]): { readonly symbols: readonly SheetSymbol[]; readonly origins: ReadonlyMap<string, string> } {
  const taken = new Set(symbols.map(({ reference }) => reference));
  const seats = new Map<string, { readonly name: string; readonly libId: string; readonly units: Set<number> }[]>();
  const origins = new Map<string, string>();
  const fresh = (reference: string): string => {
    let count = 2;
    while (taken.has(`${reference}_${count}`)) count += 1;
    return `${reference}_${count}`;
  };
  const renamed = symbols.map((symbol) => {
    const { reference, libId, unit } = symbol;
    if (reference.startsWith('#')) return symbol;
    const here = seats.get(reference) ?? [];
    seats.set(reference, here);
    const known = here.find((seat) => seat.libId === libId && !seat.units.has(unit));
    const seat = known ?? { name: here.length === 0 ? reference : fresh(reference), libId, units: new Set<number>() };
    if (known === undefined) here.push(seat);
    seat.units.add(unit);
    if (seat.name === reference) return symbol;
    taken.add(seat.name);
    origins.set(seat.name, reference);
    return { ...symbol, reference: seat.name };
  });
  return { symbols: renamed, origins };
}

/** YAML では数や真偽と読まれる名前 (`9E1` `0x1F` `true`)。頭に字を足して ID にする。 */
const YAML_WORD = /^(?:[-+]?[\d._]+(?:e[-+]?\d+)?|0[xob][\da-f]+|true|false|null|yes|no|on|off)$/i;

/** 番号を後ろに付ける分を残して、ID の長さに収める。 */
const fitted = (name: string): string => (name.length <= LIMITS.idLength ? name : name.slice(0, LIMITS.idLength - 4));

/** 2 つめからの番号を付けた ID。番号を付けても、ID の長さに収める。 */
const numbered = (stem: string, count: number): string => (count === 1 ? stem : `${stem.slice(0, LIMITS.idLength - `_${count}`.length - 2)}_${count}`);

/**
 * 部品の名前 (`R1`) → 図での ID。使えない字は `_` にし、違う名前が同じ ID にならないよう番号を付ける。
 * `isSplit` はユニットに分かれた記号か。分かれた記号の ID には字が付く (`U1` → `U1A`) ので、
 * その形で別の部品 (`U1A`) とぶつからないかも見る。字は数字の後ろにだけ付けられる。
 */
export function partIds(symbols: readonly SheetSymbol[], isSplit: (symbol: SheetSymbol) => boolean = () => false): ReadonlyMap<string, string> {
  const letters = new Map<string, Set<string>>();
  for (const symbol of symbols) {
    const some = letters.get(symbol.reference) ?? new Set<string>();
    if (isSplit(symbol)) some.add(kicadUnitLetters(symbol.unit));
    letters.set(symbol.reference, some);
  }
  const written = (reference: string, id: string): readonly string[] => [id, ...[...letters.get(reference) ?? []].map((letter) => `${id}${letter}`)];
  const isUsable = (reference: string): boolean => /^[\w-]+$/.test(reference) && !YAML_WORD.test(reference) && fitted(reference) === reference && (/\d$/.test(reference) || (letters.get(reference)?.size ?? 0) === 0);
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  const give = (reference: string, id: string): boolean => {
    const wanted = written(reference, id);
    if (wanted.some((one) => taken.has(one) || one.length > LIMITS.idLength)) return false;
    for (const one of wanted) taken.add(one);
    ids.set(reference, id);
    return true;
  };
  const rest = [...letters.keys()].filter((reference) => !isUsable(reference) || !give(reference, reference));
  for (const reference of rest) {
    const plain = reference.replace(/[^\w-]+$/, '').replace(/[^\w-]+/g, '_').replace(/^$/, 'X').replace(YAML_WORD, 'X$&');
    const cut = fitted(plain);
    const stem = /\d$/.test(cut) ? cut : `${cut}1`;
    for (let count = 1; !give(reference, numbered(stem, count));) count += 1;
  }
  return ids;
}

export type NetNames = {
  /** 名札の字 → 図での名前。同じ字にはいつも同じ名前を返す。 */
  readonly nameOf: (net: string) => string;
  readonly table: ReadonlyMap<string, string>;
};

/** 部品の名前・グラウンドの番号 (`G1`) とぶつからない名前を配る。 */
export function netNames(symbols: readonly SheetSymbol[], ids: ReadonlyMap<string, string>): NetNames {
  const taken = new Set(symbols.flatMap(({ reference, unit }) => [reference, ids.get(reference) ?? reference, `${ids.get(reference) ?? reference}${kicadUnitLetters(unit)}`]));
  const table = new Map<string, string>();
  const tries = new Map<string, number>();
  const nameOf = (net: string): string => {
    const known = table.get(net);
    if (known !== undefined) return known;
    const plain = safeName(net);
    const stem = fitted(/^[A-Za-z]/.test(plain) && !YAML_WORD.test(plain) ? plain : `N${plain}`);
    let count = tries.get(stem) ?? 1;
    let name = numbered(stem, count);
    while (taken.has(name) || /^G\d+$/.test(name)) name = numbered(stem, count += 1);
    tries.set(stem, count);
    taken.add(name);
    table.set(net, name);
    return name;
  };
  return { nameOf, table };
}
