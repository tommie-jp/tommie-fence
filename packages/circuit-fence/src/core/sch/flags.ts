import { cutSpots, isOn, placedPins, powerNetOf } from './placed.ts';
import { spotKey } from './sheet.ts';
import type { Mm, Sheet } from './sheet.ts';

/** `PWR_FLAG` のように、置いた所とだけつながる印 (52 の docs/215)。フェンスには写さない。 */

type Wire = readonly [Mm, Mm];
/** 線を外してみる旗の数。旗と線の多い図面で詰まらせない。 */
const MOST_FLAGS = 200;
/** 全部の旗で外してみる線の数。超えた分の線は、残しておく (つながりは変わらない)。 */
const MOST_STEPS = 5_000;
const distance = ([x, y]: Mm, [u, v]: Mm): number => (x - u) ** 2 + (y - v) ** 2;

/** 外したり戻したりする線。端の場所で引けるようにして、1 歩ごとに全部の線の端を見ない。 */
function liveWires(given: readonly Wire[]) {
  const live = new Set<Wire>();
  const byEnd = new Map<string, Set<Wire>>();
  let journal: { readonly wire: Wire; readonly isAdded: boolean }[] = [];
  const put = (wire: Wire): void => { live.add(wire); for (const key of wire.map(spotKey)) byEnd.set(key, (byEnd.get(key) ?? new Set()).add(wire)); };
  const drop = (wire: Wire): void => { live.delete(wire); for (const key of wire.map(spotKey)) byEnd.get(key)?.delete(wire); };
  given.forEach(put);
  return {
    touching: (at: Mm): readonly Wire[] => [...new Set([...byEnd.get(spotKey(at)) ?? [], ...[...live].filter((wire) => isOn(wire, at))])],
    add: (wire: Wire): void => { put(wire); journal.push({ wire, isAdded: true }); },
    remove: (wire: Wire): void => { drop(wire); journal.push({ wire, isAdded: false }); },
    mark: (): void => { journal = []; },
    undo: (): void => { for (const { wire, isAdded } of journal.reverse()) (isAdded ? drop : put)(wire); journal = []; },
    isSame: (): boolean => live.size === given.length && given.every((wire) => live.has(wire)),
    // 並びは元の図のまま。
    all: (): readonly Wire[] => { const kept = given.filter((wire) => live.has(wire)); const before = new Set(kept); return [...kept, ...[...live].filter((wire) => !before.has(wire))]; },
  };
}

/** 旗へ向かうだけの線と、旗だけに付いた名札を外す。残すと、何も無い所で終わる線が図に出る。旗と電源の印 1 つだけの組の線は残す。 */
export function withoutFlagStubs(sheet: Sheet): Sheet {
  const flags: Mm[] = [];
  const held = new Map<string, number>();
  const hold = (at: Mm): void => { held.set(spotKey(at), (held.get(spotKey(at)) ?? 0) + 1); };
  for (const symbol of sheet.symbols) {
    const found = sheet.library.get(symbol.shape);
    if (found === undefined) continue;
    const spots = placedPins(found, symbol).map(({ at }) => at);
    if (found.isPower && powerNetOf(sheet, found, symbol) === null) flags.push(...spots);
    else spots.forEach(hold);
  }
  if (flags.length === 0) return sheet;
  [...sheet.labels.map(({ at }) => at), ...sheet.noConnects].forEach(hold);
  const cuts = cutSpots(sheet);
  const labels = new Set(sheet.labels.map(({ at }) => spotKey(at)));
  const loose = new Set<string>();
  const left = liveWires(sheet.wires);
  let budget = MOST_STEPS;
  /** 旗から、ほかの物のある所までの線を外す。外すと電源の印が浮くか、歩きすぎなら false。 */
  const trim = (from: Mm): boolean => {
    for (let at = from; budget > 0; budget -= 1) {
      const key = spotKey(at);
      const here = left.touching(at);
      const [wire] = here;
      const isEnd = wire !== undefined && here.length === 1 && !held.has(key) && !isOn(wire, at);
      if (!isEnd) {
        const isAlone = here.length === 0 && held.get(key) === 1;
        if (isAlone && labels.has(key)) loose.add(key);
        return !isAlone || labels.has(key);
      }
      const far = spotKey(wire[0]) === key ? wire[1] : wire[0];
      const start = at;
      const stop = cuts.filter((cut) => isOn(wire, cut)).sort((a, b) => distance(a, start) - distance(b, start))[0];
      left.remove(wire);
      if (stop !== undefined) left.add([stop, far]);
      at = stop ?? far;
    }
    return false;
  };
  // 同じ場所の旗は 1 度だけ見る。
  for (const flag of [...new Map(flags.map((at) => [spotKey(at), at])).values()].slice(0, MOST_FLAGS)) {
    left.mark();
    if (!trim(flag)) left.undo();
  }
  return left.isSame() && loose.size === 0 ? sheet : { ...sheet, wires: left.all(), labels: sheet.labels.filter(({ at }) => !loose.has(spotKey(at))) };
}
