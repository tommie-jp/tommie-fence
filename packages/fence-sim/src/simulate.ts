import { compileCircuit, messageLine, pointsOf, replaceValues, shiftErrors } from 'circuit-fence/src/core';
import type { FenceError, SpiceAnalysis, SpiceResult } from 'circuit-fence/src/core';
import { linesFigure, responseFigure } from './core/figure/graph.ts';
import type { Line } from './core/figure/graph.ts';
import { measured } from './core/format.ts';
import { SIM_LIMITS } from './core/limits.ts';
import type { SimLimits } from './core/limits.ts';
import { measureAc, responseOf, summaryOf } from './core/measure/ac.ts';
import { FINE_POINTS, coarseSpans, mergeVectors } from './core/measure/refine.ts';
import { measureRhythm, rhythmOf } from './core/measure/rhythm.ts';
import { measureTran } from './core/measure/tran.ts';
import { combosOf, countOf } from './core/sweep.ts';
import type { Sweep } from './core/sweep.ts';
import type { Engine, EngineResult, Measured, PlotName, Vector } from './core/types.ts';
import { distinct, find, inputOf, voltageOf } from './core/vectors.ts';
import { HEAT, poleZero, readerOf } from './outcomes.ts';
import type { Read, Seen } from './outcomes.ts';

/**
 * 回路図を回して、数の表と図にする。**circuit-fence (書き出し) とエンジン (計算) をつなぐ組み立て役。**
 *
 * SPICE の字は受け取らない。受けるのはフェンスと、解析の語と、部品の値だけ。値を振るときも本文を書き替えてから
 * 読み直すので、返す回路図と計算した回路は同じ物になる。
 */
export type SimRequest = {
  /** circuit フェンスの中身。 */
  readonly source: string;
  /** フェンスの開き記号の行 (言うことの行番号を文書の行に直す)。 */
  readonly offset?: number;
  /** 解析の語 (`ac dec 50 10 1M`)。`spice:` の `analysis:` より先。 */
  readonly analysis?: string;
  /** 部品の値の差し替え (`{ R3: '2.2k' }`)。 */
  readonly values?: Readonly<Record<string, string>>;
  /** 値を振る (`{ R3: ['1k', '2.2k'] }`)。 */
  readonly sweep?: Sweep;
};

export type SimRow = { readonly values: Readonly<Record<string, string>>; readonly measured: readonly Measured[] };

export type SimResult = {
  readonly ok: boolean;
  /** 回せなかった理由・途中で止まった理由。 */
  readonly problems: readonly string[];
  /** 補った物・代用した物・読み方の注意。 */
  readonly notes: readonly string[];
  readonly engine: { readonly name: string; readonly version: string } | null;
  /** 回した解析の種類。書き出しただけのときは null。 */
  readonly analysis: SpiceAnalysis['kind'] | null;
  /** 組んだネットリスト (値を振ったときは 1 組めの分)。 */
  readonly deck: string | null;
  /** 動作点 (直流の電圧と、電源から出る電流)。 */
  readonly operating: readonly Measured[];
  readonly measured: readonly Measured[];
  /** 値を振った結果。振らなければ空。 */
  readonly rows: readonly SimRow[];
  /** 利得の山がいちばん高い組の番号 (`rows` の中の 0 始まり)。`ac` で値を振ったときだけ。 */
  readonly best: number | null;
  /** 結果の図 (graph フェンスの中身)。 */
  readonly figure: string | null;
  /** 値を差し替えた回路図 (フェンスの中身)。差し替えなければ null。 */
  readonly source: string | null;
};

const NOTHING: SimResult = {
  ok: false, problems: [], notes: [], engine: null, analysis: null, deck: null,
  operating: [], measured: [], rows: [], best: null, figure: null, source: null,
};

/** 名前の決まった端子が無いときに、波形を見る節点の数。 */
const SHOWN_NODES = 4;
/** 時間波形の図に載せる周期の数。これより長く回したら、図は終わりのほうだけにする。 */
const SHOWN_PERIODS = 5;

type Outcome =
  | { readonly ok: true; readonly version: string; readonly operating: readonly Measured[]; readonly measured: readonly Measured[]; readonly figure: string | null; readonly notes: readonly string[] }
  | { readonly ok: false; readonly problem: string };

/** 図に載せる分だけを切り出す。周期が多いと 1 つ 1 つの波が読めない。 */
function endOf(lines: readonly Line[], frequency: number | null): readonly Line[] | null {
  const time = lines[0]?.x ?? [];
  const last = time[time.length - 1] ?? 0;
  if (frequency === null || (last - (time[0] ?? 0)) * frequency <= SHOWN_PERIODS + 1) return null;
  const from = Array.from(time).findIndex((at) => at >= last - (SHOWN_PERIODS + 1e-6) / frequency);
  const cut = (values: ArrayLike<number>): readonly number[] => Array.from(values).slice(from);
  return lines.map(({ name, x, y }) => ({ name, x: cut(x), y: cut(y) }));
}

type Written = { readonly main: SpiceResult & { readonly deck: string }; readonly rest: string | null };

function operatingOf(vectors: readonly Vector[], spice: SpiceResult & { readonly deck: string }): readonly Measured[] {
  const volts = distinct(spice.nodes).flatMap(({ net, node }) => {
    const value = find(vectors, `v(${node})`)?.real[0];
    return value === undefined ? [] : [measured(`v.${net}`, `${net} の電圧`, value, 'V')];
  });
  const amps = spice.deck.split('\n').filter((line) => line.startsWith('V')).flatMap((line) => {
    const [element = ''] = line.split(' ');
    const value = find(vectors, `i(${element})`)?.real[0];
    if (value === undefined) return [];
    const part = spice.elements.find((row) => row.element === element)?.part ?? element.replace(/^V_rail_/, '');
    // SPICE の電流は + から部品の中へ入る向きが正。電流計はそのまま、電源は出ていく向きに直す。
    return spice.elements.some((row) => row.element === element && row.type === 'ammeter')
      ? [measured(`i.${part}`, `${part} を流れる電流`, value, 'A')]
      : [measured(`i.${part}`, `${part} から出る電流`, -value, 'A')];
  });
  return [...volts, ...amps];
}

function acOutcome(vectors: readonly Vector[], spice: SpiceResult, version: string): Seen {
  const [axis] = vectors;
  const output = spice.output === null ? null : voltageOf(vectors, spice.output.node);
  if (axis === undefined || output === null) {
    return { measured: [], figure: null, notes: ['見る場所が決まらないので、利得を出していません (端子に out と名付けるか、spice: に out: ネットの名前 と書きます)'] };
  }
  const input = inputOf(vectors, spice);
  const response = responseOf(axis.real, output, input);
  return {
    measured: measureAc(response, input !== null),
    figure: response.hertz.length < 2 ? null : responseFigure(response, summaryOf(response), input !== null, version),
    notes: [],
  };
}

/** 時間波形。見るのは入口と出口。出口が決まらなければ、名前のある節点から。 */
function tranOutcome(vectors: readonly Vector[], spice: SpiceResult & { readonly deck: string }, version: string): Seen {
  const [axis] = vectors;
  if (axis === undefined) return { measured: [], figure: null, notes: [] };
  const chosen = spice.output === null
    ? [...distinct(spice.nodes)].sort((a, b) => Number(/^N\d+$/.test(a.net)) - Number(/^N\d+$/.test(b.net))).slice(0, SHOWN_NODES)
    : distinct([...(spice.input !== null && spice.input.ref === '0' ? [{ net: spice.input.part, node: spice.input.node }] : []), spice.output]);
  const lines = chosen.flatMap(({ net, node }): Line[] => {
    const vector = voltageOf(vectors, node);
    return vector === null ? [] : [{ name: net, x: axis.real, y: vector.real }];
  });
  if (lines.length === 0) return { measured: [], figure: null, notes: [] };
  // 電源に周波数が無ければ、出口の波形から発振の周波数を探す。
  const rhythm = spice.frequencies.length > 0 || spice.output === null ? null : rhythmOf({ time: axis.real, value: lines.at(-1)?.y as Float64Array });
  const frequency = spice.frequency ?? rhythm?.hertz ?? null;
  const end = endOf(lines, frequency);
  const length = (axis.real.at(-1) ?? 0) - (axis.real[0] ?? 0);
  const sine = spice.input !== null && spice.deck.split('\n').some((line) => line.includes(' SIN(') && line.split(' ')[1] === spice.input?.node);
  return {
    measured: [
      ...(rhythm === null ? [] : measureRhythm(rhythm, lines.at(-1)?.name ?? '')),
      ...lines.flatMap(({ name, x, y }) => measureTran({ time: x as Float64Array, value: y as Float64Array }, { name, key: name, frequency, sine })),
    ],
    figure: linesFigure(end ?? lines, { name: '時間', unit: 's' }, '時間波形', version),
    notes: [
      ...(spice.output === null ? ['出口が決まっていないので、節点をいくつか並べました (端子に out と名付けると、入口と出口だけになります)'] : []),
      ...(spice.frequency !== null && length * spice.frequency < 1 - 1e-6 ? ['1 周期より短いので、平均と実効値は回した分だけの値です'] : []),
      ...(end === null ? [] : [`図は終わりの ${SHOWN_PERIODS} 周期だけです`]),
    ],
  };
}

/** 結果の本数の見積もり。`noise` は、部品 1 つにつき雑音の出どころごとの列が並ぶ。複素数は 2 つ分。 */
const NOISE_COLUMNS = 8;
const COMPLEX: readonly SpiceAnalysis['kind'][] = ['ac', 'disto', 'sp'];

/** フェンスをネットリストにする。回せなければ理由を返す。 */
function write(source: string, analysis: string | undefined, say: (errors: readonly FenceError[]) => readonly string[], limits: SimLimits):
{ readonly ok: true; readonly written: Written; readonly notes: readonly string[] } | { readonly ok: false; readonly problems: readonly string[]; readonly notes: readonly string[] } {
  const compiled = compileCircuit(source, { spice: true, ...(analysis === undefined ? {} : { analysis }) });
  const { spice } = compiled;
  // 読めなかった行がある図は回さない (欠けた回路の数を答えにしない)。
  if (compiled.errors.length > 0 || spice === null) {
    return { ok: false, notes: [], problems: [...say(compiled.errors), ...(compiled.errors.length > 0 ? [] : ['図にできませんでした'])] };
  }
  const notes = say(spice.assumed);
  if (spice.deck === null) return { ok: false, notes, problems: say(spice.refused) };
  const main = { ...spice, deck: spice.deck };
  if (main.analysis === null) return { ok: true, notes, written: { main, rest: null } };
  const points = pointsOf(main.analysis, main.cycles);
  const { kind } = main.analysis;
  const width = main.nodes.length + main.elements.length * (kind === 'noise' ? NOISE_COLUMNS : 1);
  const heavy = points > limits.points
    ? `点の数が多すぎます (${points} 点。${limits.points} 点まで。刻みを粗くするか、範囲を狭めます。波の 1 周期ごとに 40 点ほど使います)`
    : width * points * (COMPLEX.includes(kind) ? 2 : 1) > limits.values
      ? `結果が大きすぎます (約 ${width} 本 × ${points} 点。刻みを粗くするか、範囲を狭めます)`
      : main.elements.length > limits.elements ? `部品が多すぎます (${limits.elements} 個まで)` : null;
  if (heavy !== null) return { ok: false, notes, problems: [heavy] };
  const rest = main.analysis.kind === 'op' ? null : compileCircuit(source, { spice: true, analysis: 'op' }).spice?.deck ?? null;
  return { ok: true, notes, written: { main, rest } };
}

/** 回し直す回数の上限。細い山は 1 回ごとに刻みが 10 分の 1 ほどになる。 */
const REFINE_ROUNDS = 5;

/** 山・−3 dB・谷のまわりを、十分に細かくなるまで回し直して足す。 */
async function refined(first: readonly Vector[], spice: SpiceResult & { readonly deck: string }, run: (deck: string) => Promise<EngineResult>):
Promise<{ readonly vectors: readonly Vector[]; readonly notes: readonly string[] }> {
  let vectors = first;
  for (let round = 0; round <= REFINE_ROUNDS; round += 1) {
    const [axis, output] = [vectors[0], spice.output === null ? null : voltageOf(vectors, spice.output.node)];
    if (axis === undefined || output === null || axis.real.length < 3) break;
    const spans = coarseSpans(responseOf(axis.real, output, inputOf(vectors, spice)));
    if (spans.length === 0) break;
    const rough = { vectors, notes: ['山か谷が細く、刻みの間で大きく変わっています。その値は目安です (点数を増やすか、範囲を狭めます)'] };
    if (round === REFINE_ROUNDS) return rough;
    for (const { from, to } of spans) {
      const more = await run(spice.deck.replace(/^\.ac .*$/m, `.ac lin ${FINE_POINTS} ${from} ${to}`));
      if (!more.ok) return rough;
      vectors = mergeVectors(vectors, more.vectors);
    }
  }
  return { vectors, notes: [] };
}

async function runOnce({ main, rest }: Written, engine: Engine, deadline: number, maxValues: number): Promise<Outcome> {
  const left = (): number => Math.max(deadline - Date.now(), 1);
  const fail = (reason: string, message: string): Outcome => ({
    ok: false,
    problem: reason === 'timeout' ? `時間がかかりすぎたので、計算を打ち切りました (${message})` : reason === 'large' ? message : `計算が終わりませんでした: ${message}`,
  });
  const run = (deck: string, plot?: PlotName): Promise<EngineResult> => engine.run(deck, { timeoutMs: left(), maxValues, ...(plot === undefined ? {} : { plot }) });
  const kind = main.analysis?.kind;
  const ran = await run(main.deck, kind === 'disto' ? 'disto1' : undefined);
  // 極も零点も無い回路の .pz は、中身の無い結果 (失敗) で返る。応答を見てから決める。
  if (!ran.ok && kind !== 'pz') return fail(ran.reason, ran.message);
  const still = rest === null ? ran : await run(rest);
  if (!still.ok) return fail(still.reason, still.message);
  const { version } = still;
  const operating = operatingOf(still.vectors, main);
  const vectors = ran.ok ? ran.vectors : [];
  const read = readerOf(kind);
  const fine = kind === 'ac' ? await refined(vectors, main, run) : { vectors, notes: [] };
  const seen: Read = kind === 'pz' ? await poleZero(ran, main, run)
    : read !== null ? await read({ spice: main, vectors, operating: still.vectors, version, run })
      : { ok: true, ...(kind === 'ac' ? acOutcome(fine.vectors, main, version) : kind === 'tran' ? tranOutcome(vectors, main, version) : { measured: [], figure: null, notes: [] }) };
  if (!seen.ok) return fail(seen.reason, seen.message);
  if ([...operating, ...seen.measured].some(({ value }) => value !== null && !Number.isFinite(value))) return { ok: false, problem: '計算の結果が数になりませんでした' };
  const heated = /^\.temp /m.test(main.deck) ? [HEAT] : [];
  return { ok: true, version, operating, measured: seen.measured, figure: seen.figure, notes: [...seen.notes, ...fine.notes, ...heated] };
}

const bestOf = (rows: readonly SimRow[]): number | null => {
  const peaks = rows.map(({ measured: list }) => list.find(({ key }) => key === 'peakDb')?.value ?? null);
  const known = peaks.filter((value): value is number => value !== null);
  return known.length === 0 ? null : peaks.indexOf(known.reduce((a, b) => Math.max(a, b)));
};

export async function simulate(request: SimRequest, engine: Engine, limits: SimLimits = SIM_LIMITS): Promise<SimResult> {
  const say = (errors: readonly FenceError[]): readonly string[] => shiftErrors(errors, request.offset ?? 0).map(messageLine);
  const { sweep = {}, analysis } = request;
  const swept = Object.keys(sweep);

  const replaced = request.values === undefined ? null : replaceValues(request.source, request.values);
  if (replaced !== null && replaced.errors.length > 0) return { ...NOTHING, problems: say(replaced.errors) };
  const base = replaced?.source ?? request.source;
  const given = { source: replaced === null ? null : base };

  if (swept.length > limits.sweepParts) return { ...NOTHING, ...given, problems: [`一度に振れる部品は ${limits.sweepParts} つまでです`] };
  const count = countOf(sweep);
  if (swept.some((id) => sweep[id]?.length === 0)) return { ...NOTHING, ...given, problems: ['振る値の並びが空です'] };
  if (count > limits.combos) return { ...NOTHING, ...given, problems: [`値の組が多すぎます (${count} 組。${limits.combos} 組まで)`] };

  const deadline = Date.now() + limits.totalMs;
  const combos = combosOf(sweep);
  const rows: SimRow[] = [];
  let result: SimResult = { ...NOTHING, ...given };
  for (const combo of combos) {
    const chosen = swept.length === 0 ? { source: base, errors: [] } : replaceValues(base, combo);
    if (chosen.errors.length > 0) return { ...result, problems: say(chosen.errors), rows };
    const read = write(chosen.source, analysis, say, limits);
    if (!read.ok) return { ...result, problems: read.problems, notes: read.notes, rows };
    const { main } = read.written;
    if (rows.length === 0) result = { ...result, deck: main.deck, notes: read.notes, analysis: main.analysis?.kind ?? null };
    if (main.analysis === null) {
      return { ...result, ok: true, notes: [...read.notes, '解析が書かれていないので、ネットリストを書き出しただけです (analysis に op や ac dec 50 10 1M と書くと回します)'] };
    }
    const outcome = await runOnce(read.written, engine, deadline, limits.values);
    if (!outcome.ok) {
      const place = swept.length === 0 ? '' : ` (${rows.length + 1} 組め: ${Object.entries(combo).map(([id, value]) => `${id}=${value}`).join(' ')}。ここまでの ${rows.length} 組は表にあります)`;
      return { ...result, problems: [`${outcome.problem}${place}`], rows, best: bestOf(rows) };
    }
    const { version, operating, measured: list, figure } = outcome;
    result = { ...result, engine: { name: engine.name, version }, notes: [...read.notes, ...outcome.notes] };
    if (swept.length === 0) return { ...result, ok: true, operating, measured: list, figure };
    const still = main.output === null ? [] : operating.filter(({ key }) => key === `v.${main.output?.net}`);
    rows.push({ values: combo, measured: [...list, ...still.map((row) => ({ ...row, key: 'outDc', label: `${row.label} (直流)` }))] });
  }
  return { ...result, ok: true, rows, best: bestOf(rows) };
}
