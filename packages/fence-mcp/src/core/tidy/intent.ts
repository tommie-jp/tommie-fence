import { dropComment } from 'fence-kit';

/**
 * **ピンの名前だけで書いた線**を読む (`- U1.TRIG -- U1.THRES`、`- +t -- U1.VCC`)。
 *
 * 穴を数えて線を引くと、1 列の数え違いで短絡や断線になる。つなぎたいピンの名前だけを書いてあれば、つなぎ方は穴の番地に
 * 左右されずに決まるので、置き方は案 (`tidy.ts` `perf.ts`) が全部決められる。線のどれかの端に穴の番地があれば null。
 */
export type PinNames = readonly { readonly id: string; readonly names: readonly string[] }[];
export type Group = readonly string[];
export type Intent = {
  /** つながっているピンの組 (`ID.ピン名`)。レールは `rail:+` `rail:-`。相手のいないピンも 1 つの組。 */
  readonly groups: readonly Group[];
  /** 読めなかった端 (無い部品・無いピン)。 */
  readonly unknown: readonly string[];
  /** 読めた線 (両端のピンと、書いたままの字)。 */
  readonly wires: readonly IntentWire[];
};
export type IntentWire = { readonly from: string; readonly to: string; readonly text: string };

const REF = /^([\w-]+)\.(\S+)$/;
const RAIL = /^([+-])[tb]?\d*$/;
const WIRE = /^\s*-\s+["']?(\S+)\s+--\s+([^\s"']+)["']?(?:\s+\S+)?\s*$/;
/** 向きのある 2 ピンの部品の、1 番・2 番の別の呼び方。 */
const ALIASES: Readonly<Record<string, number>> = { A: 0, K: 1, C: 1, '+': 0, '-': 1, 1: 0, 2: 1 };

/** `wires:` の中の行と、その範囲 (見出しの行の番号と、次の見出しの番号)。 */
export function wireLinesOf(lines: readonly string[]): { readonly start: number; readonly end: number } | null {
  const start = lines.findIndex((line) => /^wires:\s*(?:#.*)?$/.test(line));
  const next = lines.findIndex((line, index) => index > start && /^[A-Za-z]/.test(line));
  return start < 0 ? null : { start, end: next < 0 ? lines.length : next };
}

/** 線を全部除いた図。線が読めない図でも、部品の穴とピンの名前は引ける。 */
export function withoutWires(source: string): string {
  const lines = source.split('\n');
  const found = wireLinesOf(lines);
  return found === null ? source : [...lines.slice(0, found.start), ...lines.slice(found.end)].join('\n');
}

export function intentOf(source: string, parts: PinNames): Intent | null {
  const all = source.replace(/\n+$/, '').split('\n');
  const found = wireLinesOf(all);
  return found === null ? null : readIntent(all.slice(found.start + 1, found.end), parts);
}

function readIntent(lines: readonly string[], parts: PinNames): Intent | null {
  const written = lines.filter((line) => !/^\s*(#|$)/.test(line)).map((line) => WIRE.exec(dropComment(line)));
  if (written.length === 0 || written.some((wire) => wire === null)) return null;
  const unknown: string[] = [];
  const nameOf = (end: string): string | null => {
    const rail = RAIL.exec(end);
    if (rail !== null) return `rail:${rail[1]}`;
    const [, id = '', pin = ''] = REF.exec(end) ?? [];
    const part = parts.find((one) => one.id === id);
    const name = part?.names.find((one) => one.toUpperCase() === pin.toUpperCase())
      ?? (/^\d+$/.test(pin) ? part?.names[Number(pin) - 1] : undefined)
      ?? (part?.names.length === 2 ? part.names[ALIASES[pin.toUpperCase()] ?? -1] : undefined);
    if (name === undefined) unknown.push(part === undefined ? `${end} (部品 ${id} が無い)` : `${end} (${id} のピンは ${part.names.join('・')})`);
    return name === undefined ? null : `${id}.${name}`;
  };
  const ends = written.map((wire) => [wire![1]!, wire![2]!] as const);
  if (ends.flat().some((end) => !REF.test(end) && !RAIL.test(end))) return null;
  let groups: Group[] = [...parts.flatMap(({ id, names }) => names.map((name) => [`${id}.${name}`])), ['rail:+'], ['rail:-']];
  const wires: IntentWire[] = [];
  for (const [from, to] of ends) {
    const [a, b] = [nameOf(from), nameOf(to)];
    if (a === null || b === null) continue;
    wires.push({ from: a, to: b, text: `${from} -- ${to}` });
    const joined = groups.filter((group) => group.includes(a) || group.includes(b));
    groups = [...groups.filter((group) => !joined.includes(group)), joined.flat()];
  }
  // 2 ピンの部品に線の来ていないピンがあれば、同じ列に挿してつないだ、ふつうの図。名前だけではつなぎ方が決まらない。
  const isLoose = groups.some((group) => group.length === 1 && parts.some(({ id, names }) => names.length === 2 && names.some((name) => group[0] === `${id}.${name}`)));
  return isLoose && unknown.length === 0 ? null : { groups, unknown: [...new Set(unknown)], wires };
}

/** ピンからピンまで、書いた線をたどった道。 */
function pathOf(wires: readonly IntentWire[], start: string, goal: string): readonly IntentWire[] {
  const paths = new Map<string, readonly IntentWire[]>([[start, []]]);
  // 見つけたピンを後ろへ足しながら回る。
  for (const [pin, path] of paths) {
    if (pin === goal) return path;
    for (const wire of wires) {
      const next = wire.from === pin ? wire.to : wire.to === pin ? wire.from : null;
      if (next !== null && !paths.has(next)) paths.set(next, [...path, wire]);
    }
  }
  return [];
}

/** 書いた線そのものが、2 ピンの部品か電源の両端を結んでいる所。穴の番地には関係しない。 */
export function shortsOf({ groups, wires }: Intent): string[] {
  const refs = groups.flat().filter((ref) => !ref.startsWith('rail:'));
  const idOf = (ref: string): string => ref.slice(0, ref.indexOf('.'));
  return [...new Set(refs.map(idOf))].flatMap((id) => {
    const [one, other, third] = refs.filter((ref) => idOf(ref) === id);
    if (one === undefined || other === undefined || third !== undefined) return [];
    if (!groups.some((group) => group.includes(one) && group.includes(other))) return [];
    const path = pathOf(wires, one, other).map(({ text }) => `「${text}」`).join(' → ');
    return [`${id} の両端が、書いた線でつながって短絡しています: ${path}。この中に、つなぐ相手を間違えた線があります`];
  });
}

/** 組の比べ方。レールは案で足すことがあるので、2 つ以上のピンのつながりだけを見る。 */
export const signatureOf = (groups: readonly Group[]): string => groups
  .map((refs) => refs.filter((ref) => !ref.startsWith('rail:') && ref.includes('.')).sort().join(' '))
  .filter((refs) => refs.includes(' ')).sort().join('\n');
