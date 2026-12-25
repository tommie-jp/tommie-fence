import { kicadUnitLetters } from 'fence-kit';
import type { SheetSymbol } from './sheet.ts';

/** KiCad の名札と電源の名前を、フェンスの ID に直す (52 の docs/215)。 */

/** ID に使えない字を落とす。`~{RST}` `/OUT` `+5V` の飾りは、名前が残る形に直す。 */
export const safeName = (text: string): string =>
  text.replace(/[{}~]/g, '').replace(/^\//, '').replace(/^\+/, 'P').replace(/^-/, 'N').replace(/[^\w-]/g, '_');

export type NetNames = {
  /** 名札の字 → 図での名前。同じ字にはいつも同じ名前を返す。 */
  readonly nameOf: (net: string) => string;
  readonly table: ReadonlyMap<string, string>;
};

/** 部品の名前・グラウンドの番号 (`G1`) とぶつからない名前を配る。 */
export function netNames(symbols: readonly SheetSymbol[]): NetNames {
  const taken = new Set(symbols.flatMap(({ reference, unit }) => [reference, `${reference}${kicadUnitLetters(unit)}`]));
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
