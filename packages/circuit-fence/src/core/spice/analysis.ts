import type { DcSweep, FrequencySweep, SpiceAnalysis } from './spec.ts';
import { TEMPERATURE } from './spec.ts';

/**
 * 解析ごとの、書き出しの決まり。どれが入口と出口を要るか、SPICE の行をどう書くか。
 *
 * `fft` と `sp` には SPICE の行を使わない。`fft` は時間波形 (`.tran`) を回して、変換は回す側がする
 * (結果の長さを電源の周期の整数倍に揃えるため)。`sp` は両端に抵抗と電源を足した `.ac` で、2 回回して求める
 * (`.sp` は ngspice の組み方によっては入っていない)。
 */
type Kind = SpiceAnalysis['kind'];

const NEEDS_INPUT: readonly Kind[] = ['ac', 'noise', 'pz', 'tf', 'disto', 'sp'];
const NEEDS_OUTPUT: readonly Kind[] = ['noise', 'pz', 'tf', 'sens', 'disto', 'sp'];

export const needsInput = (analysis: SpiceAnalysis | null): boolean => analysis !== null && NEEDS_INPUT.includes(analysis.kind);
export const needsOutput = (analysis: SpiceAnalysis | null): boolean => analysis !== null && NEEDS_OUTPUT.includes(analysis.kind);
/** 時間を回す解析。波の電源はこのときだけ動く。 */
export const isTimed = (analysis: SpiceAnalysis | null): analysis is Extract<SpiceAnalysis, { kind: 'tran' | 'fft' }> =>
  analysis !== null && (analysis.kind === 'tran' || analysis.kind === 'fft');

/** 電源の ID の並び (`dc` で振る物。温度は含まない)。 */
export const sweptSources = (analysis: SpiceAnalysis | null): readonly string[] =>
  (analysis?.kind === 'dc' ? [analysis.source, ...(analysis.outer === undefined ? [] : [analysis.outer.source])].filter((id) => id !== TEMPERATURE) : []);

export const sweepsTemperature = (analysis: SpiceAnalysis | null): boolean =>
  analysis?.kind === 'dc' && (analysis.source === TEMPERATURE || analysis.outer?.source === TEMPERATURE);

/** 行に書く名前。入口の素子とその両端の節点、出口の節点。 */
export type LineNames = {
  readonly elementOf: (part: string) => string;
  readonly input: { readonly element: string; readonly from: string; readonly to: string; readonly current: boolean } | null;
  readonly output: string;
};

const sweepText = ({ scale, points, from, to }: FrequencySweep): string => `${scale} ${points} ${from} ${to}`;

/** 解析を SPICE の行にする。 */
export function analysisLine(analysis: SpiceAnalysis, { elementOf, input, output }: LineNames): string {
  const out = `v(${output})`;
  switch (analysis.kind) {
    case 'op': return '.op';
    case 'ac': case 'sp': return `.ac ${sweepText(analysis)}`;
    // 最後の 1 は、部品ごとの分も全部の点で出す指定。
    case 'noise': return `.noise ${out} ${input?.element ?? ''} ${sweepText(analysis)} 1`;
    case 'disto': return `.disto ${sweepText(analysis)}`;
    case 'tran': case 'fft': return `.tran ${analysis.step} ${analysis.stop} ${analysis.start} ${analysis.step}`;
    case 'dc': {
      const text = ({ source, from, to, step }: DcSweep): string => `${source === TEMPERATURE ? TEMPERATURE : elementOf(source)} ${from} ${to} ${step}`;
      return `.dc ${text(analysis)}${analysis.outer === undefined ? '' : ` ${text(analysis.outer)}`}`;
    }
    // 電流源の矢は from → to なので、電流が入るのは to の側。
    case 'pz': return input === null ? '.pz' : `.pz ${input.current ? `${input.to} ${input.from}` : `${input.from} ${input.to}`} ${output} 0 ${input.current ? 'cur' : 'vol'} pz`;
    case 'tf': return `.tf ${out} ${input?.element ?? ''}`;
    case 'sens': return `.sens ${out}`;
  }
}
