import type { CardTable } from 'fence-kit';
import { blockHolesOfPerfboard, scenesOfPerfboard, wiringOfPerfboard } from 'perfboard-fence/src/core';
import type { PerfWiring } from 'perfboard-fence/src/core';
import { checkFence, rowsOf } from 'fence-check';
import { runFigure } from '../cores.ts';
import { perfDoubtsOf } from '../perfDoubts.ts';
import { route, runsOf } from './route.ts';
import type { Body, Routed, Terminal } from './route.ts';
import { intentOf, signatureOf, wireLinesOf, withoutWires } from './intent.ts';
import type { Intent } from './intent.ts';
import { randomOf } from './solve.ts';
import type { NetId } from './solve.ts';
import type { Tidied } from './tidy.ts';

/**
 * 崩れの多いユニバーサル基板の図の、**置き方の案** (`tidy.ts` のブレッドボードと同じ考え)。つなぎ方・部品の値・電源の線はそのままで、
 * 部品の穴と線を並べ直す。はじめに線の長さの見積もりだけで置き場を探し、次に本当に線を引きながら詰める。
 * 案は本物のコアで読み直し、ネットが同じで、つなぎ忘れの検査に新しい件が出ず、崩れが減ったものだけを返す。
 */
const WORTH = 4;
const SEEDS = 3;
/** 残った崩れがこれ以下の案が出たら、探すのをやめる。IC のまわりの十字は、たいてい 2〜3 か所残る。 */
const GOOD = 2;
const ROUGH_STEPS = 12_000;
const FINE_STEPS = 1000;
const OVERLAP = 60;
/** 部品どうしの間に空ける穴。線と名札の通り道。 */
const MARGIN = 2;
/** 線を引きながら詰めるときの、はじめの温度と、置き場の近さの重み。過去の AI の図 7 枚で比べて決めた。 */
const FINE_HEAT = 40;
const ROUGH_WEIGHT = 0.5;
const POWER_COLORS = { '+': 'red', '-': 'black' } as const;
const LINE_COLORS = ['yellow', 'green', 'blue', 'orange', 'purple', 'white'] as const;

type Offset = { readonly row: number; readonly col: number };
/** 部品の姿 1 つ。左上の穴からのずれ。 */
type Shape = { readonly pins: readonly Offset[]; readonly height: number; readonly width: number };
type Item = { readonly id: string; readonly nets: readonly NetId[]; readonly shapes: readonly Shape[] };
type Place = { readonly shape: number; readonly row: number; readonly col: number };
type State = { readonly places: readonly Place[]; readonly order: readonly NetId[] };
type Setup = {
  readonly wiring: PerfWiring;
  readonly items: readonly Item[];
  readonly feeds: readonly Terminal[];
  readonly signs: ReadonlyMap<NetId, '+' | '-'>;
  readonly rows: number;
  readonly cols: number;
  /** 電源の線を新しく書くときの行。元の線を残すときは null。 */
  readonly feedLines: readonly string[] | null;
};

const spansOf = (type: string): readonly number[] => (
  /^(resistor|inductor|diode)/.test(type) ? [4] : /^(led|capacitor|photoresistor)/.test(type) ? [2, 3] : [3]);

const leadShapes = (type: string): Shape[] => spansOf(type).flatMap((span) => [
  { pins: [{ row: 0, col: 0 }, { row: 0, col: span }], height: 0, width: span },
  { pins: [{ row: 0, col: span }, { row: 0, col: 0 }], height: 0, width: span },
  { pins: [{ row: 0, col: 0 }, { row: span, col: 0 }], height: span, width: 0 },
  { pins: [{ row: span, col: 0 }, { row: 0, col: 0 }], height: span, width: 0 },
]);

/** 動かすときに、向きを変えずに平行に移す部品 (IC・トランジスタ・ボタンなど)。 */
function solidShape(pins: PerfWiring['parts'][number]['pins']): Shape {
  const [top, left] = [Math.min(...pins.map(({ row }) => row)), Math.min(...pins.map(({ col }) => col))];
  const moved = pins.map(({ row, col }) => ({ row: row - top, col: col - left }));
  return { pins: moved, height: Math.max(...moved.map(({ row }) => row)), width: Math.max(...moved.map(({ col }) => col)) };
}

/** 探す広さ。大きい基板でも、左上に寄せて組む。 */
const SEARCH = { rows: 24, cols: 26 } as const;
const MAX_ITEMS = 14;

function setupOf(wiring: PerfWiring, netlist: readonly { readonly refs: readonly string[] }[], feedLines: readonly string[] | null): Setup | null {
  if ( wiring.feeds.length === 0 || wiring.parts.length === 0 || wiring.parts.length > MAX_ITEMS) return null;
  const known = new Map(netlist.flatMap(({ refs }, index) => refs.map((ref) => [ref, index] as const)));
  let extra = netlist.length;
  // どこにもつながっていないピンも、穴は塞ぐ。
  const netOf = (ref: string): NetId => known.get(ref) ?? (extra += 1);
  const items = wiring.parts.map(({ id, type, pins }) => ({
    id, nets: pins.map(({ name }) => netOf(`${id}.${name}`)), shapes: pins.length === 2 ? leadShapes(type) : [solidShape(pins)],
  }));
  const signs = new Map<NetId, '+' | '-'>();
  for (const { ref } of wiring.feeds) {
    if (/\.(\+|OUT\+|V\+)$/.test(ref)) signs.set(netOf(ref), '+');
    else if (/\.([-−]|OUT-|GND)$/.test(ref)) signs.set(netOf(ref), '-');
  }
  return {
    wiring, items, signs, feedLines, feeds: wiring.feeds.map(({ ref, row, col }) => ({ row, col, net: netOf(ref) })),
    rows: Math.min(wiring.rows, SEARCH.rows), cols: Math.min(wiring.cols, SEARCH.cols),
  };
}

const terminalsOf = ({ items, feeds }: Setup, places: readonly Place[]): Terminal[] => [
  ...feeds,
  ...items.flatMap(({ nets, shapes }, index) => {
    const { shape, row, col } = places[index]!;
    return shapes[shape]!.pins.map((pin, at) => ({ row: row + pin.row, col: col + pin.col, net: nets[at]! }));
  }),
];

const bodiesOf = ({ items }: Setup, places: readonly Place[]): Body[] => items.map(({ shapes }, index) => {
  const { shape, row, col } = places[index]!;
  return { top: row, left: col, bottom: row + shapes[shape]!.height, right: col + shapes[shape]!.width };
});

/** 線を引かずに見る点数。部品の近さと、ネットを囲む箱の大きさ。 */
function roughCost(setup: Setup, places: readonly Place[]): number {
  const bodies = bodiesOf(setup, places);
  let cost = 0;
  bodies.forEach((one, index) => {
    for (let at = index + 1; at < bodies.length; at += 1) {
      const other = bodies[at]!;
      const across = Math.max(other.left - one.right, one.left - other.right);
      const down = Math.max(other.top - one.bottom, one.top - other.bottom);
      const gap = Math.max(across, down);
      if (gap <= MARGIN) cost += gap <= 0 ? OVERLAP * 4 : OVERLAP / 4 * (MARGIN + 1 - gap);
    }
    for (const { row, col } of setup.feeds) if (row >= one.top - 1 && row <= one.bottom + 1 && col >= one.left - 1 && col <= one.right + 1) cost += OVERLAP;
  });
  const boxes = new Map<NetId, [number, number, number, number]>();
  for (const { row, col, net } of terminalsOf(setup, places)) {
    const box = boxes.get(net);
    if (box === undefined) boxes.set(net, [row, row, col, col]);
    else [box[0], box[1], box[2], box[3]] = [Math.min(box[0], row), Math.max(box[1], row), Math.min(box[2], col), Math.max(box[3], col)];
  }
  for (const [top, bottom, left, right] of boxes.values()) cost += bottom - top + right - left;
  return cost;
}

function moved(setup: Setup, places: readonly Place[], random: () => number, reach: number): Place[] {
  const index = Math.floor(random() * places.length);
  const [old, { shapes }] = [places[index]!, setup.items[index]!];
  const shape = random() < 0.3 ? Math.floor(random() * shapes.length) : old.shape;
  const { height, width } = shapes[shape]!;
  const shift = (from: number, last: number): number => Math.max(2, Math.min(last, from + Math.round((random() * 2 - 1) * reach)));
  const place = { shape, row: shift(old.row, setup.rows - 1 - height), col: shift(old.col, setup.cols - 1 - width) };
  return places.map((other, at) => (at === index ? place : other));
}

const accepts = (random: () => number, now: number, next: number, heat: number): boolean => next <= now || random() < Math.exp((now - next) / heat);

function search(setup: Setup, seed: number): { readonly state: State; readonly routed: Routed } {
  const random = randomOf(seed);
  let places: readonly Place[] = setup.items.map(() => ({ shape: 0, row: 2, col: 2 }));
  let rough = roughCost(setup, places);
  for (let step = 0; step < ROUGH_STEPS; step += 1) {
    const cold = 1 - step / ROUGH_STEPS;
    const next = moved(setup, places, random, 2 + 14 * cold);
    const cost = roughCost(setup, next);
    if (accepts(random, rough, cost, 25 * cold ** 2 + 0.2)) [places, rough] = [next, cost];
  }
  const nets = [...new Set(terminalsOf(setup, places).map(({ net }) => net))];
  const draw = ({ places: at, order }: State): Routed => route(setup, terminalsOf(setup, at), bodiesOf(setup, at), order);
  const total = (state: State, routed: Routed): number => routed.cost + roughCost(setup, state.places) * ROUGH_WEIGHT;
  // 信号を先に引き、枝の多い電源と GND は残った所を回す。
  let here: State = { places, order: [...nets].sort((a, b) => Number(setup.signs.has(a)) - Number(setup.signs.has(b))) };
  let routed = draw(here);
  let best = { state: here, routed, cost: total(here, routed) };
  let cost = best.cost;
  for (let step = 0; step < FINE_STEPS; step += 1) {
    const cold = 1 - step / FINE_STEPS;
    const swap = Math.floor(random() * nets.length);
    const next: State = random() < 0.2
      ? { ...here, order: [here.order[swap]!, ...here.order.filter((_, at) => at !== swap)] }
      : { ...here, places: moved(setup, here.places, random, 1 + 4 * cold) };
    // 重なった置き方には線を引かない。
    if (roughCost(setup, next.places) > roughCost(setup, here.places) + OVERLAP) continue;
    const drawn = draw(next);
    const price = total(next, drawn);
    if (!accepts(random, cost, price, FINE_HEAT * cold ** 2 + 0.5)) continue;
    [here, routed, cost] = [next, drawn, price];
    if (cost < best.cost) best = { state: here, routed, cost };
  }
  return best;
}

/** 案を本文に書く。書き替える行が見つからなければ null。 */
function written(source: string, setup: Setup, { state, routed }: ReturnType<typeof search>): string | null {
  const lines = source.replace(/\n+$/, '').split('\n');
  const { wiring, items } = setup;
  const section = (name: string): readonly [number, number] => {
    const start = lines.findIndex((line) => new RegExp(`^${name}:\\s*(#.*)?$`).test(line));
    const next = lines.findIndex((line, index) => index > start && /^[A-Za-z]/.test(line));
    return start < 0 ? [-1, -1] : [start, next < 0 ? lines.length : next];
  };
  const [parts, wires, points] = [section('parts'), section('wires'), section('points')];
  const isIn = (index: number, [start, end]: readonly [number, number]): boolean => index > start && index < end;
  // 部品と線のほかに穴の番地を書いた図 (注釈など) は、動かすと指す先がずれる。
  const isPinned = lines.some((line, index) => !isIn(index, parts) && !isIn(index, wires) && !isIn(index, points)
    && !/^\s*(#|title:|board:)/.test(line) && /\b[a-z]\d{1,2}\b/.test(line));
  if (parts[0] < 0 || wires[0] < 0 || isPinned) return null;
  const next = new Map<number, string | null>();
  // 入れ子で書いた IC は、穴が `holes:` の行にある。
  const blocks = blockHolesOfPerfboard(source);
  for (const [index, { id, shapes }] of items.entries()) {
    const block = blocks.get(id);
    const at = block !== undefined ? block.lineNumber - 1 : lines.findIndex((line, row) => isIn(row, parts) && line.trimStart().startsWith(`${id}:`));
    const line = lines[at];
    const { shape, row, col } = state.places[index]!;
    const pins = wiring.parts[index]!.pins;
    if (line === undefined) return null;
    const spots = shapes[shape]!.pins.map((pin) => ({ row: row + pin.row, col: col + pin.col }));
    const holes = new Map(pins.map(({ hole }, pin) => [hole, wiring.spell(spots[pin]!.row, spots[pin]!.col)]));
    const names = new Set([...(block?.text ?? line).matchAll(/\b[a-z]\d{1,2}\b/g)].map(([hole]) => hole).filter((hole) => holes.has(hole)));
    // 2 ピンの部品は両方の穴、IC などは左上の穴 1 つか全部の穴が書いてある。
    if (names.size !== pins.length && !(names.size === 1 && pins.length > 2)) return null;
    next.set(at, line.replace(/\b[a-z]\d{1,2}\b/g, (hole, column: number) => (
      block !== undefined && !block.text.startsWith(hole, column) ? hole : holes.get(hole) ?? hole)).replace(/\s+cap=\w+/, ''));
  }
  const fed = new Set(wiring.feeds.map(({ row, col }) => wiring.spell(row, col)));
  for (let index = points[0] + 1; index < points[1]; index += 1) {
    const hole = /\b([a-z]\d{1,2})\b\s*(#.*)?$/.exec(lines[index]!)?.[1];
    if (hole !== undefined && !fed.has(hole)) next.set(index, null);
  }
  // 名前を全部消したら、見出しも消す (中身の無い points: は読めない)。
  const named = lines.slice(points[0] + 1, Math.max(0, points[1])).map((_, at) => points[0] + 1 + at);
  if (points[0] >= 0 && named.every((index) => next.get(index) === null || lines[index]!.trim() === '')) next.set(points[0], null);
  const keep = setup.feedLines ?? wiring.feeds.flatMap(({ line }) => (line === null ? [] : [lines[line - 1]!]));
  if (new Set(keep).size !== wiring.feeds.length || keep.some((line) => !/^\s*-/.test(line))) return null;
  const runs = runsOf(setup, terminalsOf(setup, state.places), routed);
  const signals = [...new Set(runs.map(({ net }) => net))].filter((net) => !setup.signs.has(net));
  const rank = (net: NetId): number => (setup.signs.get(net) === '+' ? -2 : setup.signs.get(net) === '-' ? -1 : signals.indexOf(net));
  const colorOf = (net: NetId): string => {
    const sign = setup.signs.get(net);
    return sign === undefined ? LINE_COLORS[signals.indexOf(net) % LINE_COLORS.length]! : POWER_COLORS[sign];
  };
  const drawn = [...runs].sort((a, b) => rank(a.net) - rank(b.net))
    .map(({ net, from, to }) => `  - ${wiring.spell(from.row, from.col)} -- ${wiring.spell(to.row, to.col)} ${colorOf(net)}`);
  return lines.flatMap((line, index) => {
    if (index === wires[0]) return [line, ...keep, ...drawn];
    if (isIn(index, wires)) return [];
    const said = next.get(index);
    return said === null ? [] : [said ?? line];
  }).join('\n');
}

const NAME = '図';

export function perfFlawsOf(source: string, cards: CardTable | undefined): number {
  const makers = { perfboard: (text: string) => scenesOfPerfboard(text, cards === undefined ? {} : { cards }) };
  return rowsOf(checkFence(NAME, { fence: 'perfboard', source, line: 0 }, makers as Parameters<typeof checkFence>[2])).length;
}

/** ピンの名前だけで書いた図の、つなぎ方。読めない端があれば `unknown` に入る。ふつうの図は null。 */
export function perfIntentOf(source: string, cards?: CardTable): (Intent & { readonly wiring: PerfWiring }) | null {
  const wiring = wiringOfPerfboard(withoutWires(source), cards === undefined ? {} : { cards });
  if (wiring === null) return null;
  const intent = intentOf(source, [
    ...wiring.parts.map(({ id, pins }) => ({ id, names: pins.map(({ name }) => name) })),
    ...wiring.devices.map(({ id, pins }) => ({ id, names: pins })),
  ]);
  // レールはユニバーサル基板に無い。
  return intent === null || intent.groups.some((group) => group.length > 1 && group.some((ref) => ref.startsWith('rail:'))) ? null : { ...intent, wiring };
}

/** ピンの名前から組むとき、電源の線は機器のピンの順に 1 行目の左から入れる。 */
function pinSetupOf({ groups, wiring }: Intent & { readonly wiring: PerfWiring }): Setup | null {
  const [device] = wiring.devices;
  if (device === undefined || wiring.devices.length !== 1) return null;
  const feeds = device.pins.map((pin, index) => ({ ref: `${device.id}.${pin}`, row: 1, col: index + 1, line: null }));
  const colorOf = (ref: string): string => (ref.endsWith('+') ? 'red' : /([-−]|GND)$/.test(ref) ? 'black' : 'yellow');
  return setupOf({ ...wiring, feeds }, groups.map((refs) => ({ refs })), feeds.map(({ ref, row, col }) => `  - ${ref} -- ${wiring.spell(row, col)} ${colorOf(ref)}`));
}

export function tidiedPerfOf(source: string, cards?: CardTable): Tidied | null {
  const run = (text: string) => runFigure('perfboard', text, { label: NAME, offset: 0, ...(cards === undefined ? {} : { cards }) });
  const intent = perfIntentOf(source, cards);
  if (intent !== null && intent.unknown.length > 0) return null;
  const before = perfFlawsOf(source, cards);
  if (intent === null && before < WORTH) return null;
  const ran = run(source);
  if (intent === null && ran.failed > 0) return null;
  const wiring = intent === null ? wiringOfPerfboard(source, cards === undefined ? {} : { cards }) : null;
  const setup = intent !== null ? pinSetupOf(intent) : wiring === null ? null : setupOf(wiring, ran.netlist, null);
  if (setup === null || wireLinesOf(source.split('\n')) === null) return null;
  const [groups, basis] = intent === null ? [signatureOf(ran.netlist.map(({ refs }) => refs)), 'drawing' as const] : [signatureOf(intent.groups), 'pins' as const];
  let best: Tidied | null = null;
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const next = written(source, setup, search(setup, seed));
    if (next === null) return null;
    const again = run(next);
    if (again.failed > 0 || signatureOf(again.netlist.map(({ refs }) => refs)) !== groups) continue;
    // ピンの名前から作った図の動かない所は、案を確かめ直すときに言う。
    if (basis === 'drawing' && (again.erc.length > ran.erc.length || perfDoubtsOf(next, again.netlist, cards).length > 0)) continue;
    const after = perfFlawsOf(next, cards) + (basis === 'pins' ? 0 : Math.max(0, again.notices.length - ran.notices.length));
    if (after < (best?.after ?? (basis === 'pins' ? Infinity : before))) best = { source: next, before, after, basis };
    if (best !== null && best.after <= GOOD) break;
  }
  return best;
}
