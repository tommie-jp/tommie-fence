import { pointsOf } from 'circuit-fence/src/core';
import type { SpiceAnalysis, SpiceResult } from 'circuit-fence/src/core';
import type { SimLimits } from './limits.ts';
import { savedOf } from './watch.ts';

/** 回す前に、点の数・結果の大きさ・計算の歩数を見積もり、重すぎれば断る文を返す。 */

type Timed = Extract<SpiceAnalysis, { readonly kind: 'tran' | 'fft' }>;
const isTimed = (analysis: SpiceAnalysis): analysis is Timed => analysis.kind === 'tran' || analysis.kind === 'fft';

/** `noise` は、部品 1 つにつき雑音の出どころごとの列が並ぶ。複素数は 2 つ分。 */
const NOISE_COLUMNS = 8;
const COMPLEX: readonly SpiceAnalysis['kind'][] = ['ac', 'disto', 'sp'];
/** 勧める 1 行で記録する、いちばん遅い波の周期の数。 */
const SUGGESTED_PERIODS = 10;

const TIME_UNITS = [[1, 's'], [1e-3, 'ms'], [1e-6, 'us'], [1e-9, 'ns'], [1e-12, 'ps']] as const;
/** 解析の語として書ける時間 (`999ms`)。 */
function timeText(seconds: number): string {
  const [scale, unit] = TIME_UNITS.find(([size]) => seconds >= size * (1 - 1e-9)) ?? [1e-12, 'ps'];
  return `${Number((seconds / scale).toPrecision(9))}${unit}`;
}

/** 記録の始めより前も含めた、計算の歩数。 */
const stepsOf = (analysis: Timed, wavesPerSecond: number): number => pointsOf({ ...analysis, start: 0 }, wavesPerSecond * analysis.stop);

/** 上限に収まる書き方。周波数の分かる電源が無いか、短くしても収まらなければ空。 */
function suggestion(analysis: Timed, { cycles, frequencies }: SpiceResult, limits: SimLimits): string {
  const wavesPerSecond = cycles / (analysis.stop - analysis.start);
  if (frequencies.length === 0) return '';
  const span = SUGGESTED_PERIODS / Math.min(...frequencies);
  const fits = (next: Timed): boolean => next.stop > next.step
    && pointsOf(next, wavesPerSecond * (next.stop - next.start)) <= limits.points && stepsOf(next, wavesPerSecond) <= limits.steps;
  const { kind, step, stop } = analysis;
  const late: Timed = { ...analysis, start: stop - span };
  if (late.start > 0 && fits(late)) return `。終わりの ${SUGGESTED_PERIODS} 周期だけなら \`${kind} ${[step, stop, late.start].map(timeText).join(' ')}\``;
  if (fits({ ...analysis, stop: span, start: 0 })) return `。始めの ${SUGGESTED_PERIODS} 周期だけなら \`${kind} ${[step, span].map(timeText).join(' ')}\``;
  return '';
}

export function tooHeavy(spice: SpiceResult & { readonly analysis: SpiceAnalysis }, limits: SimLimits): string | null {
  const { analysis, elements, nodes, cycles } = spice;
  if (elements.length > limits.elements) return `部品が多すぎます (${limits.elements} 個まで)`;
  const points = pointsOf(analysis, cycles);
  if (points > limits.points) {
    const help = '刻みを粗くするか、範囲を狭めます。波の 1 周期ごとに 40 点ほど使います';
    return `点の数が多すぎます (${points} 点。${limits.points} 点まで。${help}${isTimed(analysis) ? suggestion(analysis, spice, limits) : ''})`;
  }
  const saved = savedOf(spice);
  const width = saved === null ? nodes.length + elements.length * (analysis.kind === 'noise' ? NOISE_COLUMNS : 1) : saved.length + 1;
  if (width * points * (COMPLEX.includes(analysis.kind) ? 2 : 1) > limits.values) {
    return `結果が大きすぎます (約 ${width} 本 × ${points} 点。刻みを粗くするか、範囲を狭めます)`;
  }
  if (!isTimed(analysis)) return null;
  const steps = stepsOf(analysis, cycles / (analysis.stop - analysis.start));
  return steps <= limits.steps ? null
    : `計算の歩数が多すぎます (約 ${steps} 歩。${limits.steps} 歩まで。記録の始めより前も計算します。刻みを粗くするか、長さを短くします${suggestion(analysis, spice, limits)})`;
}
