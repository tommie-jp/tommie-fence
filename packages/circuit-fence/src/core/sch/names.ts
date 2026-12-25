import { kicadUnitLetters } from 'fence-kit';
import type { SheetSymbol } from './sheet.ts';

/** KiCad の名札と電源の名前を、フェンスの ID に直す (52 の docs/215)。 */

/** ID に使えない字を落とす。`~{RST}` `/OUT` `+5V` の飾りは、名前が残る形に直す。 */
export const safeName = (text: string): string =>
  text.replace(/[{}~]/g, '').replace(/^\//, '').replace(/^\+/, 'P').replace(/^-/, 'N').replace(/[^\w-]/g, '_');

/** 部品の名前 (`R1`) → 図での ID。使えない字は `_` にし、違う名前が同じ ID にならないよう番号を付ける。 */
export function partIds(symbols: readonly SheetSymbol[]): ReadonlyMap<string, string> {
  const references = new Set(symbols.map(({ reference }) => reference));
  const isPlain = (reference: string): boolean => /^[\w-]+$/.test(reference);
  const ids = new Map([...references].filter(isPlain).map((reference) => [reference, reference]));
  const taken = new Set(ids.values());
  for (const reference of references) {
    if (isPlain(reference)) continue;
    const stem = reference.replace(/[^\w-]+/g, '_') || '_';
    let id = stem;
    for (let count = 2; taken.has(id); count += 1) id = `${stem}_${count}`;
    taken.add(id);
    ids.set(reference, id);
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
    const stem = /^[A-Za-z]/.test(plain) ? plain : `N${plain}`;
    let count = tries.get(stem) ?? 1;
    let name = count === 1 ? stem : `${stem}_${count}`;
    while (taken.has(name) || /^G\d+$/.test(name)) name = `${stem}_${count += 1}`;
    tries.set(stem, count);
    taken.add(name);
    table.set(net, name);
    return name;
  };
  return { nameOf, table };
}
