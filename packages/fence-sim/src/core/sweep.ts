/** 部品の ID → 試す値の並び。 */
export type Sweep = Readonly<Record<string, readonly string[]>>;

/** 値の組を全部並べる (後ろの部品ほど速く回る)。 */
export function combosOf(sweep: Sweep): readonly Readonly<Record<string, string>>[] {
  return Object.entries(sweep).reduce<readonly Readonly<Record<string, string>>[]>(
    (combos, [id, values]) => combos.flatMap((combo) => values.map((value) => ({ ...combo, [id]: value }))),
    [{}],
  );
}

export const countOf = (sweep: Sweep): number => Object.values(sweep).reduce((product, values) => product * values.length, 1);
