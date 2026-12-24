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

/** 1 回で結果の表が何枚も出る解析の、欲しい 1 枚。`.disto` は 2 次と 3 次の高調波が別の表で出る。 */
export type PlotName = 'disto1' | 'disto2';

export type RunOptions = {
  readonly timeoutMs: number;
  readonly maxValues: number;
  /** 省くと 1 枚め。 */
  readonly plot?: PlotName;
};

/**
 * 動作点が解けないと、ngspice は 10 µs ほど回した**途中の値**を動作点として続ける。その先の数は全部ずれるので、答えにしない。
 */
export const UNSETTLED = /transient op/i;
export const UNSETTLED_MESSAGE = '動作点 (直流の電圧) が解けませんでした。電源どうしの輪や、直流の道の無い所が無いかを見ます';

export const TOO_LARGE = '結果が大きすぎます (刻みを粗くするか、範囲を狭めます)';

export type EngineName = 'wasm' | 'process';
/** どの ngspice で回すか。 */
export type EngineId = { readonly name: EngineName; readonly version: string };

/** ngspice の動かし方。**受け取った字を回すだけ**で、フェンスも上限も知らない。 */
export type Engine = {
  readonly name: EngineName;
  /** ngspice の版。回さずに答える。無ければ null。 */
  readonly version: () => Promise<string | null>;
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
