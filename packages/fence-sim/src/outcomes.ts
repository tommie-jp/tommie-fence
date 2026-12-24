import type { SpiceResult } from 'circuit-fence/src/core';
import { curvesFigure, linesFigure } from './core/figure/graph.ts';
import type { Line } from './core/figure/graph.ts';
import { axisScale, measured, plain } from './core/format.ts';
import { TOO_LARGE_PERCENT, LINEAR_PERCENT, decibelsOf, harmonicsOf, measureHarmonics } from './core/measure/harmonics.ts';
import { measureNoise } from './core/measure/noise.ts';
import { CHECK_SWEEP, STRETCHES, agrees, measureRoots, measureTransfer, rootsOf, stretched, unstable } from './core/measure/poles.ts';
import { isReciprocal, measureScattering, scatteringOf } from './core/measure/scattering.ts';
import { measureSensitivity } from './core/measure/sensitivity.ts';
import { measureSpectrum, peaksOf, spectrumOf } from './core/measure/spectrum.ts';
import type { EngineResult, Measured, PlotName, Vector } from './core/types.ts';
import { distinct, find, findBare, inputOf, voltageOf } from './core/vectors.ts';

/**
 * 解析ごとの、結果の読み方。`op` `ac` `tran` は `simulate.ts` にあり、ここには残りを置く。
 *
 * 1 回の計算で足りない解析 (`disto` `sp` `pz`) は、同じネットリストの解析の行か電源の行だけを替えて回し足す。
 */
export type Deck = SpiceResult & { readonly deck: string };
export type Runner = (deck: string, plot?: PlotName) => Promise<EngineResult>;
export type Seen = { readonly measured: readonly Measured[]; readonly figure: string | null; readonly notes: readonly string[] };
export type Read = ({ readonly ok: true } & Seen) | { readonly ok: false; readonly reason: 'timeout' | 'large' | 'failed'; readonly message: string };

export type Context = { readonly spice: Deck; readonly vectors: readonly Vector[]; readonly operating: readonly Vector[]; readonly version: string; readonly run: Runner };

const seen = (rows: readonly Measured[], figure: string | null = null, notes: readonly string[] = []): Read => ({ ok: true, measured: rows, figure, notes });
const failed = (message: string): Read => ({ ok: false, reason: 'failed', message });
const MISSING = 'ngspice の結果に、読むはずの値がありません';
const COARSE = '山か谷が細く、刻みの間で大きく変わっています。その値は目安です (点数を増やすか、範囲を狭めます)';

/** 解析の行を、周波数を振る行に替える。 */
const asAc = (deck: string, sweep?: string): string =>
  deck.replace(/^\.(?:pz|disto) (.*)$/m, (_, words: string) => `.ac ${sweep ?? words}`);

const isCurrent = (spice: Deck, part: string): boolean => spice.elements.some((row) => row.part === part && row.element.startsWith('I'));

function noise({ spice, vectors, version }: Context): Read {
  const [axis, output, input] = [vectors[0], findBare(vectors, 'onoise_spectrum'), findBare(vectors, 'inoise_spectrum')];
  if (axis === undefined || output === null || input === null) return failed(MISSING);
  const parts = spice.elements.flatMap(({ part, element }) => {
    const own = findBare(vectors, `onoise_${element}`);
    return own === null ? [] : [{ part, density: own.real }];
  });
  // `.noise v(out) V1 …` の 3 語めが入口。
  const element = /^\.noise \S+ (\S+)/m.exec(spice.deck)?.[1] ?? '';
  const current = element.startsWith('I');
  const { scale, prefix } = axisScale(Array.from(output.real).reduce((a, b) => Math.max(a, b), 0));
  const down = Array.from(output.real, (value) => value / scale);
  const figure = axis.real.length < 2 || down.every((value) => value <= 0) ? null : curvesFigure({
    title: '出口の雑音', hertz: axis.real, log: true, version,
    y: { name: '雑音の密度', unit: `${prefix}V/√Hz`, log: down.every((value) => value > 0) },
    curves: [{ name: '出口', y: down }],
  });
  return seen(measureNoise({ hertz: axis.real, output: output.real, input: input.real, parts }, current), figure, [
    '数えているのは抵抗の熱雑音と、半導体の熱雑音・ショット雑音です。1/f 雑音 (低い周波数で増える分) はモデルに入っていません',
    ...(spice.elements.some(({ type }) => type === 'opamp') ? ['オペアンプは理想に近いモデルなので、雑音を出しません (実物の en・in の分だけ大きくなります)'] : []),
  ]);
}

async function disto({ spice, vectors, version, run }: Context): Promise<Read> {
  const third = await run(spice.deck, 'disto2');
  if (!third.ok) return third;
  const base = await run(asAc(spice.deck));
  if (!base.ok) return base;
  const node = spice.output?.node ?? '0';
  const [axis, first, second, triple] = [vectors[0], voltageOf(base.vectors, node), voltageOf(vectors, node), voltageOf(third.vectors, node)];
  if (axis === undefined || first === null || second === null || triple === null) return failed(MISSING);
  const found = harmonicsOf(axis.real, first, second, triple);
  const worst = Math.max(...found.second, ...found.third);
  const linear = worst < LINEAR_PERCENT;
  return seen(measureHarmonics(found), linear || axis.real.length < 2 ? null : curvesFigure({
    title: '高調波ひずみ', hertz: axis.real, log: true, version, y: { name: '基本波に対する大きさ', unit: 'dB' },
    curves: [{ name: '2 次', y: decibelsOf(found.second) }, { name: '3 次', y: decibelsOf(found.third) }].filter(({ y }) => y.some((value) => value > -200)),
  }), [
    linear ? 'ひずみを作る部品 (半導体) が信号の道に無いので、ひずみは 0 です' : '動作点のまわりの、小さい振幅での見積もりです。波形の潰れは入りません (大きい振幅は fft か tran で見ます)',
    ...(worst > TOO_LARGE_PERCENT ? [`${TOO_LARGE_PERCENT} % を越えた所は、振幅が大きすぎて見積もりが合いません。fft で確かめます`] : []),
  ]);
}

/** いちばん高い (`side` が 1) か低い (−1) 点が、隣の点と `step` dB より離れているか。刻みの間に本当の山があるしるし。 */
function isCoarse(decibels: readonly number[], side: 1 | -1, step: number): boolean {
  const at = decibels.reduce((best, value, i) => (value * side > (decibels[best] as number) * side ? i : best), 0);
  return [decibels[at - 1], decibels[at + 1]].some((next) => next !== undefined && Math.abs(next - (decibels[at] as number)) > step) && at > 0 && at < decibels.length - 1;
}

async function sp({ spice, vectors, version, run }: Context): Promise<Read> {
  if (spice.ports === null) return failed(MISSING);
  const { first, second } = spice.ports;
  const turned = spice.deck.split('\n').map((line) => (line.startsWith(`${first} `) ? line.replace(/ AC 2$/, ' AC 0') : line.startsWith(`${second} `) ? line.replace(/ AC 0$/, ' AC 2') : line)).join('\n');
  const back = await run(turned);
  if (!back.ok) return back;
  const portsOf = (from: readonly Vector[]) => ({ first: inputOf(from, spice), second: voltageOf(from, spice.output?.node ?? '0') });
  const [forward, backward] = [portsOf(vectors), portsOf(back.vectors)];
  const [axis] = vectors;
  if (axis === undefined || forward.first === null || forward.second === null || backward.first === null || backward.second === null) return failed(MISSING);
  const all = scatteringOf(axis.real, { first: forward.first, second: forward.second }, { first: backward.first, second: backward.second });
  const both = isReciprocal(all);
  // 反射がまったく無い所 (−400 dB) まで描くと、ほかの線が平らに見える。
  const shown = (values: readonly number[]): readonly number[] => values.map((value) => Math.max(value, -100));
  const curves = [{ name: 'S11', y: all.s11 }, { name: 'S21', y: all.s21 }, ...(both ? [] : [{ name: 'S12', y: all.s12 }]), { name: 'S22', y: all.s22 }];
  return seen(measureScattering(all), axis.real.length < 2 ? null : curvesFigure({
    title: 'S パラメータ', hertz: axis.real, log: true, version, y: { name: '大きさ', unit: 'dB' },
    curves: curves.map(({ name, y }) => ({ name, y: shown(y.decibels) })),
  }), [
    ...(both ? ['S12 は S21 と同じなので、省いています'] : []),
    ...(isCoarse(all.s21.decibels, 1, 0.5) || isCoarse(all.s11.decibels, -1, 3) || isCoarse(all.s22.decibels, -1, 3) ? [COARSE] : []),
  ]);
}

/** `ran` は `.pz` を回した結果。極が 1 つも無いと失敗で返ることもあるので、失敗でも応答を見てから決める。 */
export async function poleZero(ran: EngineResult, spice: Deck, run: Runner): Promise<Read> {
  if (!ran.ok && ran.reason !== 'failed') return ran;
  const response = await run(asAc(spice.deck, CHECK_SWEEP));
  if (!response.ok) return response;
  const [axis, output] = [response.vectors[0], voltageOf(response.vectors, spice.output?.node ?? '0')];
  if (axis === undefined || output === null) return failed(MISSING);
  let roots = rootsOf(ran.ok ? ran.vectors : []);
  for (const factor of STRETCHES) {
    if (agrees(roots, axis.real, output)) break;
    const again = await run(stretched(spice.deck, factor));
    if (!again.ok && again.reason !== 'failed') return again;
    roots = rootsOf(again.ok ? again.vectors : [], factor);
  }
  if (!agrees(roots, axis.real, output)) {
    return failed('ngspice の .pz が見つけた極と零点が、周波数特性と合いませんでした (見落としがあります)。まちがった極を答えにしないで止めます。ac で山と −3 dB を見ます');
  }
  return seen(measureRoots(roots), null, [
    ...(roots.poles.length + roots.zeros.length === 0 ? ['極も零点もありません (利得が周波数で変わらない回路です)'] : ['極と零点から組んだ応答が、ac で回した応答と 1 % 以内で合うことを確かめました']),
    ...(unstable(roots) ? ['右半面に極があるので、この動作点は安定しません (発振するか、電源側に張り付きます)'] : []),
  ]);
}

function transfer({ spice, vectors }: Context): Read {
  const current = /^\.tf \S+ I/m.test(spice.deck);
  const found = measureTransfer(vectors, current);
  if (found === null) return failed(MISSING);
  return seen(found.measured, null, found.blocked ? ['入口と出口が直流ではつながっていない (コンデンサで切れている) ので、利得は 0 です。信号の利得は ac で見ます'] : []);
}

function sensitivity({ spice, vectors, operating }: Context): Read {
  const output = voltageOf(operating, spice.output?.node ?? '0')?.real[0];
  if (output === undefined) return failed(MISSING);
  const { measured: rows, dropped } = measureSensitivity(vectors, spice, output);
  return seen(rows, null, [
    '出口の直流の電圧の感度です。効く部品から並べています (コンデンサとコイルは直流に効かないので出ません)',
    ...(rows.length === 0 ? ['出口の直流の電圧を動かす部品がありません (入口の直流が 0 V のときなど)'] : []),
    ...(dropped > 0 ? [`効き目の小さい ${dropped} 個は省きました`] : []),
  ]);
}

/** 出口が決まらないときに、スペクトルを見る節点の数。 */
const SHOWN_NODES = 3;

function spectrum({ spice, vectors, version }: Context): Read {
  const [axis] = vectors;
  const { analysis } = spice;
  if (axis === undefined || analysis?.kind !== 'fft') return failed(MISSING);
  const nodes = spice.output === null ? distinct(spice.nodes).filter(({ net }) => !/^N\d+$/.test(net)).slice(0, SHOWN_NODES) : [spice.output];
  const chosen = nodes.length > 0 ? nodes : distinct(spice.nodes).slice(0, SHOWN_NODES);
  // 記録の始めを書いてあれば全部を、無ければ始めの落ち着かない所を避けて後ろの半分を使う。
  const from = analysis.start > 0 ? analysis.start : analysis.stop / 2;
  const found = chosen.flatMap(({ net, node }) => {
    const vector = voltageOf(vectors, node);
    const read = vector === null ? null : spectrumOf({ time: axis.real, value: vector.real }, from, analysis.step, spice.frequencies);
    return read === null ? [] : [{ net, read }];
  });
  const [head] = found;
  if (head === undefined) return failed('短すぎて、成分に分けられません (長さを増やすか、刻みを細かくします)');
  const only = spice.frequencies.length === 1 ? spice.frequencies[0] ?? null : null;
  const rows = found.flatMap(({ net, read }) => measureSpectrum(read, net, only));
  const fastest = Math.max(...(spice.frequencies.length > 0 ? spice.frequencies : found.flatMap(({ read }) => peaksOf(read).slice(0, 1).map(({ hertz }) => hertz))), 0);
  const count = fastest > 0 ? Math.min(Math.ceil(fastest * 10 * head.read.length) + 1, head.read.hertz.length) : head.read.hertz.length;
  const top = Math.max(...found.map(({ read }) => read.levels.slice(0, count).reduce((best, value) => Math.max(best, value), -Infinity)));
  const ceiling = Math.ceil(top / 10) * 10;
  const bottom = ceiling - 120;
  const keep = found.flatMap(({ read }) => peaksOf(read).map(({ hertz }) => Math.round(hertz * read.length))).flatMap((at) => [at - 1, at, at + 1]).filter((at) => at >= 0 && at < count);
  return seen(rows, count < 3 || !Number.isFinite(top) ? null : curvesFigure({
    title: 'スペクトル', hertz: head.read.hertz.slice(0, count), log: false, version, keep: [...new Set(keep)],
    y: { name: 'レベル', unit: 'dBV', range: [bottom, ceiling] },
    curves: found.map(({ net, read }) => ({ name: net.replace(/[^A-Za-z0-9_]/g, '_'), y: read.levels.slice(0, count).map((value) => Math.max(value, bottom)) })),
  }), [
    'dBV は実効値です (0-p で 1 V の正弦波が −3.01 dBV)',
    head.read.aligned
      ? `電源の周期の整数倍 (${plain(head.read.length * 1000, 4)} ms) を切り出したので、窓関数は掛けていません`
      : `${spice.frequencies.length === 0 ? '周期を決める電源が無い' : '電源の周期の整数倍に揃う長さが無い'}ので、ハンの窓を掛けました (山が線 3〜4 本の幅になり、見分けられる間隔は ${plain(4 / head.read.length, 3)} Hz ほどです)`,
    ...(analysis.step * fastest * 9 * 4 > 1 ? ['刻みが粗いので、次数の高い成分は目安です (最も速い電源の 1 周期を 40 点より細かくします)'] : []),
  ]);
}

/** 図と表に並べる線の族の数 (graph フェンスの上限)。 */
const SHOWN_CURVES = 8;

/** 2 つめの電源が進むたびに、1 つめの値が始めへ戻る。戻った所で切る。 */
function runsOf(axis: ArrayLike<number>): readonly (readonly [number, number])[] {
  const starts = [0];
  for (let i = 1; i < axis.length; i += 1) if ((axis[i] as number) < (axis[i - 1] as number)) starts.push(i);
  return starts.map((from, index) => [from, starts[index + 1] ?? axis.length] as const);
}

/** 何番めを残すか。両端を含めて、間をあけて選ぶ。 */
const spread = (count: number): readonly number[] =>
  (count <= SHOWN_CURVES ? Array.from({ length: count }, (_, i) => i) : Array.from({ length: SHOWN_CURVES }, (_, i) => Math.round((i * (count - 1)) / (SHOWN_CURVES - 1))));

/** 出口が決まらないときに、特性を見る節点の数。 */
const SHOWN_DC_NODES = 4;

/** 電源か温度を振ったときの特性。見るのは出口の電圧か、`out:` に書いた電流計の電流。 */
function characteristic({ spice, vectors, version }: Context): Read {
  const [axis] = vectors;
  const { analysis, meter } = spice;
  if (axis === undefined || analysis?.kind !== 'dc') return failed(MISSING);
  const unit = meter === null ? 'V' : 'A';
  const looked = meter !== null
    ? [{ name: meter.part, vector: find(vectors, `i(${meter.element})`) }]
    : (spice.output === null
      ? [...distinct(spice.nodes)].sort((a, b) => Number(/^N\d+$/.test(a.net)) - Number(/^N\d+$/.test(b.net))).slice(0, analysis.outer === undefined ? SHOWN_DC_NODES : 1)
      : distinct([spice.output])).map(({ net, node }) => ({ name: net, vector: voltageOf(vectors, node) }));
  const runs = runsOf(axis.real);
  const { outer } = analysis;
  const picked = outer === undefined ? [0] : spread(runs.length);
  const isTemperature = (source: string): boolean => source === 'temp';
  const unitOf = (source: string): string => (isTemperature(source) ? '℃' : isCurrent(spice, source) ? 'A' : 'V');
  const labelOf = (index: number): string => {
    if (outer === undefined) return '';
    const value = outer.from + index * outer.step;
    if (isTemperature(outer.source)) return `temp=${plain(value, 5)}`;
    const { scale, prefix } = axisScale(Math.abs(value) < 1e-14 ? 1 : Math.abs(Number(value.toPrecision(5))));
    return `${outer.source}=${plain(Math.abs(value) < 1e-14 ? 0 : value / scale, 5)}${prefix}${unitOf(outer.source)}`;
  };
  const lines = looked.flatMap(({ name, vector }) => (vector === null ? [] : picked.map((index): Line => {
    const [from, to] = runs[index] ?? [0, 0];
    return { name, x: axis.real.slice(from, to), y: vector.real.slice(from, to), ...(outer === undefined ? {} : { label: labelOf(index) }) };
  })));
  if (lines.length === 0) return seen([]);
  const warm = isTemperature(analysis.source);
  return seen(lines.flatMap(({ name, label, x, y }) => {
    const values = Array.from(y);
    const [first, last] = [values[0] ?? 0, values.at(-1) ?? 0];
    const [key, said] = label === undefined ? [name, name] : [`${name}@${label}`, `${label} のときの ${name}`];
    return [
      measured(`${key}.first`, `${said} の始めの値`, first, unit),
      measured(`${key}.end`, `${said} の終わりの値`, last, unit),
      measured(`${key}.max`, `${said} の最大`, values.reduce((a, b) => Math.max(a, b), -Infinity), unit),
      measured(`${key}.min`, `${said} の最小`, values.reduce((a, b) => Math.min(a, b), Infinity), unit),
      ...(warm ? [measured(`${key}.perC`, `${said} の 1 ℃ あたりの変化 (端から端の平均)`, (last - first) / ((x[x.length - 1] ?? 0) - (x[0] ?? 0)), `${unit}/℃`)] : []),
    ];
  }), linesFigure(lines, warm ? { name: '温度', unit: '℃' } : { name: analysis.source.replace(/[^A-Za-z0-9_]/g, '_'), unit: unitOf(analysis.source) }, warm ? '温度特性' : '直流の特性', version, unit === 'V' ? undefined : { name: '電流', unit }), [
    ...(picked.length < runs.length ? [`${outer?.source ?? ''} は ${runs.length} 通り振りましたが、図と表は ${picked.length} 通りだけです (両端を含めて、間をあけて選びました)`] : []),
    ...(outer !== undefined && spice.output === null && meter === null ? [`出口が決まっていないので、${lines[0]?.name ?? ''} だけを見ました (端子に out と名付けるか、spice: に out: と書きます)`] : []),
    ...(warm || outer !== undefined && isTemperature(outer.source) ? [HEAT] : []),
  ]);
}

/** 温度を変えたときに言うこと。 */
export const HEAT = '温度で変わるのは半導体だけです。抵抗・コンデンサ・コイルの値、ツェナー電圧、トランジスタの hFE は変わらないモデルです';

/** 解析の種類に合う読み方。`op` `ac` `tran` には無い。 */
export function readerOf(kind: string | undefined): ((context: Context) => Read | Promise<Read>) | null {
  switch (kind) {
    case 'noise': return noise;
    case 'disto': return disto;
    case 'sp': return sp;
    case 'tf': return transfer;
    case 'sens': return sensitivity;
    case 'fft': return spectrum;
    case 'dc': return characteristic;
    default: return null;
  }
}
