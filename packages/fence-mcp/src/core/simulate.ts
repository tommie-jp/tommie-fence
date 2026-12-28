import { GIVEN_LIMITS, SIM_LIMITS, SUBCKT_LIMITS, reportOf } from 'fence-sim';
import type { EngineId, Measured, SimRequest, SimResult } from 'fence-sim';
import { jobsOf } from './document.ts';
import type { Doc, Job } from './document.ts';
import { InputError } from './input.ts';
import { capped, clipText, versionsLine, versionsOf } from './check.ts';
import type { Context } from './check.ts';
import { LIMITS } from './limits.ts';

/**
 * `fence_simulate` の中身。文書から回路図を 1 枚選び、回した結果を文面と構造化した結果にする。
 * 計算そのもの (ngspice の起こし方) はホストが渡す (`host/simulator.ts`)。
 */
export type Simulator = ((request: SimRequest) => Promise<SimResult | 'busy'>) & {
  /** どの ngspice で回すか。回さずに答える。見つからなければ null。 */
  readonly engine?: () => Promise<EngineId | null>;
};

export type SimulateArgs = {
  readonly figure?: number | undefined;
  readonly analysis?: string | undefined;
  readonly values?: Readonly<Record<string, string>> | undefined;
  readonly sweep?: Readonly<Record<string, readonly string[]>> | undefined;
  readonly models?: Readonly<Record<string, string>> | undefined;
};

export { GIVEN_LIMITS, SIM_LIMITS, SUBCKT_LIMITS };

/** 文面を落として、構造化した結果だけを AI に見せる相手がある。印が消えないように、頼みは `notes` に載せる。 */
const KEEP_MARK = (version: string): string =>
  `結果の図の notes: にある「- text below: tommie-fence の ngspice ${version} で計算」は、消さずにそのまま残します (ほかの所の ngspice で計算した図と見分ける印。題には入れない。「tommie-fence の」を省かない)`;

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

/** 使った版。計算したときは、ngspice の版も添える。 */
const usedVersions = ({ engine }: SimResult) => ({ ...versionsOf(['circuit']), ...(engine === null ? {} : { ngspice: engine.version }) });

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
    ...(deck === null ? {} : { netlist: clipText(deck, LIMITS.resultChars, (length) => `* …ネットリストが長いので、ここで切りました (${length} 字のうち、先頭の約 ${LIMITS.resultChars} 字)`) }),
    ...(figure === null ? {} : { graph: figure }),
    ...(source === null ? {} : { source }),
    versions: usedVersions(result),
  };
}

/** 差し替える・振る部品の数と、ID の字数。越えたら回す前に断る (ID は誤りの文面に載るので、返事が膨らむ)。 */
const MAX_VALUES = 200;
const ID_CHARS = 40;

function checkIds(name: 'values' | 'sweep' | 'models', record: Readonly<Record<string, unknown>> | undefined, most = MAX_VALUES): void {
  const ids = Object.keys(record ?? {});
  if (ids.length > most) throw new InputError(`${name} の部品が多すぎます (${most} 個まで)`);
  if (ids.some((id) => id.length > ID_CHARS)) throw new InputError(`${name} の部品の名前が長すぎます (${ID_CHARS} 字まで)`);
}

/** 図を読む側で分かったことのうち、計算に渡す分 (手元の記号の表) と、返事に添える分。 */
export type SimulateContext = Pick<Context, 'cards' | 'notes'> & { /** `models` に `.subckt` も受けるか。 */ readonly subcircuits?: boolean };

export async function simulateDocument(doc: Doc, args: SimulateArgs, run: Simulator, { cards, notes = [], subcircuits }: SimulateContext = {}): Promise<{ readonly text: string; readonly report: Record<string, unknown> }> {
  checkIds('values', args.values);
  checkIds('sweep', args.sweep);
  checkIds('models', args.models, GIVEN_LIMITS.models);
  const job = chosenJob(doc, args.figure);
  const answer = await run({
    source: job.source,
    offset: job.line,
    ...(args.analysis === undefined ? {} : { analysis: args.analysis }),
    ...(args.values === undefined ? {} : { values: args.values }),
    ...(args.sweep === undefined ? {} : { sweep: args.sweep }),
    ...(args.models === undefined ? {} : { models: args.models }),
    ...(subcircuits === true ? { subcircuits } : {}),
    ...(cards === undefined ? {} : { cards }),
  });
  if (answer === 'busy') throw new InputError(BUSY_MESSAGE);
  const result = { ...answer, problems: capped(answer.problems), notes: [...capped([...notes, ...answer.notes]), ...(answer.figure === null || answer.engine === null ? [] : [KEEP_MARK(answer.engine.version)])] };
  const next = result.figure !== null ? ['', '結果の図は、上の graph フェンスを fence_render に渡すと描けます。']
    : result.rows.length > 0 && result.ok ? ['', '選んだ値を values に書いてもう一度呼ぶと、その値の回路図と結果の図が返ります。'] : [];
  const said = clipText(reportOf(job.label, result, true), LIMITS.resultChars, (length) => `…結果が長いので、ここで切りました (${length} 字のうち、先頭の約 ${LIMITS.resultChars} 字)`);
  return { text: [said, ...next, '', versionsLine(usedVersions(result))].join('\n'), report: simulationReport(job, result) };
}
