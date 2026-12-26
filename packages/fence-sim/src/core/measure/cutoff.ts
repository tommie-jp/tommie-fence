import { readSpiceNumber } from 'circuit-fence/src/core';
import type { SpiceAnalysis, SpiceResult } from 'circuit-fence/src/core';
import { quantity } from '../format.ts';
import type { Vector } from '../types.ts';
import { voltageOf } from '../vectors.ts';

/**
 * 動作点で切れている (電流がほとんど流れない) トランジスタを探す。
 *
 * バイアスを誤った増幅回路は、計算そのものは通る。利得の数だけ見ると気づきにくいので、名前で言う。
 * 電流はエンジンに聞かず、節点の電圧とネットリストのモデルから決める (2 つのエンジンで同じ答えになる)。
 */
export type CutOff = {
  readonly part: string;
  /** 見た 2 つのピン (`ベース–エミッタ間`)。 */
  readonly across: string;
  readonly volts: number;
};

export const OFF_LABEL = '切れているトランジスタ';

/** これより小さいコレクタ電流 (A) は、流れていないと見る。温度を上げた回路を取り違えないように、小さめに取る。 */
const OFF_AMPS = 1e-8;
/** 27 ℃ の熱電圧 (V)。 */
const THERMAL_VOLTS = 0.02585;
/** モデルに書いていないときの、ngspice の既定の値。 */
const DEFAULT_IS = 1e-16;
const DEFAULT_JFET_VTO = -2;
/** これより小さい電圧 (V) は、計算の残りかすなので 0 と言う。 */
const ZERO_VOLTS = 1e-6;

type Model = { readonly kind: string; readonly isP: boolean; readonly value: (...keys: readonly string[]) => number | null };

/** ネットリストの `.model 名前 種類 (鍵=値 …)` を読む。 */
function modelOf(lines: readonly string[], name: string): Model | null {
  const found = /^\.model \S+ ([A-Z]+) \((.*)\)$/.exec(lines.find((line) => line.startsWith(`.model ${name} `)) ?? '');
  if (found === null) return null;
  const [, kind = '', params = ''] = found;
  const values = new Map(params.split(' ').map((word) => {
    const [key = '', text = ''] = word.split('=');
    return [key.toUpperCase(), readSpiceNumber(text)] as const;
  }));
  return {
    kind,
    isP: ['PNP', 'PMOS', 'PJF'].includes(kind) || values.has('PCHAN'),
    value: (...keys) => keys.map((key) => values.get(key) ?? null).find((value) => value !== null) ?? null,
  };
}

/** `forward` は、制御のピンから両端のピンを見た電圧の大きいほう (P 形は符号を返した物)。決められなければ null。 */
function isOff({ kind, isP, value }: Model, forward: number): boolean | null {
  if (kind === 'NPN' || kind === 'PNP') {
    return (value('IS') ?? DEFAULT_IS) * Math.exp(forward / ((value('NF') ?? 1) * THERMAL_VOLTS)) < OFF_AMPS;
  }
  // JFET のしきい値は、P 形でも N 形と同じ符号で書く。
  if (kind === 'NJF' || kind === 'PJF') return forward <= (value('VTO', 'VT0') ?? DEFAULT_JFET_VTO);
  // しきい値を書かない MOSFET のモデルは、作りの寸法から決まるので見ない。
  const threshold = value('VTO', 'VT0', 'VTH0');
  return threshold === null ? null : forward <= (isP ? -threshold : threshold);
}

/** 動作点の電圧から、切れているトランジスタを拾う。 */
export function cutOff(spice: SpiceResult & { readonly deck: string }, operating: readonly Vector[]): readonly CutOff[] {
  const lines = spice.deck.split('\n');
  return spice.elements.flatMap(({ part, element }): CutOff[] => {
    if (!/^[QMJ]/.test(element)) return [];
    // `Q1 コレクタ ベース エミッタ … モデル`。MOSFET と JFET も、ドレイン・ゲート・ソースの順。
    const words = lines.find((line) => line.startsWith(`${element} `))?.split(' ') ?? [];
    const [upper, control, lower] = words.slice(1, 4).map((node) => voltageOf(operating, node)?.real[0]);
    const model = modelOf(lines, words.at(-1) ?? '');
    if (model === null || upper === undefined || control === undefined || lower === undefined) return [];
    const sign = model.isP ? -1 : 1;
    // 逆向きに使った物 (コレクタとエミッタが逆) も、流れていれば切れていない。
    const forward = Math.max(sign * (control - lower), sign * (control - upper));
    const across = element.startsWith('Q') ? 'ベース–エミッタ間' : 'ゲート–ソース間';
    return isOff(model, forward) === true ? [{ part, across, volts: Math.abs(control - lower) < ZERO_VOLTS ? 0 : control - lower }] : [];
  });
}

/** 動作点が答えを決める解析か。時間波形は、切れた所から始まるスイッチの回路が多いので見ない。`dc` は動作点を動かす。 */
export function watchesBias(kind: SpiceAnalysis['kind'] | undefined): boolean {
  return kind !== undefined && kind !== 'tran' && kind !== 'fft' && kind !== 'dc';
}

export const noteOf = ({ part, across, volts }: CutOff): string =>
  `${part} は動作点で切れています (${across} ${quantity(volts, 'V')}。電流がほとんど流れないので、信号を増幅しません)。わざと切っているのでなければ、バイアスの抵抗と、${across.startsWith('ベース') ? 'ベース' : 'ゲート'}へ直流でつながっている部品を見ます`;
