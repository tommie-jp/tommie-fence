import { scenesOfBreadboard, wiringsOfBreadboard } from 'breadboard-fence/src/core';
import type { BoardPart, BoardWiring } from 'breadboard-fence/src/core';
import { checkFence, rowsOf } from 'fence-check';
import type { CardTable } from 'fence-kit';
import { boardDoubtsOf, boardTipsOf } from '../boardTips.ts';
import { runFigure } from '../cores.ts';
import { anneal } from './solve.ts';
import { intentOf, signatureOf, wireLinesOf, withoutWires } from './intent.ts';
import type { Intent } from './intent.ts';
import type { FixedPin, Half, Lead, NetId, Problem, Solution } from './solve.ts';

/**
 * 崩れの多いブレッドボード図の、**置き方の案**。つなぎ方と IC の場所はそのままで、2 ピンの部品の穴と線だけを並べ直す。
 *
 * 言葉の助言だけでは、線の混んだ図を直しきれない AI がある (ベンチマークの 555 の題で、つなぎ方は正しいまま、
 * 崩れが 25 件残った)。案は**本物のコアで読み直し**、ネットが元と同じで、崩れが減ったものだけを返す。
 * 扱えない形の図 (重ねた基板・レールの無い基板・信号の出る機器など) では、黙って null を返す — 案が無くても検査の結果は変わらない。
 */
export type Tidied = {
  readonly source: string;
  /** 崩れと見た目の助言の件数。 */
  readonly before: number;
  readonly after: number;
  /** つなぎ方を何から読んだか。`pins` は、ピンの名前だけで書いた線 (`intent.ts`)。 */
  readonly basis: 'drawing' | 'pins';
};

const ROWS = 'abcdefghij';
const HOLE = /^([a-j])(\d+)$/;
const PLUS = /^(\+|OUT\+|V\+)$/;
const MINUS = /^([-−]|OUT-|V-|GND)$/;
const COLUMNS: Readonly<Record<string, number>> = { half: 30, full: 63 };
/** 探す広さ。長い基板でも、部品は左に寄せて組む。 */
const SEARCH_COLUMNS = 34;
/** 崩れがこれより少なく、見た目の助言も無い図は、書いた人の置き方のままにする。 */
const WORTH = 3;
const SEEDS = 10;
const STEPS = 2500;
const LINE_COLORS = ['yellow', 'green', 'orange', 'purple', 'white'] as const;

const holeOf = (row: number, col: number): string => `${ROWS[row]}${col}`;

function spotOf(hole: string | null): { readonly row: number; readonly col: number } | null {
  const found = HOLE.exec(hole ?? '');
  return found === null ? null : { row: ROWS.indexOf(found[1]!), col: Number(found[2]) };
}

/** 図の本文を、部品・線・そのほかに分けて見る。書き替える行だけを差し替え、残りは書いたまま返す。 */
type Text = { readonly lines: readonly string[]; readonly wires: readonly [number, number]; readonly cols: number };

function textOf(source: string): Text | null {
  const lines = source.replace(/\n+$/, '').split('\n');
  const board = lines.flatMap((line) => /^board:\s*(\w+)\s*(?:#.*)?$/.exec(line)?.[1] ?? [])[0];
  const hasBoard = lines.some((line) => /^board:/.test(line));
  const cols = hasBoard ? COLUMNS[board ?? ''] : COLUMNS.half;
  const found = wireLinesOf(lines);
  if (cols === undefined || found === null) return null;
  const { start, end } = found;
  // 部品と線のほかに穴の番地を書いた図 (注釈など) は、動かすと指す先がずれる。
  const parts = lines.findIndex((line) => /^parts:/.test(line));
  const partsEnd = lines.findIndex((line, index) => index > parts && /^[A-Za-z]/.test(line));
  const isOutside = (index: number): boolean => !(index >= start && index < end) && !(index >= parts && index < (partsEnd < 0 ? lines.length : partsEnd));
  if (parts < 0 || lines.some((line, index) => isOutside(index) && !/^\s*(#|title:)/.test(line) && /\b[a-j]\d{1,2}\b/.test(line))) return null;
  return { lines, wires: [start, end], cols };
}

const isMovable = ({ kind, pins }: BoardPart): boolean => kind === 'two-lead' && pins.length === 2 && pins.every(({ hole }) => spotOf(hole) !== null);

/** 部品の長さの候補。抵抗は 4〜5 列、短い部品は 2〜3 列。 */
function spansOf({ type }: BoardPart): readonly number[] {
  if (/^(resistor|inductor|diode)/.test(type)) return [4, 5];
  return /^capacitor\/electrolytic/.test(type) ? [3, 2] : /^led/.test(type) ? [2] : [2, 3];
}

type Setup = { readonly problem: Problem; readonly movable: readonly BoardPart[]; readonly feeds: readonly string[] };

function setupOf(wiring: BoardWiring, cols: number): Setup | null {
  const { parts, nets } = wiring;
  if (!wiring.rails) return null;
  const netOf = (ref: string): NetId => nets.findIndex(({ refs }) => refs.includes(ref));
  const rails = new Map<NetId, '+' | '-'>();
  let isMixed = false;
  const feed = (net: NetId, sign: '+' | '-'): void => {
    // + と − が同じネット、または + が 2 種類ある図は、レールの割り当てから考え直しになるので触らない。
    if ((rails.get(net) ?? sign) !== sign || [...rails].some(([other, had]) => had === sign && other !== net)) isMixed = true;
    rails.set(net, sign);
  };
  nets.forEach(({ strips, refs }, index) => {
    if (refs.length > 0) for (const strip of strips) if (strip.includes('rail:')) feed(index, strip.includes('rail:+') ? '+' : '-');
  });
  const devices = parts.filter(({ kind }) => kind === 'device');
  if (devices.length > 1) return null;
  const feeds: string[] = [];
  for (const { id, pins } of devices) {
    for (const { name } of pins) {
      const sign = PLUS.test(name) ? '+' : MINUS.test(name) ? '-' : null;
      if (sign === null) return null;
      feed(netOf(`${id}.${name}`), sign);
      feeds.push(sign === '+' ? `${id}.${name} -- +t1 red` : `${id}.${name} -- -t2 black`);
    }
  }
  const movable = parts.filter(isMovable);
  const fixed = parts.filter((part) => !isMovable(part) && part.kind !== 'device');
  const spots = fixed.map(({ id, pins }) => pins.map(({ name, hole }) => ({ ref: `${id}.${name}`, spot: spotOf(hole) })));
  if (isMixed || movable.length === 0 || spots.flat().some(({ spot }) => spot === null)) return null;
  const pinsAt: FixedPin[] = spots.flat().map(({ ref, spot }) => ({ half: (spot!.row < 5 ? 0 : 1) as Half, ...spot!, net: netOf(ref) }));
  const bodies = spots.map((pins) => {
    const [rows, across] = [pins.map(({ spot }) => spot!.row), pins.map(({ spot }) => spot!.col)];
    return { rows: [Math.min(...rows), Math.max(...rows)] as const, cols: [Math.min(...across), Math.max(...across)] as const };
  });
  const leads: Lead[] = movable.map((part) => ({
    id: part.id, spans: spansOf(part), nets: [netOf(`${part.id}.${part.pins[0]!.name}`), netOf(`${part.id}.${part.pins[1]!.name}`)],
  }));
  const last = Math.min(cols - 3, Math.max(SEARCH_COLUMNS, ...pinsAt.map(({ col }) => col + 6)));
  return { problem: { cols: [4, last], pins: pinsAt, bodies, leads, rails }, movable, feeds };
}

/** 案を本文に書く。部品の行は穴だけを替え、線は丸ごと書き直す。書き替える行が見つからなければ null。 */
function written({ lines, wires, cols }: Text, { problem, movable, feeds }: Setup, solution: Solution): string | null {
  const next = new Map<number, string>();
  for (const [index, { id, pins }] of movable.entries()) {
    const at = lines.findIndex((line) => /^\s/.test(line) && line.trimStart().startsWith(`${id}:`));
    const line = lines[at];
    const { row, left, span, flipped } = solution.places[index]!;
    const holes = new Map([[pins[0]!.hole!, holeOf(row, flipped ? left + span : left)], [pins[1]!.hole!, holeOf(row, flipped ? left : left + span)]]);
    if (line === undefined || [...holes.keys()].some((hole) => !new RegExp(`\\b${hole}\\b`).test(line))) return null;
    next.set(at, line.replace(/\b[a-j]\d+\b/g, (hole) => holes.get(hole) ?? hole).replace(/\s+cap=(above|below)\b/, ''));
  }
  const signOf = (net: NetId): '+' | '-' => problem.rails.get(net)!;
  const under = (['+', '-'] as const).filter((sign) => solution.drops.some(({ net, half }) => half === 1 && signOf(net) === sign));
  const colors = [...new Set(solution.jumpers.map(({ net }) => net))];
  const drawn = [
    ...feeds,
    ...under.map((sign) => (sign === '+' ? `+t${cols - 1} -- +b${cols - 1} red` : `-t${cols} -- -b${cols} black`)),
    ...[...solution.drops].sort((a, b) => a.half - b.half || a.col - b.col).map(({ net, half, col }) =>
      `${signOf(net)}${half === 0 ? 't' : 'b'}${col} -- ${half === 0 ? 'a' : 'j'}${col} ${signOf(net) === '+' ? 'red' : 'black'}`),
    ...solution.jumpers.map(({ net, from, to }) => `${holeOf(...from)} -- ${holeOf(...to)} ${LINE_COLORS[colors.indexOf(net) % LINE_COLORS.length]}`),
  ];
  return [...lines.slice(0, wires[0] + 1).map((line, index) => next.get(index) ?? line), ...drawn.map((wire) => `  - ${wire}`),
    ...lines.slice(wires[1]).map((line, index) => next.get(index + wires[1]) ?? line)].join('\n');
}

const NAME = '図';

/** ネットの組。レールの名前は案で変わる (下のレールを足すことがある) ので、部品のピンだけで比べる。 */
function groupsOf(source: string, cards: CardTable | undefined): string | null {
  const ran = runFigure('breadboard', source, { label: NAME, offset: 0, ...(cards === undefined ? {} : { cards }) });
  if (ran.failed > 0) return null;
  return signatureOf(ran.netlist.map(({ refs }) => refs));
}

export function flawsOf(source: string, cards: CardTable | undefined): number {
  const makers = { breadboard: (text: string) => scenesOfBreadboard(text, cards === undefined ? {} : { cards }) };
  return rowsOf(checkFence(NAME, { fence: 'breadboard', source, line: 0 }, makers as Parameters<typeof checkFence>[2])).length;
}

/** 案を図に添える行。 */
export const tidiedLines = (kind: string, tidied: Tidied | null): string[] => (tidied === null ? [] : [
  tidied.basis === 'pins' ? '  置き方の案 (ピンの名前で書いたつなぎ方のとおり):' : `  置き方の案 (つなぎ方はそのままで、崩れ ${tidied.before} → ${tidied.after} 件):`,
  ...[`\`\`\`${kind === 'perfboard' ? 'perf' : 'bread'}`, ...tidied.source.split('\n'), '```'].map((line) => `    ${line}`),
]);

/** 案があることと、使い方の 1 行。 */
export const tidiedNote = (tidied: Tidied): string =>
  `**${tidied.basis === 'pins' ? 'ピンの名前で書いたつなぎ方のとおりに、部品の穴と線を全部決めた図を' : `つなぎ方はそのままで、崩れを ${tidied.before} → ${tidied.after} 件に減らした置き方の案を`}、図の tidied.source に付けました。** `
  + '自分で置き直さず、フェンスの中身をこの全文に差し替えて、もう一度 fence_check に渡します';

type Plan = { readonly wiring: BoardWiring; readonly groups: string; readonly basis: Tidied['basis'] };

/** ピンの名前だけで書いた図の、つなぎ方。読めない端があれば `unknown` に入る。ふつうの図は null。 */
export function boardIntentOf(source: string, cards?: CardTable): (Intent & { readonly wiring: BoardWiring }) | null {
  const [wiring, ...others] = wiringsOfBreadboard(withoutWires(source), cards === undefined ? {} : { cards });
  if (wiring === undefined || others.length > 0) return null;
  const intent = intentOf(source, wiring.parts.map(({ id, pins }) => ({ id, names: pins.map(({ name }) => name) })));
  return intent === null ? null : { ...intent, wiring };
}

function planOf(source: string, cards: CardTable | undefined): Plan | null {
  const intent = boardIntentOf(source, cards);
  if (intent !== null) {
    if (intent.unknown.length > 0) return null;
    const nets = intent.groups.map((group, index) => ({
      name: `N${index}`, refs: group.filter((ref) => !ref.startsWith('rail:')), strips: group.filter((ref) => ref.startsWith('rail:')),
    }));
    return { wiring: { ...intent.wiring, nets }, groups: signatureOf(intent.groups), basis: 'pins' };
  }
  const wirings = wiringsOfBreadboard(source, cards === undefined ? {} : { cards });
  const groups = groupsOf(source, cards);
  return wirings.length !== 1 || groups === null ? null : { wiring: wirings[0]!, groups, basis: 'drawing' };
}

export function tidiedOf(source: string, cards?: CardTable): Tidied | null {
  const text = textOf(source);
  const plan = text === null ? null : planOf(source, cards);
  if (text === null || plan === null) return null;
  const { groups, basis } = plan;
  const flaws = flawsOf(source, cards);
  const tips = basis === 'drawing' ? boardTipsOf(source, cards).length : 0;
  if (flaws < WORTH && tips === 0 && groupsOf(source, cards) === groups) return null;
  const before = flaws + tips;
  const setup = setupOf(plan.wiring, text.cols);
  if (setup === null) return null;
  const solutions = Array.from({ length: SEEDS }, (_, seed) => anneal(setup.problem, seed + 1, STEPS)).sort((a, b) => a.cost - b.cost);
  let best: Tidied | null = null;
  for (const solution of solutions.slice(0, 4)) {
    const next = written(text, setup, solution);
    if (next === null) return null;
    // ピンの名前から作った図の動かない所 (つなぎ方の間違い) は、案を確かめ直すときに言う。
    if (groupsOf(next, cards) !== groups || (basis === 'drawing' && boardDoubtsOf(next, cards).length > 0)) continue;
    const after = flawsOf(next, cards) + boardTipsOf(next, cards).length;
    if (after < (best?.after ?? (basis === 'pins' ? Infinity : before))) best = { source: next, before, after, basis };
    if (after === 0) break;
  }
  return best;
}
