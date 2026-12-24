/** 回した結果の 1 本 (節点の電圧・枝の電流・横軸)。名前は小文字 (`v(out)` `i(v1)` `time` `frequency`)。 */
export type Vector = {
  readonly name: string;
  readonly real: Float64Array;
  /** `ac` のときだけ。 */
  readonly imag: Float64Array | null;
};

export type EngineResult =
  | { readonly ok: true; readonly version: string; readonly vectors: readonly Vector[] }
  | { readonly ok: false; readonly reason: 'timeout' | 'large' | 'failed'; readonly message: string };

export type RunOptions = { readonly timeoutMs: number; readonly maxValues: number };

export const TOO_LARGE = '結果が大きすぎます (刻みを粗くするか、範囲を狭めます)';

/** ngspice の動かし方。**受け取った字を回すだけ**で、フェンスも上限も知らない。 */
export type Engine = {
  readonly name: 'wasm' | 'process';
  /** `maxValues` は受け取る数の個数。越えた結果は読まずに失敗にする (回す前の見積もりが外れたときの備え)。 */
  readonly run: (deck: string, options: RunOptions) => Promise<EngineResult>;
  /** 抱えている物 (スレッド) を放す。次の `run` で立て直す。 */
  readonly dispose: () => Promise<void>;
};

/** 数の表の 1 行。`key` は機械が見る名前、`label` は人が読む名前。 */
export type Measured = {
  readonly key: string;
  readonly label: string;
  /** 測れなかったときは null (理由は `text`)。 */
  readonly value: number | null;
  readonly unit: string;
  readonly text: string;
};
