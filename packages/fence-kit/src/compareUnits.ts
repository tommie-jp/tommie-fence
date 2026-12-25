import { headOf, packageOf } from './compareParts.ts';
import type { PartsTable } from './compareParts.ts';

/**
 * 突き合わせ (`compare.ts`) のうち、**回路図のオペアンプの記号 (`+` `-` `out`) を、基板図の IC の中の 1 回路に読む所**。
 *
 * 2 回路入り (`IN1+ IN1- OUT1 IN2+ …`) のどちらを使うかは回路図に書いていない。**どの回路も同じ物なので、
 * つなぎ方がいちばん合う割り当てを選んでよい** (向きの無い部品の逆と同じ)。`+` と `-` の取り違えは、割り当てを替えても残る。純関数。
 */

/** IC の中の 1 回路。役 (`+` `-` `out`) → その IC のピン。 */
type Unit = { readonly part: string; readonly pins: ReadonlyMap<string, string> };
export type UnitPin = { readonly from: { readonly part: string; readonly pin: string }; readonly to: { readonly part: string; readonly pin: string } };

const INPUT = /^V?([1-4])?IN([1-4A-D])?([+-])$/;
const OUTPUT = /^V?([1-4])?OUT([1-4A-D])?$/i;
const ROLES = ['+', '-', 'out'] as const;
function unitsOf(part: string, pins: ReadonlySet<string>): readonly Unit[] {
  const units = new Map<string, Map<string, string>>();
  for (const pin of pins) {
    const [, one, other, sign] = INPUT.exec(pin) ?? [];
    const out = OUTPUT.exec(pin);
    const role = sign ?? (out === null ? null : 'out');
    if (role === null) continue;
    const name = one ?? other ?? out?.[1] ?? out?.[2] ?? '';
    units.set(name, new Map([...(units.get(name) ?? []), [role, pin]]));
  }
  return [...units.values()].filter((own) => ROLES.every((role) => own.has(role))).map((own) => ({ part, pins: own }));
}

/** `count` 個を `units` に割り当てる並びを全部。 */
function* choices(units: readonly Unit[], count: number): Generator<readonly Unit[]> {
  if (count === 0) {
    yield [];
    return;
  }
  for (const rest of choices(units, count - 1)) for (const unit of units) if (!rest.includes(unit)) yield [...rest, unit];
}

type Pins = ReadonlyMap<string, ReadonlySet<string>>;
type Neighbors = (part: string, pin: string) => readonly { readonly part: string; readonly pin: string }[];
/** 記号 → 当てた回路。 */
type Assignment = ReadonlyMap<string, Unit>;

type Score = (chosen: Assignment) => number;

/** 1 度だけ計算して覚えておく。 */
function remembered<T>(make: (part: string, pin: string) => T): (part: string, pin: string) => T {
  const known = new Map<string, T>();
  return (part, pin) => {
    const key = `${part}.${pin}`;
    if (!known.has(key)) known.set(key, make(part, pin));
    return known.get(key)!;
  };
}

/** 割り当ての良さ。同じ部品とつながっているピンの数。オペアンプどうしは、割り当てた先で見る。 */
function scoring(symbols: ReadonlySet<string>, base: Neighbors, here: Neighbors): Score {
  const wantedOf = remembered((part, pin) => {
    const near = base(part, pin);
    return { parts: [...new Set(near.map((one) => one.part))].filter((one) => !symbols.has(one)), units: near.filter((one) => symbols.has(one.part)) };
  });
  const foundOf = remembered((part, pin) => {
    const near = here(part, pin);
    return { parts: new Set(near.map((one) => one.part)), pins: new Set(near.map((one) => `${one.part}.${one.pin}`)) };
  });
  return (chosen) => [...chosen].reduce((sum, [symbol, unit]) => sum + ROLES.reduce((all, role) => {
    const wanted = wantedOf(symbol, role);
    const found = foundOf(unit.part, unit.pins.get(role)!);
    const linked = wanted.units.filter(({ part, pin }) => found.pins.has(`${chosen.get(part)?.part}.${chosen.get(part)?.pins.get(pin)}`));
    return all + linked.length + wanted.parts.filter((name) => found.parts.has(name)).length;
  }, 0), 0);
}

type Group = { readonly symbols: readonly string[]; readonly units: readonly Unit[] };

/** 1 つの IC に入る記号のまとまり (`U1A` `U1B`) と、当てられる回路。**同じ名前の IC があれば、その中だけ**。無ければ、基準の図に無い IC のどれか。
 * それも無ければ、ほかの記号の IC の余り (記号は `U1` と `U2`、基板は 2 回路入りの `U1` 1 個) も見る。 */
function groupsOf(symbols: readonly string[], base: PartsTable, here: Pins): readonly Group[] {
  const free = [...here].filter(([id]) => !base.has(id) && !symbols.some((symbol) => packageOf(symbol) === id)).flatMap(([id, pins]) => unitsOf(id, pins));
  const own = new Map([...new Set(symbols.map(packageOf))].map((id) => [id, here.has(id) ? unitsOf(id, here.get(id)!) : []] as const));
  const all = [...free, ...[...own.values()].flat()];
  return [...own].map(([id, units]) => {
    const inside = symbols.filter((symbol) => packageOf(symbol) === id);
    return { symbols: inside, units: units.length > 0 ? units : free.length >= inside.length ? free : all };
  });
}

/** 試す割り当ての数の上限。4 回路入りが 60 個を越えるか、1 つの名前に何十個も入る、ふつうでない図だけが当たる。 */
const TRIES_MAX = 20_000;

/**
 * いちばん合う割り当て。**IC 1 個ずつ、その中の並びを全部試す** (4 回路で 24 通り)。隣の IC の割り当てが決まると
 * 点が変わるので、変わらなくなるまで見直す。全部の IC をまとめて総当たりすると、8 回路で 4 万通りになる。
 * 上限を越えたら null (当て推量の割り当てで「合わない」と言わない)。
 */
function assign(groups: readonly Group[], score: Score): Assignment | null {
  let chosen: Assignment = new Map();
  let tries = 0;
  for (let before: Assignment | null = null; before !== chosen;) {
    before = chosen;
    for (const { symbols, units } of groups) {
      const others = new Map([...chosen].filter(([symbol]) => !symbols.includes(symbol)));
      const taken = new Set(others.values());
      let best = symbols.every((symbol) => chosen.has(symbol)) ? { chosen, score: score(chosen) } : null;
      for (const some of choices(units.filter((unit) => !taken.has(unit)), symbols.length)) {
        tries += 1;
        if (tries > TRIES_MAX) return null;
        const tried = new Map([...others, ...symbols.map((symbol, index) => [symbol, some[index]!] as const)]);
        const now = score(tried);
        if (best === null || now > best.score) best = { chosen: tried, score: now };
      }
      if (best !== null) chosen = best.chosen;
    }
    // 別の名前の記号どうし (`U1` と `U2`) が同じ IC に入ったときは、その 2 つの入れ替えも試す。
    for (const [one, unit] of chosen) for (const [two, other] of chosen) {
      if (one >= two || packageOf(one) === packageOf(two) || unit.part !== other.part) continue;
      tries += 1;
      if (tries > TRIES_MAX) return null;
      const swapped = new Map([...chosen, [one, chosen.get(two)!], [two, chosen.get(one)!]]);
      if (score(swapped) > score(chosen)) chosen = swapped;
    }
  }
  return chosen;
}

/** 読み替えるピンと、IC の余り (使わない回路のピン)。読めなければ空。**オペアンプの記号だけ**を見る (論理ゲートは IC の中の回路を選ばない)。 */
export function opampPins(
  base: { readonly parts: PartsTable; readonly pins: Pins; readonly near: Neighbors }, here: { readonly pins: Pins; readonly near: Neighbors },
): { readonly pins: readonly UnitPin[]; readonly spare: readonly UnitPin['from'][] } {
  const symbols = [...base.pins.keys()].filter((id) => {
    const part = base.parts.get(id);
    return part !== undefined && headOf(part.type) === 'opamp' && ROLES.some((role) => base.pins.get(id)!.has(role)) && !here.pins.get(id)?.has('+');
  });
  // 入る回路の足りない IC は読まない (その記号は、比べ残しに出る)。
  const groups = groupsOf(symbols, base.parts, here.pins).filter((group) => group.units.length >= group.symbols.length);
  const known = new Set(symbols);
  const chosen = assign(groups, scoring(known, base.near, here.near));
  if (chosen === null) return { pins: [], spare: [] };
  const used = new Set([...chosen.values()].map(({ part }) => part));
  const taken = new Set(chosen.values());
  const all = [...new Set(groups.flatMap(({ units }) => units))];
  return {
    pins: [...chosen].flatMap(([symbol, unit]) => [...unit.pins].map(([role, pin]) => ({ from: { part: unit.part, pin }, to: { part: symbol, pin: role } }))),
    spare: all.filter((unit) => used.has(unit.part) && !taken.has(unit)).flatMap(({ part, pins }) => [...pins.values()].map((pin) => ({ part, pin }))),
  };
}
