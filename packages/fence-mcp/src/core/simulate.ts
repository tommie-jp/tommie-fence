import { SIM_LIMITS, reportOf } from 'fence-sim';
import type { Measured, SimRequest, SimResult } from 'fence-sim';
import { jobsOf } from './document.ts';
import type { Doc, Job } from './document.ts';
import { InputError } from './input.ts';
import { versionsOf } from './check.ts';

/**
 * `fence_simulate` の中身。文書から回路図を 1 枚選び、回した結果を文面と構造化した結果にする。
 * 計算そのもの (ngspice の起こし方) はホストが渡す (`host/simulator.ts`)。
 */
export type Simulator = (request: SimRequest) => Promise<SimResult | 'busy'>;

export type SimulateArgs = {
  readonly figure?: number | undefined;
  readonly analysis?: string | undefined;
  readonly values?: Readonly<Record<string, string>> | undefined;
  readonly sweep?: Readonly<Record<string, readonly string[]>> | undefined;
};

export { SIM_LIMITS };

export const BUSY_MESSAGE = 'ほかの計算の順番待ちが混んでいます。少し置いてから、もう一度呼んでください';

/** 何枚めを回すか。番号は fence_check の `index` と同じ (回路図でない図も数える)。 */
function chosenJob(doc: Doc, figure: number | undefined): Job {
  const { jobs } = jobsOf(doc);
  const circuits = jobs.filter(({ kind }) => kind === 'circuit');
  const places = circuits.map(({ index, line }) => `${index} 枚め (${line} 行目)`).join('、');
  if (circuits.length === 0) throw new InputError('回路図 (circuit) のフェンスがありません。回せるのは回路図だけです');
  if (figure !== undefined) {
    const found = circuits.find(({ index }) => index === figure);
    if (found === undefined) throw new InputError(`${figure} 枚めは回路図ではありません (回路図は ${places})`);
    return found;
  }
  const [only] = circuits;
  if (circuits.length > 1 || only === undefined) throw new InputError(`回路図が ${circuits.length} 枚あります。figure で 1 枚を選んでください (${places})`);
  return only;
}

/** 測れなかった行の `value` は、null にせず欄ごと省く (型の配列になる書き方を避ける。`tools.ts` の `textOrNull`)。 */
const rowOf = ({ key, label, value, unit, text }: Measured) => ({ key, label, ...(value === null ? {} : { value }), unit, text });

export function simulationReport(job: Job, result: SimResult) {
  const { ok, problems, notes, engine, analysis, deck, operating, measured, rows, best, figure, source } = result;
  return {
    ok,
    index: job.index,
    label: job.label,
    problems: [...problems],
    notes: [...notes],
    ...(engine === null ? {} : { engine: { ...engine } }),
    ...(analysis === null ? {} : { analysis }),
    operating: operating.map(rowOf),
    measured: measured.map(rowOf),
    rows: rows.map((row) => ({ values: { ...row.values }, measured: row.measured.map(rowOf) })),
    // 人に見せる番号に合わせて 1 始まり。
    ...(best === null ? {} : { best: best + 1 }),
    ...(deck === null ? {} : { netlist: deck }),
    ...(figure === null ? {} : { graph: figure }),
    ...(source === null ? {} : { source }),
    versions: versionsOf(['circuit']),
  };
}

export async function simulateDocument(doc: Doc, args: SimulateArgs, run: Simulator): Promise<{ readonly text: string; readonly report: Record<string, unknown> }> {
  const job = chosenJob(doc, args.figure);
  const result = await run({
    source: job.source,
    offset: job.line,
    ...(args.analysis === undefined ? {} : { analysis: args.analysis }),
    ...(args.values === undefined ? {} : { values: args.values }),
    ...(args.sweep === undefined ? {} : { sweep: args.sweep }),
  });
  if (result === 'busy') throw new InputError(BUSY_MESSAGE);
  const next = result.figure !== null ? ['', '結果の図は、上の graph フェンスを fence_render に渡すと描けます。']
    : result.rows.length > 0 && result.ok ? ['', '選んだ値を values に書いてもう一度呼ぶと、その値の回路図と結果の図が返ります。'] : [];
  return { text: [reportOf(job.label, result, true), ...next].join('\n'), report: simulationReport(job, result) };
}
