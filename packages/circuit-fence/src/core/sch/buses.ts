import { isOn } from './placed.ts';
import { isSameSpot, spotKey } from './sheet.ts';
import type { Mm, SheetLabel } from './sheet.ts';

/**
 * バスの名札 (52 の docs/215)。フェンスにバスは無いので、バスの絵と名札は写さない。
 * **1 本のバスに名札が 2 つあると、KiCad は中の線を 1 対 1 でつなぐ** (`A[0..3]` と `B[0..3]` なら A0 と B0。
 * KiCad にネットリストを書かせて確かめた)。その分は、名札の字をそろえて残す。
 */

type Segment = readonly [Mm, Mm];
/** 束の中の線。`key` は相手の束と突き合わせる鍵 (番号か名前)。 */
type Member = { readonly key: string; readonly name: string };
/** 1 つの束に開く線の数。 */
const MOST_MEMBERS = 256;

/** バスの別名 (`bus_alias`) → 中の線。 */
export type BusAliases = ReadonlyMap<string, readonly string[]>;

const VECTOR = /^([^\s[\]{}]*)\[(\d{1,6})\.\.(\d{1,6})\]([^\s[\]{}]*)$/;
function vectorOf(text: string): readonly { readonly index: string; readonly name: string }[] | null {
  const found = VECTOR.exec(text);
  if (found === null) return null;
  const [, head = '', from = '', to = '', tail = ''] = found;
  const [low, high] = [Math.min(Number(from), Number(to)), Math.max(Number(from), Number(to))];
  return Array.from({ length: Math.min(high - low + 1, MOST_MEMBERS) }, (_, at) => ({ index: `${low + at}`, name: `${head}${low + at}${tail}` }));
}

/**
 * `D[0..7]` と `USB{DP DM}` の中身。束の名札でなければ null。**番号の束どうしは番号で、名前の束どうしは名前でつながり、
 * 番号の束と名前の束はつながらない。** 名前の束の中には、番号の束 (`P{D[0..1] CLK}`) と別名も書ける。
 */
export function busMembers(text: string, aliases: BusAliases = new Map()): readonly Member[] | null {
  const vector = vectorOf(text);
  if (vector !== null) return vector.map(({ index, name }) => ({ key: `[${index}`, name }));
  const group = /^([^\s[\]{}]*)\{([^{}]*)\}$/.exec(text);
  const words = (group?.[2] ?? '').trim().split(/\s+/).filter((word) => word !== '');
  // `~{RST}` は上線、`^{}` `_{}` は上と下の添え字。
  if (group === null || /[~^_]$/.test(group[1] ?? '') || words.length === 0) return null;
  const prefix = group[1] === '' ? '' : `${group[1]}.`;
  return words.slice(0, MOST_MEMBERS).flatMap((word) => aliases.get(word) ?? [word]).slice(0, MOST_MEMBERS)
    .flatMap((word) => vectorOf(word)?.map(({ name }) => name) ?? [word]).slice(0, MOST_MEMBERS)
    .map((name) => ({ key: `{${name}`, name: `${prefix}${name}` }));
}

const isTouching = (segment: Segment, at: Mm): boolean => segment.some((end) => isSameSpot(end, at)) || isOn(segment, at);

/** つながったバスごとの番号。 */
function groupsOf(buses: readonly Segment[], junctions: readonly Mm[]): readonly number[] {
  const groups = buses.map((_, index) => index);
  const join = (one: number, other: number): void => { const [from, to] = [groups[one], groups[other]]; for (const [index, group] of groups.entries()) if (group === from) groups[index] = to ?? group; };
  const ends = new Map<string, number>();
  for (const [index, bus] of buses.entries()) for (const end of bus) {
    const known = ends.get(spotKey(end));
    if (known === undefined) ends.set(spotKey(end), index);
    else join(index, known);
  }
  for (const at of junctions) {
    const [first, ...rest] = buses.flatMap((bus, index) => (isTouching(bus, at) ? [index] : []));
    if (first !== undefined) for (const other of rest) join(other, first);
  }
  return groups;
}

export type BusLabels = {
  /** バスの名札を除いた名札。束でつながる名前は、先の名札の字にそろえてある。 */
  readonly labels: readonly SheetLabel[];
  readonly dropped: readonly SheetLabel[];
  /** 束の形をしているのに、中の線を読めなかった名札。 */
  readonly unread: readonly SheetLabel[];
  /** 替えた名前 (`B0` → `A0`)。 */
  readonly renamed: ReadonlyMap<string, string>;
};

/** `isWired` は、その場所に線かピンも来ているか。来ていれば、バスの上の普通の名札は、その線の名札として効く。 */
export function readBusLabels(labels: readonly SheetLabel[], buses: readonly Segment[], junctions: readonly Mm[], { aliases, isWired }: { readonly aliases?: BusAliases; readonly isWired: (at: Mm) => boolean }): BusLabels {
  if (buses.length === 0) return { labels, dropped: [], unread: [], renamed: new Map() };
  const groups = groupsOf(buses, junctions);
  const dropped = new Set<SheetLabel>();
  const first = new Map<string, string>();
  const same = new Map<string, string>();
  const leader = (name: string): string => { let at = name; for (let next = same.get(at); next !== undefined; next = same.get(at)) at = next; return at; };
  for (const label of labels) {
    const index = buses.findIndex((bus) => isTouching(bus, label.at));
    if (index < 0) continue;
    const members = busMembers(label.text, aliases);
    if (members === null && isWired(label.at)) continue;
    dropped.add(label);
    for (const { key, name } of members ?? []) {
      const known = first.get(`${groups[index]} ${key}`);
      if (known === undefined) first.set(`${groups[index]} ${key}`, name);
      else if (leader(known) !== leader(name)) same.set(leader(name), leader(known));
    }
  }
  const kept = labels.filter((label) => !dropped.has(label));
  return {
    labels: kept.map((label) => ({ ...label, text: leader(label.text) })), dropped: [...dropped],
    unread: [...dropped].filter(({ text }) => /[^~^_]\{|^\{|\[/.test(text) && busMembers(text, aliases) === null),
    renamed: new Map(kept.filter(({ text }) => leader(text) !== text).map(({ text }) => [text, leader(text)])),
  };
}
