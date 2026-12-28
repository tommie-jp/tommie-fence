import type { SpiceNode, SpiceResult } from 'circuit-fence/src/core';
import { distinct } from './vectors.ts';

/**
 * 時間波形で見る場所。**記録する物と読む物を、同じ関数で決める** — 記録するのは見る場所だけなので、
 * ここと食い違うと、読む所で値が見つからない。
 */

/** 出口が決まらないときに、時間波形とスペクトルを見る節点の数。 */
const TRAN_NODES = 4;
const FFT_NODES = 3;
/** 波形にする電流計の数。 */
const METERS = 4;

const isNumbered = ({ net }: SpiceNode): boolean => /^N\d+$/.test(net);

/** `tran` で見る節点。入口と出口。出口が決まらなければ、名前のある節点から。 */
export function tranNodes({ nodes, input, output }: SpiceResult): readonly SpiceNode[] {
  if (output === null) return [...distinct(nodes)].sort((a, b) => Number(isNumbered(a)) - Number(isNumbered(b))).slice(0, TRAN_NODES);
  return distinct([...(input !== null && input.ref === '0' ? [{ net: input.part, node: input.node }] : []), output]);
}

/** `fft` で見る節点。出口だけ。決まらなければ、名前のある節点から。 */
export function fftNodes({ nodes, output }: SpiceResult): readonly SpiceNode[] {
  if (output !== null) return [output];
  const named = distinct(nodes).filter((node) => !isNumbered(node));
  return (named.length > 0 ? named : distinct(nodes)).slice(0, FFT_NODES);
}

/** `tran` で見る電流計。 */
export const metersOf = ({ elements }: SpiceResult): SpiceResult['elements'] => elements.filter(({ type }) => type === 'ammeter');
export const tranMeters = (spice: SpiceResult): SpiceResult['elements'] => metersOf(spice).slice(0, METERS);

/** 記録する物の名前。全部を記録する解析では null。 */
export function savedOf(spice: SpiceResult): readonly string[] | null {
  const kind = spice.analysis?.kind;
  if (kind !== 'tran' && kind !== 'fft') return null;
  const volts = (kind === 'tran' ? tranNodes(spice) : fftNodes(spice)).filter(({ node }) => node !== '0').map(({ node }) => `v(${node})`);
  const amps = kind === 'tran' ? tranMeters(spice).map(({ element }) => `i(${element})`) : [];
  const saved = [...volts, ...amps];
  return saved.length === 0 ? null : saved;
}

/**
 * ngspice に渡す字。見る場所だけを記録させる。使わない節点まで記録すると、長い波形が結果の大きさの上限に先に当たる。
 * 返すネットリストには書かない (ほかの所で回す人が、ほかの節点を見られなくなる)。
 */
export function deckToRun(spice: SpiceResult & { readonly deck: string }): string {
  const saved = savedOf(spice);
  return saved === null ? spice.deck : spice.deck.replace(/^\.tran /m, (line) => `.save ${saved.join(' ')}\n${line}`);
}

/** 渡されたモデルの行 (`G_…`) から中身を消す。配り直しを断るメーカーがあり、返したネットリストは記事に貼られうる。 */
export const deckToShow = (deck: string): string => deck
  // `GX_` は、渡された `.subckt` の中のモデルと下請け。名前ごと出さない。
  .replace(/^\.model GX_.*\n/gm, '')
  .replace(/^\.subckt GX_(?:(?!^\.ends$)[^])*^\.ends\n/gm, '')
  .replace(/^\.subckt (G_S\d+_\S*) (?:(?!^\.ends$)[^])*^\.ends$/gm, '* .subckt $1 (渡されたモデル。中身は載せない)')
  .replace(/^\.model (G_\d+_\S* [A-Z]+) .*$/gm, '* .model $1 (渡されたモデル。中身は載せない)');
