/**
 * ブレッドボードの置き方を探す。**つなぎ方 (ネット) と動かさない部品 (IC など) を受けて**、2 ピンの部品の穴と線を決める。
 *
 * 線の形を 3 つに限るので、線どうしは交わらない:
 * レールからは同じ列へ縦 (`a` 行か `j` 行)、列どうしは同じ行にまっすぐ、溝は `e` 行と `f` 行を縦に渡る。
 * 残る条件は「同じ行で区間が重ならない」だけになり、部品の置き場を少しずつ動かして探せる (乱数の種は固定。同じ図には同じ答え)。
 */

export type Half = 0 | 1;
export type NetId = number;

export type FixedPin = { readonly half: Half; readonly row: number; readonly col: number; readonly net: NetId };
/** 動かさない部品の胴。行は 0 (a) 〜 9 (j)。 */
export type FixedBody = { readonly rows: readonly [number, number]; readonly cols: readonly [number, number] };
export type Lead = { readonly id: string; readonly nets: readonly [NetId, NetId]; readonly spans: readonly number[] };

export type Problem = {
  readonly cols: readonly [number, number];
  readonly pins: readonly FixedPin[];
  readonly bodies: readonly FixedBody[];
  readonly leads: readonly Lead[];
  /** レールに乗っているネット。 */
  readonly rails: ReadonlyMap<NetId, '+' | '-'>;
};

export type Place = { readonly row: number; readonly left: number; readonly span: number; readonly flipped: boolean };
export type Jumper = { readonly net: NetId; readonly from: readonly [number, number]; readonly to: readonly [number, number] };
export type Drop = { readonly net: NetId; readonly half: Half; readonly col: number };
export type Solution = { readonly cost: number; readonly places: readonly Place[]; readonly jumpers: readonly Jumper[]; readonly drops: readonly Drop[] };

const COST = { clash: 100, stuck: 60, caption: 12, jumper: 3, drop: 1, length: 0.15 } as const;
/** 部品を寝かせる行 (b・c・d と g・h・i)。端の行はレールの線、溝の隣は IC に空けておく。 */
const LEAD_ROWS = [1, 2, 3, 6, 7, 8] as const;
/** 線を引く行。IC に近い行から使う。 */
const LINE_ROWS: readonly [readonly number[], readonly number[]] = [[3, 4, 2, 1], [6, 5, 7, 8]];
const ROW_COUNT = 10;

const halfOf = (row: number): Half => (row < 5 ? 0 : 1);

/** 種の決まった乱数 (mulberry32)。 */
export function randomOf(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** 置き場が決まったときの、線と点数。 */
export function wireUp(problem: Problem, places: readonly Place[]): Solution {
  const width = problem.cols[1] + 2;
  const taken = new Uint8Array(ROW_COUNT * width);
  const netAt = new Map<number, NetId>();
  const columns = new Map<NetId, readonly [Set<number>, Set<number>]>();
  let cost = 0;

  const isFree = (row: number, left: number, right: number): boolean => {
    for (let col = left; col <= right; col += 1) if (taken[row * width + col] !== 0) return false;
    return true;
  };
  const take = (row: number, left: number, right: number): void => {
    for (let col = left; col <= right; col += 1) taken[row * width + col] = 1;
  };
  const join = (half: Half, col: number, net: NetId): void => {
    const key = half * width + col;
    const owner = netAt.get(key);
    if (owner !== undefined && owner !== net) cost += COST.clash;
    netAt.set(key, net);
    const known = columns.get(net) ?? [new Set<number>(), new Set<number>()];
    known[half].add(col);
    columns.set(net, known);
  };

  for (const { rows, cols } of problem.bodies) for (let row = rows[0]; row <= rows[1]; row += 1) take(row, cols[0], cols[1]);
  for (const { half, row, col, net } of problem.pins) {
    take(row, col, col);
    join(half, col, net);
  }
  const captions: { readonly row: number; readonly left: number; readonly right: number }[] = [];
  problem.leads.forEach(({ nets }, index) => {
    const { row, left, span, flipped } = places[index]!;
    if (!isFree(row, left, left + span)) cost += COST.clash;
    take(row, left, left + span);
    join(halfOf(row), left, nets[flipped ? 1 : 0]);
    join(halfOf(row), left + span, nets[flipped ? 0 : 1]);
    // 名札は胴の下の行に、胴の真ん中を中心に出る。
    const middle = left + span / 2;
    captions.push({ row: row + 1, left: Math.max(1, Math.floor(middle - 1)), right: Math.min(width - 1, Math.ceil(middle + 1)) });
  });

  const jumpers: Jumper[] = [];
  const drops: Drop[] = [];
  const line = (net: NetId, half: Half, left: number, right: number): void => {
    const row = LINE_ROWS[half].find((candidate) => isFree(candidate, left, right));
    cost += COST.jumper + (right - left) * COST.length;
    if (row === undefined) cost += COST.stuck;
    const used = row ?? LINE_ROWS[half][0]!;
    take(used, left, right);
    jumpers.push({ net, from: [used, left], to: [used, right] });
  };
  const distance = (cols: ReadonlySet<number>, col: number): number => Math.min(...[...cols].map((other) => Math.abs(other - col)));

  for (const [net, halves] of columns) {
    const sign = problem.rails.get(net);
    if (sign !== undefined) {
      for (const half of [0, 1] as const) for (const col of halves[half]) {
        drops.push({ net, half, col });
        take(half === 0 ? 0 : ROW_COUNT - 1, col, col);
      }
      cost += (halves[0].size + halves[1].size) * COST.drop;
      continue;
    }
    if (halves[0].size === 0 || halves[1].size === 0) continue;
    // 溝を渡る列。どちらの半分も、空いているか同じネットの列だけ。
    let best = -1;
    let least = Infinity;
    for (let col = problem.cols[0]; col <= problem.cols[1]; col += 1) {
      const owners = [netAt.get(col), netAt.get(width + col)];
      if (owners.some((owner) => owner !== undefined && owner !== net) || !isFree(4, col, col) || !isFree(5, col, col)) continue;
      const far = distance(halves[0], col) + distance(halves[1], col);
      if (far < least) [best, least] = [col, far];
    }
    if (best < 0) {
      cost += COST.stuck * 2;
      continue;
    }
    take(4, best, best);
    take(5, best, best);
    join(0, best, net);
    join(1, best, net);
    cost += COST.jumper;
    jumpers.push({ net, from: [4, best], to: [5, best] });
  }
  const links = [...columns].filter(([net]) => !problem.rails.has(net)).flatMap(([net, halves]) =>
    ([0, 1] as const).flatMap((half) => {
      const cols = [...halves[half]].sort((a, b) => a - b);
      return cols.slice(1).map((right, index) => ({ net, half, left: cols[index]!, right }));
    }));
  // 短い線から行を取る。
  for (const { net, half, left, right } of links.sort((a, b) => (a.right - a.left) - (b.right - b.left))) line(net, half, left, right);
  for (const { row, left, right } of captions) if (row < ROW_COUNT && row !== 5 && !isFree(row, left, right)) cost += COST.caption;
  return { cost, places, jumpers, drops };
}

const pick = <T>(random: () => number, from: readonly T[]): T => from[Math.floor(random() * from.length)]!;

/** 1 つの部品の置き場の候補。たいていは、どちらかの端を、同じネットの IC のピンの列に合わせる。 */
function propose(problem: Problem, lead: Lead, random: () => number): Place {
  const span = pick(random, lead.spans);
  const flipped = random() < 0.5;
  const [low, high] = [problem.cols[0], problem.cols[1] - span];
  const ends = problem.pins.filter(({ net }) => lead.nets.includes(net));
  const row = pick(random, LEAD_ROWS);
  if (ends.length > 0 && random() < 0.6) {
    const pin = pick(random, ends);
    const isLeft = lead.nets[flipped ? 1 : 0] === pin.net;
    const near = pick(random, LEAD_ROWS.filter((candidate) => halfOf(candidate) === pin.half));
    return { row: near, left: Math.min(high, Math.max(low, isLeft ? pin.col : pin.col - span)), span, flipped };
  }
  return { row, left: low + Math.floor(random() * (high - low + 1)), span, flipped };
}

/** 焼きなまし 1 回。 */
export function anneal(problem: Problem, seed: number, steps: number): Solution {
  const random = randomOf(seed);
  let here = wireUp(problem, problem.leads.map((lead) => propose(problem, lead, random)));
  let best = here;
  for (let step = 0; step < steps && problem.leads.length > 0; step += 1) {
    const heat = 30 * (1 - step / steps) ** 2 + 0.1;
    const index = Math.floor(random() * problem.leads.length);
    const old = here.places[index]!;
    const shifted = Math.min(problem.cols[1] - old.span, Math.max(problem.cols[0], old.left + (random() < 0.5 ? -1 : 1)));
    const moved = random() < 0.25 ? { ...old, left: shifted } : propose(problem, problem.leads[index]!, random);
    const next = wireUp(problem, here.places.map((place, at) => (at === index ? moved : place)));
    if (next.cost <= here.cost || random() < Math.exp((here.cost - next.cost) / heat)) here = next;
    if (here.cost < best.cost) best = here;
  }
  return best;
}
