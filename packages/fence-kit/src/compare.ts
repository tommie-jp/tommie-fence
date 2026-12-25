/**
 * 同じ回路を描いた図どうしを、ネットリストで突き合わせる (回路図と基板図が同じ回路か)。
 *
 * **ネットの名前では比べない。** 名前は図ごとに違う (`N3`・`-t/-b`・`GND`)。比べるのは
 * **ネットごとのピンの組** — 基準の図で同じネットにいるピンどうしが、もう片方でも同じネットにいるか。
 *
 * **比べられる所だけを比べ、比べなかった物は必ず返す。** 片方にしか無い部品 (基板の外の機器・
 * 回路図の `ground` の記号やラベル)、ピンの呼び名が合わない部品は組から除く。黙って除くと
 * 「全部合った」と読めてしまうので、除いた物は結果に並べる。
 *
 * ピンの呼び名は図の種類で違う (回路図の LED は `D1.1` `D1.2`、ブレッドボードは `D1.A` `D1.K`)。
 * **意味が決まっている読み替えだけ**を持つ (下の表)。それ以外は呼ぶ側が `same` で教える。
 * 当て推量で対応を探さない — つなぎ方から対応を逆算すると、探している取り違えを「説明」してしまう。
 *
 * 盤面にも Node にも依らない純関数。
 */

import { differsInValue, isSymmetric, lanesOf, missingParts, partsTable, pinReading, renamedParts } from './compareParts.ts';
import type { ComparedPart, PartsTable, RenamedPart, ValueMismatch } from './compareParts.ts';
import { channelPairs, isProbe, supplyLinks, withoutAmmeters } from './compareSupply.ts';
import type { Link, PinKey } from './compareSupply.ts';
import { opampPins } from './compareUnits.ts';

export type { ComparedPart, RenamedPart, ValueMismatch } from './compareParts.ts';

/** ネット 1 つ。各コアの結果の `netlist` と同じ形。 */
export type ComparedNet = { readonly name: string; readonly refs: readonly string[] };

export type CompareOptions = {
  /**
   * 呼び名の対応。`基準の名前=この図の名前`。
   * 部品 (`U1=MCU`) か、ピン (`U1.Vout=U1.3`)。
   */
  readonly same?: readonly string[];
  /**
   * それぞれの図の部品の種類と値。渡すと、向きの無い部品の逆・電源の記号と電源の機器・ボードの別の GND を
   * 同じ物と読み、値の違いと部品の抜けも言う (`compareParts.ts`)。渡さなければネットだけを比べる。
   */
  readonly parts?: { readonly base: readonly ComparedPart[]; readonly here: readonly ComparedPart[] };
};

/** 合わなかった所 1 つ。基準での組と、この図での組 (それぞれの図の呼び名)。 */
export type NetMismatch = {
  readonly base: readonly (readonly string[])[];
  readonly here: readonly (readonly string[])[];
};

/** 片方にしか無い部品と、そのピンの呼び名。 */
export type PartPins = { readonly part: string; readonly pins: readonly string[] };

/** 両方にあるが、ピンの呼び名が 1 つも合わなかった部品。 */
export type PartNames = { readonly part: string; readonly base: readonly string[]; readonly here: readonly string[] };

export type Comparison = {
  /** 合わない組・向きの逆な部品・値の違う部品・足りない部品がどれも無く、合った組が 1 つ以上ある。 */
  readonly ok: boolean;
  /**
   * 比べ残しが無い。片方にしか無いのが、`ground` の記号・ラベル・見るだけの計器の端 (`1+` `DIO0`) だけで、呼び名の合わない部品も、
   * 相手のいなくなったピンも無い。**`ok` でも `complete` でなければ「同じ回路」とは言えない。**
   */
  readonly complete: boolean;
  /** 合ったネットの数 (比べたピンが 2 本以上あるもの)。 */
  readonly matched: number;
  readonly mismatches: readonly NetMismatch[];
  /**
   * 2 本のピンが入れ替わっている 2 端子部品 (どちらの図も `1` `2` と呼んでいるもの)。
   * 抵抗のように向きの無い部品なら同じ回路。向きのある部品なら逆向き。
   */
  readonly flipped: readonly string[];
  /** 基準にしか無い部品 (比べから外した)。`ground` の記号やラベルはピンが空。 */
  readonly onlyBase: readonly PartPins[];
  /** この図にしか無い部品 (比べから外した)。 */
  readonly onlyHere: readonly PartPins[];
  /** 両方にあるが、ピンの呼び名が合わないので比べなかった部品。 */
  readonly unnamed: readonly PartNames[];
  /** 両方にある部品の、片方にしか出てこないピン (それぞれの図の呼び名)。 */
  readonly loose: { readonly base: readonly string[]; readonly here: readonly string[] };
  /** 比べる相手が残らなかったピン (同じネットの相手が、全部比べから外れた)。基準の呼び名。 */
  readonly alone: readonly string[];
  /** どちらの図でも、どこにもつながっていないピン (IC の使わないピンなど)。食い違いではないので `complete` を崩さない。基準の呼び名。 */
  readonly idle: readonly string[];
  /**
   * 切り替えスイッチ (`1` `C` `2`) を、相手の図の 2 端子のスイッチ (`1` `2`) として使ったときに余った接点。
   * どこにもつながっていないので、回路は同じ。その図の呼び名。
   */
  readonly spare: readonly string[];
  /** 値の違う部品 (書き方だけの違いは数えない)。 */
  readonly values: readonly ValueMismatch[];
  /** 基準にあって、この図に無い部品 (抵抗・IC などの、基板に載る物だけ)。 */
  readonly missing: readonly string[];
  /** 名前が違うが、同じ型番・同じ種類が 1 つずつなので、同じ部品として比べた物。 */
  readonly renamed: readonly RenamedPart[];
  /** 使えなかった `same` の行と、その理由。 */
  readonly unused: readonly string[];
};

/**
 * 意味が決まっている呼び名の読み替え。**その部品のピンが全部この表に収まるときだけ**当てる
 * (IC のピンがたまたま `A` という名前でも読み替えない)。
 *
 * - `+` `-` / `A` `K` → `1` `2`: 極性・向きのある 2 端子は、先に書いた番地 (穴) が + 側 (アノード)。
 *   circuit・breadboard・perfboard に共通の規則 (各フェンスの文法書)。
 * - `base` `collector` `emitter` / `gate` `drain` `source` → `B` `C` `E` / `G` `D` `S`: 回路図の記号の呼び名。
 *
 * **`1a` `1b` `2a` `2b` は読み替えない。** タクトスイッチでは同じ側の 2 本が中でつながっているが、
 * バーアンテナやトランスも同じ呼び名を使い、そちらは巻線の両端で、つながっていない。
 * 名前だけでは見分けられないので、呼ぶ側が `same` で教える (`SW1.1=SW1.1a`)。
 */
const READINGS: readonly { readonly to: Readonly<Record<string, string>>; readonly polar: boolean }[] = [
  { to: { '+': '1', '-': '2' }, polar: true },
  { to: { A: '1', K: '2' }, polar: true },
  { to: { base: 'B', collector: 'C', emitter: 'E', gate: 'G', drain: 'D', source: 'S' }, polar: false },
];

const readingOf = (pins: ReadonlySet<string>): (typeof READINGS)[number] | null =>
  READINGS.find(({ to }) => pins.size > 0 && [...pins].every((pin) => Object.hasOwn(to, pin))) ?? null;

/** `R1.1` → 部品 `R1` とピン `1`。点の無い名前 (`G1`・ラベル) はピンの無い部品。 */
function split(ref: string): { readonly part: string; readonly pin: string } {
  const dot = ref.indexOf('.');
  return dot < 0 ? { part: ref, pin: '' } : { part: ref.slice(0, dot), pin: ref.slice(dot + 1) };
}

const keyOf = (part: string, pin: string): string => `${part}\u0000${pin}`;
const readKey = (key: string): PinKey => ({ part: key.slice(0, key.indexOf('\u0000')), pin: key.slice(key.indexOf('\u0000') + 1) });

/** `same` を読んだもの。この図の名前 → 基準の名前。 */
type Renames = {
  readonly parts: ReadonlyMap<string, string>;
  readonly pins: ReadonlyMap<string, string>;
  readonly unread: readonly string[];
};

function readSame(same: readonly string[]): Renames {
  const parts = new Map<string, string>();
  const pins = new Map<string, string>();
  const unread: string[] = [];
  for (const entry of same) {
    const cut = entry.indexOf('=');
    const base = cut < 0 ? '' : entry.slice(0, cut).trim();
    const here = cut < 0 ? '' : entry.slice(cut + 1).trim();
    if (base === '' || here === '') {
      unread.push(`${entry}: 「基準の名前=この図の名前」の形で書きます (U1=MCU、U1.Vout=U1.3)`);
    } else if (base.includes('.') !== here.includes('.')) {
      unread.push(`${entry}: 部品どうし (U1=MCU) か、ピンどうし (U1.Vout=U1.3) で書きます`);
    } else if (base.includes('.')) {
      pins.set(here, base);
    } else {
      parts.set(here, base);
    }
  }
  return { parts, pins, unread };
}

/**
 * ピンの読み替えの右を、基準の部品の名前で書いてしまったとき (`V1=PS` と一緒に `V1.1=V1.+`) に添える一言。
 * 右は**この図に書いてある名前そのまま** (`V1.1=PS.+`)。
 */
function hereNameHint(renames: Renames, to: string, name: string): string {
  const { part, pin } = split(name);
  const here = [...renames.parts].find(([, base]) => base === part)?.[0];
  return here === undefined ? '' : ` (右はこの図での名前で書きます: ${to}=${here}.${pin})`;
}

/** 片方の図を、比べられる形にしたもの。 */
type Side = {
  /** 比べる名前 (部品とピン) → その図での呼び名。束ねたピンは 2 つ以上になる。 */
  readonly written: Map<string, string[]>;
  /** 比べる名前 → ネット (束ね終わった代表の番号)。 */
  readonly netOf: Map<string, number>;
  /** 部品 → 比べる名前のピン。 */
  readonly parts: Map<string, Set<string>>;
  /** 部品 → その図でのピンの呼び名。 */
  readonly pinNames: Map<string, string[]>;
  /** 極性のある呼び名 (`+` `-`・`A` `K`) で書かれた部品。 */
  readonly polar: Set<string>;
};

/** 部品の種類で決まる読み。`parts` は、比べる名前 (基準の名前) で引く。 */
type Known = {
  readonly parts: PartsTable;
  /** 部品の名前では比べないピン → 比べる名前 (電源の線・計器の端)。 */
  readonly named: ReadonlyMap<string, PinKey>;
  /** 比べない端 (電源の線の記号など、ほかの名前で比べる物)。 */
  readonly hidden: ReadonlySet<string>;
  /** 図に無いが、そのネットにあると見る端 (相手の図の電源のピン)。 */
  readonly added: readonly Link[];
  /** 相手の図のピン。大文字と小文字だけが違う名前を、相手に合わせる。 */
  readonly mates?: ReadonlyMap<string, ReadonlySet<string>>;
};

const NOTHING_KNOWN: Known = { parts: new Map(), named: new Map(), hidden: new Set(), added: [] };

/** 電源の線で比べる端の、部品の代わりの名前。図の部品の ID にならない字を使う。 */
const SUPPLY = '\u0001supply';
const supplyKey = (ref: string): PinKey => ({ part: SUPPLY, pin: ref });

/** 相手の図に、大文字と小文字だけが違う名前が 1 つだけあれば、その名前。無ければ元のまま。 */
function inCaseOf(pin: string, mates: ReadonlySet<string> | undefined): string {
  if (mates === undefined || mates.has(pin)) return pin;
  const found = [...mates].filter((mate) => mate.toLowerCase() === pin.toLowerCase());
  return found.length === 1 ? found[0]! : pin;
}

type Placed = { readonly part: string; readonly pin: string; readonly ref: string; readonly net: number; readonly fixed: boolean };

function sideOf(nets: readonly ComparedNet[], renames: Renames | null, used: Set<string>, known: Known = NOTHING_KNOWN): Side {
  const placed: Placed[] = [];
  nets.forEach((net, index) => {
    for (const ref of net.refs) {
      const told = renames?.pins.get(ref);
      const { part, pin } = split(ref);
      if (told !== undefined) {
        used.add(`pin:${ref}`);
        // ピンを全部 same で教えた部品も、この図にいる (部品の読み替えを「使わなかった」と言わない)。
        if (renames?.parts.has(part)) used.add(`part:${part}`);
        placed.push({ ...split(told), ref, net: index, fixed: true });
        continue;
      }
      if (known.hidden.has(ref)) continue;
      const named = known.named.get(ref);
      if (named !== undefined) {
        placed.push({ ...named, ref, net: index, fixed: true });
        continue;
      }
      const renamed = renames?.parts.get(part);
      if (renamed !== undefined) used.add(`part:${part}`);
      placed.push({ part: renamed ?? part, pin, ref, net: index, fixed: false });
    }
  });

  for (const { ref, net, written } of known.added) placed.push({ ...supplyKey(ref), ref: written, net, fixed: true });

  // 読み替えは部品ごとに決める (その部品のピンが全部、表に収まるときだけ)。
  const loosePins = new Map<string, Set<string>>();
  for (const { part, pin, fixed } of placed) {
    if (fixed) continue;
    const pins = loosePins.get(part);
    if (pins) pins.add(pin);
    else loosePins.set(part, new Set([pin]));
  }
  const polar = new Set<string>();
  const readings = new Map<string, (pin: string) => string>();
  for (const [part, pins] of loosePins) {
    const byType = pinReading(known.parts.get(part), pins, known.mates?.get(part));
    if (byType !== null) {
      readings.set(part, byType);
      continue;
    }
    const reading = readingOf(pins);
    if (reading === null) continue;
    readings.set(part, (pin) => reading.to[pin] ?? pin);
    if (reading.polar) polar.add(part);
  }

  const parent = nets.map((_, index) => index);
  const find = (net: number): number => {
    let root = net;
    while (parent[root] !== root) root = parent[root]!;
    return root;
  };

  const written = new Map<string, string[]>();
  const firstNet = new Map<string, number>();
  const parts = new Map<string, Set<string>>();
  const pinNames = new Map<string, string[]>();
  for (const { part, pin, ref, net, fixed } of placed) {
    const read = fixed ? pin : inCaseOf(readings.get(part)?.(pin) ?? pin, known.mates?.get(part));
    const key = keyOf(part, read);
    const refs = written.get(key);
    if (refs) {
      if (!refs.includes(ref)) refs.push(ref);
      // 同じピンが 2 つのネットに出た (same で 2 本を 1 本に読ませた) → ネットを束ねる。
      parent[find(net)] = find(firstNet.get(key)!);
    } else {
      written.set(key, [ref]);
      firstNet.set(key, net);
    }
    const pins = parts.get(part);
    if (pins) pins.add(read);
    else parts.set(part, new Set([read]));
    const names = pinNames.get(part);
    const name = split(ref).pin;
    if (names) {
      if (!names.includes(name)) names.push(name);
    } else {
      pinNames.set(part, [name]);
    }
  }

  const netOf = new Map<string, number>();
  for (const [key, net] of firstNet) netOf.set(key, find(net));
  return { written, netOf, parts, pinNames, polar };
}

/** ネット → そこにいる (比べる) ピン。 */
function groupsOf(netOf: ReadonlyMap<string, number>, keys: readonly string[]): Map<number, string[]> {
  const groups = new Map<number, string[]>();
  for (const key of keys) {
    const net = netOf.get(key)!;
    const group = groups.get(net);
    if (group) group.push(key);
    else groups.set(net, [key]);
  }
  return groups;
}

const isExactly = (pins: ReadonlySet<string> | undefined, names: readonly string[]): boolean =>
  pins !== undefined && pins.size === names.length && names.every((name) => pins.has(name));

/** 入れ替えてよい 2 本 (比べる名前)。 */
type Swap = { readonly part: string; readonly one: string; readonly two: string };

/**
 * 2 本が入れ替わっている 2 端子部品を探して、この図の側を入れ替える。
 *
 * 抵抗のような向きの無い部品は、回路図と基板図で穴を書く順が逆でも同じ回路になる。それを
 * 「合わない」と数えると、本当のつなぎ忘れが埋もれる。**入れ替えたほうが基準に近くなる**
 * ときだけ入れ替え、入れ替えた部品は返す (向きのある部品なら逆向きなので、呼ぶ側が確かめる)。
 * どちらかの図が極性のある呼び名 (`+` `-`・`A` `K`) で書いた部品は、向きが決まっているので入れ替えない。
 *
 * DIP スイッチは、連ごとの 2 本 (`A1` と `B1`) を同じように見る。返すのは入れ替えた 2 本の、部品の名前。
 */
function unflip(base: Side, here: Side, common: readonly string[], parts: PartsTable): string[] {
  const shared = new Set(common);
  const candidates = [...base.parts.keys()].flatMap((part): Swap[] => {
    const mine = base.parts.get(part)!;
    const theirs = here.parts.get(part);
    if (theirs === undefined || base.polar.has(part) || here.polar.has(part)) return [];
    const known = parts.get(part);
    const pairs = isExactly(mine, ['1', '2']) && isExactly(theirs, ['1', '2']) ? [['1', '2'] as const] : known === undefined ? [] : lanesOf(known, mine);
    return pairs.map(([one, two]) => ({ part, one: keyOf(part, one), two: keyOf(part, two) })).filter(({ one, two }) => shared.has(one) && shared.has(two));
  });

  const swapped = new Set<Swap>();
  for (let changed = true; changed;) {
    changed = false;
    const baseGroups = groupsOf(base.netOf, common);
    const hereGroups = groupsOf(here.netOf, common);
    for (const candidate of candidates) {
      if (swapped.has(candidate)) continue;
      const { one, two } = candidate;
      const others = (groups: Map<number, string[]>, net: number): Set<string> =>
        new Set((groups.get(net) ?? []).filter((key) => key !== one && key !== two));
      const agree = (a: Set<string>, b: Set<string>): number => [...a].filter((key) => b.has(key)).length;
      const base1 = others(baseGroups, base.netOf.get(one)!);
      const base2 = others(baseGroups, base.netOf.get(two)!);
      const here1 = others(hereGroups, here.netOf.get(one)!);
      const here2 = others(hereGroups, here.netOf.get(two)!);
      if (agree(base1, here2) + agree(base2, here1) <= agree(base1, here1) + agree(base2, here2)) continue;
      const net1 = here.netOf.get(one)!;
      here.netOf.set(one, here.netOf.get(two)!);
      here.netOf.set(two, net1);
      swapped.add(candidate);
      changed = true;
      break;
    }
  }
  return [...swapped].map(({ part }) => part);
}

/**
 * 切り替えスイッチ (`1` `C` `2`) を、相手の図の 2 端子のスイッチ (`1` `2`) に読み替える。
 *
 * ブレッドボードに挿すスライドスイッチは 3 ピンで、入り切りに使うときは共通と片側だけをつなぐ。
 * 当て推量ではない — **片側の接点がどこにもつながっていないときだけ**、残る 2 本はほかに読みようが無い。
 * 接点には向きが無いので、読み替えた部品は入れ替わっていても言わない。
 */
function readChangeover(mine: Side, theirs: Side): { readonly parts: readonly string[]; readonly spare: readonly string[] } {
  const sizes = netSizes(mine);
  const read = [...mine.parts].flatMap(([part, pins]) => {
    if (!isExactly(pins, ['1', 'C', '2']) || !isExactly(theirs.parts.get(part), ['1', '2'])) return [];
    const open = ['1', '2'].filter((pin) => sizes.get(mine.netOf.get(keyOf(part, pin))!) === 1);
    return open.length === 1 ? [{ part, key: keyOf(part, open[0]!), common: keyOf(part, 'C') }] : [];
  });
  const spare = read.flatMap(({ key }) => mine.written.get(key)!);
  for (const { part, key, common } of read) {
    mine.written.set(key, mine.written.get(common)!);
    mine.netOf.set(key, mine.netOf.get(common)!);
    mine.written.delete(common);
    mine.netOf.delete(common);
    mine.parts.set(part, new Set(['1', '2']));
  }
  return { parts: read.map(({ part }) => part), spare };
}

/**
 * つまみのある可変抵抗を、相手の図の 2 端子の可変抵抗 (`1` `2`) に読み替える。
 * 使わない端が開いているか、つまみとつないであるときだけ。残る 2 本はほかに読みようが無い。
 */
function readRheostat(mine: Side, theirs: Side, parts: PartsTable): void {
  const sizes = netSizes(mine);
  for (const [part, pins] of [...mine.parts]) {
    if (parts.get(part) === undefined || !isExactly(pins, ['1', 'wiper', '2']) || !isExactly(theirs.parts.get(part), ['1', '2'])) continue;
    const netOf = (pin: string): number => mine.netOf.get(keyOf(part, pin))!;
    const idle = ['1', '2'].find((pin) => sizes.get(netOf(pin)) === 1 || netOf(pin) === netOf('wiper'));
    if (idle === undefined) continue;
    const wiper = keyOf(part, 'wiper');
    mine.written.set(keyOf(part, idle), mine.written.get(wiper)!);
    mine.netOf.set(keyOf(part, idle), netOf('wiper'));
    mine.written.delete(wiper);
    mine.netOf.delete(wiper);
    mine.parts.set(part, new Set(['1', '2']));
  }
}

/** ネット → そこにいるピンの数 (比べから外した物も含む)。1 本なら、その図ではどこにもつながっていない。 */
function netSizes(side: Side): Map<number, number> {
  const count = new Map<number, number>();
  for (const net of side.netOf.values()) count.set(net, (count.get(net) ?? 0) + 1);
  return count;
}

/** ピンのある部品か (`ground` の記号やラベルは点が無い)。 */
const hasPins = ({ pins }: PartPins): boolean => pins.length > 0;

/**
 * 文面に並べる数の上限。40 ピンのマイコンボードが片方にしか無いと 1 行が画面を埋めるので、頭だけ出して残りは数で言う。
 * **結果 (`Comparison`) は切らない** — 全部は構造化した結果 (MCP) と `--json` (CLI) にある。
 */
const LIST_MAX = 12;

const brief = (items: readonly string[], unit: string, joint = ', '): string =>
  (items.length <= LIST_MAX ? items.join(joint) : `${items.slice(0, LIST_MAX).join(joint)} ほか ${items.length - LIST_MAX} ${unit}`);

const partPins = ({ part, pins }: PartPins): string => (pins.length === 0 ? part : `${part} (${brief(pins, '本', ' ')})`);

/** ピンの呼び名の並び。番号は数の順 (`2` は `10` の前)、それ以外は字の順 (`+` は `-` の前)。 */
function pinOrder(a: string, b: string): number {
  const one = Number.parseInt(a, 10);
  const two = Number.parseInt(b, 10);
  if (Number.isFinite(one) && Number.isFinite(two) && one !== two) return one - two;
  return a < b ? -1 : a > b ? 1 : 0;
}

const sortedPins = (pins: readonly string[]): string[] => [...pins].sort(pinOrder);

const sorted = (names: Iterable<string>): string[] => [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

/** 部品の種類から決まることを、比べる前にまとめる。部品を渡されなければ空。 */
function knownOf(base: readonly ComparedNet[], here: readonly ComparedNet[], parts: CompareOptions['parts'], told: Renames): {
  readonly nets: readonly ComparedNet[]; readonly base: Known; readonly here: Known; readonly renamed: readonly RenamedPart[]; readonly volts: readonly ValueMismatch[];
} {
  if (parts === undefined) return { nets: base, base: NOTHING_KNOWN, here: NOTHING_KNOWN, renamed: [], volts: [] };
  const baseParts = partsTable(parts.base);
  const written = partsTable(parts.here);
  // same で教わった部品には、名前の違いも電源の読みも当てない (教わったとおりに比べる)。
  const isTold = (id: string): boolean => [...told.parts, ...told.pins].some(([name, to]) => split(name).part === id || split(to).part === id);
  const isToldRef = (ref: string): boolean => isTold(split(ref).part);
  const renamed = renamedParts(baseParts, written).filter((one) => !isTold(one.base) && !isTold(one.here));
  const nameOf = new Map([...renamed.map((one) => [one.here, one.base] as const), ...told.parts]);
  const hereParts = partsTable([...written.values()].map((part) => ({ ...part, id: nameOf.get(part.id) ?? part.id })));
  // 電源と計器は、この図の名前のまま読む (名前の違う部品だけ、基準の名前に直してから見る)。
  const spelled = here.map((net) => ({ name: net.name, refs: net.refs.map((ref) => {
    const { part, pin } = split(ref);
    return pin === '' || !nameOf.has(part) ? ref : `${nameOf.get(part)!}.${pin}`;
  }) }));
  const original = new Map(here.flatMap((net, index) => net.refs.map((ref, at) => [spelled[index]!.refs[at]!, ref] as const)));
  const nets = withoutAmmeters(base, baseParts, hereParts, isTold);
  const channels = channelPairs({ nets, parts: baseParts }, { nets: spelled, parts: hereParts });
  const supply = supplyLinks({ nets, parts: baseParts }, { nets: spelled, parts: hereParts });
  const links = supply.links.filter(({ ref }) => !isToldRef(ref) && !isTold(split(original.get(ref)!).part) && !channels.pairs.has(ref));
  const pairs = [...channels.pairs].filter(([ref, key]) => !isToldRef(ref) && !isTold(key.part));
  return {
    nets,
    base: {
      parts: baseParts, named: new Map(), added: links,
      hidden: new Set([...(links.length === 0 ? [] : supply.symbols), ...channels.dropped].filter((ref) => !isToldRef(ref))),
    },
    here: {
      parts: hereParts, hidden: new Set(), added: [],
      named: new Map([...links.map(({ ref }) => [original.get(ref)!, supplyKey(ref)] as const), ...pairs.map(([ref, key]) => [original.get(ref)!, key] as const)]),
    },
    renamed,
    volts: supply.values.filter(({ part }) => !isTold(part)),
  };
}

/** オペアンプの記号に、この図の IC の中の 1 回路を当てる。余りの回路は比べから外して返す。 */
function readOpamps(base: Side, here: Side, parts: PartsTable): readonly string[] {
  const near = (side: Side) => {
    const groups = groupsOf(side.netOf, [...side.netOf.keys()]);
    return (part: string, pin: string): PinKey[] => {
      const net = side.netOf.get(keyOf(part, pin));
      return net === undefined ? [] : groups.get(net)!.filter((key) => key !== keyOf(part, pin)).map(readKey);
    };
  };
  const { pins, spare } = opampPins({ parts, pins: base.parts, near: near(base) }, { pins: here.parts, near: near(here) });
  const take = ({ part, pin }: PinKey): { readonly refs: string[]; readonly net: number } => {
    const key = keyOf(part, pin);
    const taken = { refs: here.written.get(key)!, net: here.netOf.get(key)! };
    here.written.delete(key);
    here.netOf.delete(key);
    const rest = here.parts.get(part)!;
    rest.delete(pin);
    here.pinNames.set(part, here.pinNames.get(part)!.filter((name) => !taken.refs.some((ref) => split(ref).pin === name)));
    if (rest.size === 0) here.parts.delete(part);
    return taken;
  };
  const left = spare.flatMap((pin) => take(pin).refs);
  const moved = pins.map(({ from, to }) => ({ to, ...take(from) }));
  for (const { to, refs, net } of moved) {
    here.written.set(keyOf(to.part, to.pin), refs);
    here.netOf.set(keyOf(to.part, to.pin), net);
    here.parts.set(to.part, (here.parts.get(to.part) ?? new Set()).add(to.pin));
    here.pinNames.set(to.part, [...(here.pinNames.get(to.part) ?? []), to.pin]);
  }
  return left;
}

/** 基準の図 `base` と、もう 1 枚 `here` を突き合わせる。 */
export function compareNetlists(
  base: readonly ComparedNet[], here: readonly ComparedNet[], options: CompareOptions = {},
): Comparison {
  const told = readSame(options.same ?? []);
  const known = knownOf(base, here, options.parts, told);
  const renames: Renames = { ...told, parts: new Map([...known.renamed.map(({ base: to, here: name }) => [name, to] as const), ...told.parts]) };
  const used = new Set<string>();
  const baseSide = sideOf(known.nets, null, used, known.base);
  const hereSide = sideOf(here, renames, used, { ...known.here, mates: baseSide.parts });
  // 基板図を基準にした突き合わせでは、記号がこの図の側にある。
  const spareUnits = [...readOpamps(baseSide, hereSide, known.base.parts), ...readOpamps(hereSide, baseSide, known.here.parts)];

  const unused = [...renames.unread];
  for (const [name, to] of told.parts) {
    if (!used.has(`part:${name}`)) unused.push(`${to}=${name}: この図に ${name} という部品がありません`);
    else if (!baseSide.parts.has(to)) unused.push(`${to}=${name}: 基準の図に ${to} という部品がありません`);
  }
  for (const [name, to] of renames.pins) {
    if (!used.has(`pin:${name}`)) unused.push(`${to}=${name}: この図に ${name} というピンがありません${hereNameHint(renames, to, name)}`);
    else if (!baseSide.written.has(keyOf(split(to).part, split(to).pin))) unused.push(`${to}=${name}: 基準の図に ${to} というピンがありません`);
  }

  const only = (mine: Side, theirs: Side): PartPins[] =>
    sorted([...mine.parts.keys()].filter((part) => part !== SUPPLY && !theirs.parts.has(part)))
      .map((part) => ({ part, pins: sortedPins((mine.pinNames.get(part) ?? []).filter((pin) => pin !== '')) }));
  const onlyBase = only(baseSide, hereSide);
  const onlyHere = only(hereSide, baseSide);

  readRheostat(hereSide, baseSide, known.here.parts);
  readRheostat(baseSide, hereSide, known.base.parts);
  const changed = [readChangeover(hereSide, baseSide), readChangeover(baseSide, hereSide)];
  const common: string[] = [];
  const unnamed: PartNames[] = [];
  const looseBase: string[] = [];
  const looseHere: string[] = [];
  const free: string[] = [];
  const hereSizesAll = netSizes(hereSide);
  for (const [part, mine] of baseSide.parts) {
    const theirs = hereSide.parts.get(part);
    if (theirs === undefined) continue;
    const both = [...mine].filter((pin) => theirs.has(pin));
    if (both.length === 0) {
      unnamed.push({ part, base: sortedPins(baseSide.pinNames.get(part) ?? []), here: sortedPins(hereSide.pinNames.get(part) ?? []) });
      continue;
    }
    for (const pin of both) common.push(keyOf(part, pin));
    for (const pin of mine) if (!theirs.has(pin)) looseBase.push(...baseSide.written.get(keyOf(part, pin))!);
    for (const pin of theirs) {
      if (mine.has(pin)) continue;
      // 種類の分かる部品の、つないでいないピン (ボードの空きピン) は、基準の図に出てこないのがふつう。
      const isFree = known.here.parts.has(part) && hereSizesAll.get(hereSide.netOf.get(keyOf(part, pin))!) === 1;
      (isFree ? free : looseHere).push(...hereSide.written.get(keyOf(part, pin))!);
    }
  }

  const isEitherWay = (part: string): boolean => {
    const [one, other] = [known.base.parts.get(part), known.here.parts.get(part)];
    return one !== undefined && other !== undefined && ((isSymmetric(one) && isSymmetric(other)) || lanesOf(one, baseSide.parts.get(part)!).length > 0);
  };
  const flipped = unflip(baseSide, hereSide, common, known.base.parts)
    .filter((part) => !changed.some(({ parts }) => parts.includes(part)) && !isEitherWay(part));

  // 基準の組とこの図の組を、同じピンを持つものどうしでつないで島に分ける。
  // 島が「基準 1 つ・この図 1 つ」なら同じ組。それ以外は合わない所 1 つ。
  const baseGroups = groupsOf(baseSide.netOf, common);
  const hereGroups = groupsOf(hereSide.netOf, common);
  const seenBase = new Set<number>();
  const mismatches: NetMismatch[] = [];
  const alone: string[] = [];
  const idle: string[] = [];
  const baseSizes = netSizes(baseSide);
  const hereSizes = netSizes(hereSide);
  const single = (key: string): boolean =>
    baseSizes.get(baseSide.netOf.get(key)!) === 1 && hereSizes.get(hereSide.netOf.get(key)!) === 1;
  let matched = 0;
  // 組の中は、その図のネットリストに出てきた順に並べる (check の出力と見比べやすい)。
  const namesIn = (side: Side) => {
    const order = new Map([...side.written.keys()].map((key, index) => [key, index]));
    return (keys: readonly string[]): string[] =>
      [...keys].sort((a, b) => order.get(a)! - order.get(b)!).flatMap((key) => side.written.get(key)!);
  };
  const baseNames = namesIn(baseSide);
  const hereNames = namesIn(hereSide);
  for (const start of baseGroups.keys()) {
    if (seenBase.has(start)) continue;
    const islandBase: number[] = [];
    const islandHere = new Set<number>();
    const queue = [start];
    seenBase.add(start);
    while (queue.length > 0) {
      const net = queue.pop()!;
      islandBase.push(net);
      for (const key of baseGroups.get(net)!) {
        const other = hereSide.netOf.get(key)!;
        if (islandHere.has(other)) continue;
        islandHere.add(other);
        for (const back of hereGroups.get(other)!) {
          const again = baseSide.netOf.get(back)!;
          if (seenBase.has(again)) continue;
          seenBase.add(again);
          queue.push(again);
        }
      }
    }
    if (islandBase.length === 1 && islandHere.size === 1) {
      const keys = baseGroups.get(islandBase[0]!)!;
      if (keys.length >= 2) matched += 1;
      else if (single(keys[0]!)) idle.push(...baseNames(keys));
      else alone.push(...baseNames(keys));
      continue;
    }
    mismatches.push({
      base: islandBase.sort((a, b) => a - b).map((net) => baseNames(baseGroups.get(net)!)),
      here: [...islandHere].sort((a, b) => a - b).map((net) => hereNames(hereGroups.get(net)!)),
    });
  }

  /** 同じ 2 つのネットの間にある、基準に無い部品 (並列にして値を作った物)。 */
  const netsOf = (id: string): string => [...hereSide.parts.get(id) ?? []].map((pin) => hereSide.netOf.get(keyOf(id, pin))!).sort((a, b) => a - b).join(' ');
  const besideOf = (id: string): ComparedPart[] => [...known.here.parts.values()].filter((one) =>
    !known.base.parts.has(one.id) && hereSide.parts.get(one.id)?.size === 2 && netsOf(one.id) === netsOf(id));
  const values = [...known.volts, ...[...known.base.parts.values()].flatMap((part) => {
    const other = known.here.parts.get(part.id);
    return other !== undefined && differsInValue(part, other, besideOf(part.id)) ? [{ part: part.id, base: part.value!, here: other.value! }] : [];
  })];
  const missing = sorted(missingParts(known.base.parts, known.here.parts));

  return {
    ok: mismatches.length === 0 && flipped.length === 0 && values.length === 0 && missing.length === 0 && matched > 0,
    complete: !onlyBase.some(hasPins) && !onlyHere.some((one) => hasPins(one) && !isProbe(known.here.parts.get(one.part), one.pins)) && unnamed.length === 0
      && looseBase.length === 0 && looseHere.length === 0 && alone.length === 0,
    matched,
    mismatches,
    flipped: sorted(flipped),
    onlyBase,
    onlyHere,
    unnamed,
    loose: { base: looseBase, here: looseHere },
    alone,
    idle: [...idle, ...free],
    values,
    missing,
    renamed: known.renamed,
    spare: [...changed.flatMap(({ spare }) => spare), ...spareUnits],
    unused,
  };
}

const group = (refs: readonly string[]): string => `{ ${refs.join(', ')} }`;

/**
 * 突き合わせの結果を、人と AI が読む行にする。**CLI と MCP が同じ字を言う**ように、言い方はここ 1 か所に置く。
 * 1 行目は結論。合わない所は「基準ではこう、この図ではこう」を並べる。
 */
export function comparisonLines(baseLabel: string, hereLabel: string, result: Comparison): string[] {
  const lines: string[] = [];
  const verdict = result.mismatches.length > 0
    ? `合わない所が ${result.mismatches.length} つあります`
    : result.matched === 0
      ? '比べられるネットがありませんでした'
      : result.flipped.length > 0
        ? '組は合いましたが、ピンが入れ替わっている部品があります'
        : result.missing.length > 0
          ? 'つなぎ方は合いましたが、この図に無い部品があります'
          : result.values.length > 0
            ? 'つなぎ方は合いましたが、値の違う部品があります'
            : result.complete
              ? '同じ回路です'
              : '比べた所は合いました。比べなかった物があります';
  lines.push(`${hereLabel} を ${baseLabel} と突き合わせました: ${verdict} (合ったネット ${result.matched})`);
  result.mismatches.forEach((mismatch, index) => {
    lines.push(`  合わない所 ${index + 1}:`);
    lines.push(`    基準  : ${mismatch.base.map(group).join(' と ')}`);
    lines.push(`    この図: ${mismatch.here.map(group).join(' と ')}`);
  });
  if (result.flipped.length > 0) {
    lines.push(`  2 本のピンが入れ替わっている部品: ${result.flipped.join(', ')}`);
    lines.push('    抵抗のように向きの無い部品なら同じ回路です。LED・ダイオード・電解コンデンサなら逆向きなので、穴を書く順を基準に合わせます');
  }
  if (result.missing.length > 0) lines.push(`  この図に無い部品: ${brief(result.missing, '個')} (基準にはあります。載せ忘れなら足します)`);
  if (result.values.length > 0) lines.push(`  値が違う部品: ${brief(result.values.map(({ part, base, here }) => `${part} (基準 ${base} / この図 ${here})`), '個')}`);
  if (result.renamed.length > 0) lines.push(`  名前が違う同じ部品として比べた物: ${result.renamed.map(({ base, here }) => `${base} と ${here}`).join(', ')}`);
  const others = result.onlyBase.filter(({ part }) => !result.missing.includes(part));
  if (others.length > 0) lines.push(`  基準にしか無いので比べなかった部品: ${brief(others.map(partPins), '個')}`);
  if (result.onlyHere.length > 0) lines.push(`  この図にしか無いので比べなかった部品: ${brief(result.onlyHere.map(partPins), '個')}`);
  for (const { part, base, here } of result.unnamed) {
    lines.push(`  ピンの呼び名が合わないので比べなかった部品: ${part} (基準 ${base.join(' ')} / この図 ${here.join(' ')})`);
  }
  if (result.loose.base.length > 0) lines.push(`  基準にしか出てこないピン: ${brief(result.loose.base, '本')}`);
  if (result.loose.here.length > 0) lines.push(`  この図にしか出てこないピン: ${brief(result.loose.here, '本')}`);
  if (result.alone.length > 0) lines.push(`  相手が比べから外れたので確かめられなかったピン: ${brief(result.alone, '本')}`);
  if (result.idle.length > 0) lines.push(`  どちらの図でも、どこにもつながっていないピン: ${brief(result.idle, '本')}`);
  if (result.spare.length > 0) lines.push(`  使っていない接点や、IC の余りの回路 (比べから外しました): ${brief(result.spare, '本')}`);
  if (result.unnamed.length > 0 || (result.onlyBase.some(hasPins) && result.onlyHere.some(hasPins))) {
    lines.push('    呼び名の違う同じ物は same で教えると比べられます (部品 U1=MCU、ピン U1.Vout=U1.3。左が基準の名前)');
  }
  for (const entry of result.unused) lines.push(`  使えなかった same: ${entry}`);
  return lines;
}
