import { formatHertzReading, formatHertzShort } from 'fence-kit';
import type { Lang, SpectralLine } from 'fence-kit';
import { notice } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import { labelsOf } from '../render/labels.ts';
import type { FenceDocument, FenceError } from '../types.ts';
import type { Device, LevelUnit } from './device.ts';
import { SYNTH_BUDGET, fftTrace, linesWithin, resolutionOf } from './fftTrace.ts';
import { heldTrace, snapshotsOf } from './hold.ts';
import type { HoldRoom } from './hold.ts';
import { fromUnit, toUnit, dbvFromDbm, formatSetting } from './level.ts';
import { autoRbw, floorOf, inputNotice, rbwProblem } from './receiver.ts';
import { linesOfSignal, peakOf } from './signal.ts';
import { deviceSweep, frequenciesOf, rangeNotice, snapPoints } from './sweep.ts';
import type { SweepText } from './sweep.ts';
import { sweptTrace } from './sweptTrace.ts';
import type { Point } from './trace.ts';
import type { WaveSpec } from 'fence-kit';

/**
 * 画面の中身を計算する — **機種の型で道を分ける** (FFT 型は窓と FFT、掃引型は線と受信機)。
 * 補った既定のうち**図の中身を決める物は言う** (`sweep:` `samples:` `window:` `points:`
 * `rbw:` の auto、generic のフロア)。見た目 (`ref:` `scale:` `unit:`) は状態の行と目盛に出るので言わない。
 */
export type Screen = {
  readonly start: number;
  readonly stop: number;
  readonly centered: boolean;
  readonly unit: LevelUnit;
  /** 上端 (表示の単位)。 */
  readonly ref: number;
  readonly scale: number;
  /** 理想の点の列 (表示の単位)。描く物が無ければ空。 */
  readonly points: readonly Point[];
  /** MAX HOLD のトレース (`hold:`。今の掃引 `signal:` も含めた点ごとの最大)。無ければ空。 */
  readonly held: readonly Point[];
  /** 積んだ掃引の数 (`hold:` が無ければ 0)。 */
  readonly holdSweeps: number;
  /** 状態の行の字。1 行目 (機種と掃引) と 2 行目 (受信機と表示)。 */
  readonly status: readonly [readonly string[], readonly string[]];
  readonly said: readonly FenceError[];
  readonly errors: readonly FenceError[];
};

/** FFT 型の窓の既定 (WaveForms の既定は Flat-top と記憶 — 要確認)。 */
export const DEFAULT_WINDOW = 'flattop';
/** 目盛 1 つの既定 (dB)。 */
export const DEFAULT_SCALE = 10;

const WINDOW_LABEL = { rect: 'Rectangular', hann: 'Hann', flattop: 'Flat Top' } as const;

const hz = (f: number): string => formatHertzShort(f);

/**
 * キーが書いてあったか (読めなかった物も)。**書いてあって読めなかったキーは「無いので既定で」とは
 * 言わない** — 読めない行のエラーが先に出ていて、「無い」と重ねて言うと書き手が迷う。
 */
const wrote = (doc: FenceDocument, ...keys: readonly string[]): boolean => keys.some((key) => doc.keys.includes(key));

/** 掃引の字 (`START 0 Hz` `STOP 960 MHz` か `CENTER 30 MHz` `SPAN 2 MHz`)。 */
const sweepWords = (sweep: SweepText, centered: boolean): readonly string[] => (centered
  ? [`CENTER ${hz((sweep.start + sweep.stop) / 2)}`, `SPAN ${hz(sweep.stop - sweep.start)}`]
  : [`START ${hz(sweep.start)}`, `STOP ${hz(sweep.stop)}`]);

type Common = { readonly sweep: SweepText; readonly centered: boolean; readonly unit: LevelUnit; readonly ref: number; readonly scale: number };

function common(doc: FenceDocument, device: Device, said: FenceError[]): Common {
  const sweep = doc.sweep?.value ?? deviceSweep(device);
  if (doc.sweep === null && !wrote(doc, 'sweep', 'center', 'span')) said.push(notice(`sweep: が無いので ${device.label} の範囲 (${hz(sweep.start)}〜${hz(sweep.stop)}) で描いています`, null));
  const outside = rangeNotice(device, sweep.start, sweep.stop);
  if (outside !== null) said.push(notice(outside, doc.sweep?.line ?? null));
  const unit = doc.unit?.value ?? device.defaultUnit;
  // 上端を書かなければ機種の既定 (dBm)。**FFT 型で dBV を選んだときは昔からの 0 dBV** にする —
  // 既定の 15 dBm を換算すると 1.99 dBV の半端な値になり、WaveForms の画面の感覚とずれる
  const defaultRef = device.kind === 'fft' && unit === 'dBV'
    ? 0
    : toUnit(fromUnit(device.defaultRef, device.defaultUnit), unit);
  const ref = doc.ref === null
    ? defaultRef
    : toUnit(fromUnit(doc.ref.value.value, doc.ref.value.unit), unit);
  return { sweep, centered: doc.sweep?.value.centered ?? false, unit, ref: Math.round(ref * 100) / 100, scale: doc.scale?.value ?? DEFAULT_SCALE };
}

const display = (c: Common): readonly string[] => [`REF ${formatSetting(c.ref, c.unit)}`, `${formatSetting(c.scale, 'dB')}/div`];

type Held = { readonly held: readonly Point[]; readonly sweeps: number };

/**
 * `hold:` があれば掃引ごとの点を作って点ごとの最大を取る (道は 1 つ — 今の掃引と同じ `compute`)。
 * **今の掃引 (`signal:`) も保持に入る** (実機は今の掃引も積む)。`signal:` が無ければ今の掃引は描かない。
 */
function holdOf(
  doc: FenceDocument, room: HoldRoom, live: readonly Point[],
  compute: (waves: readonly WaveSpec[], sweeps: number) => readonly Point[], said: FenceError[],
): Held {
  if (doc.hold.length === 0) return { held: [], sweeps: 0 };
  const plan = snapshotsOf(doc.hold, room);
  said.push(...plan.said);
  // 掃引の数も渡す (FFT 型は、手間の上限を全部の掃引で分け合う)。
  const held = heldTrace(plan.waves, doc.signal.length > 0 && live.length > 0 ? live : null, (waves) => compute(waves, plan.waves.length));
  return { held, sweeps: plan.waves.length };
}

const withHold = (words: readonly string[], sweeps: number): readonly string[] => (sweeps > 0 ? ['MAX HOLD', ...words] : words);

function fftScreen(doc: FenceDocument, device: Device, c: Common, said: FenceError[], lang: Lang): Screen {
  // samples: と window: の既定は、計算する物 (signal: か floor:) があるときだけ言う (図の中身を決めないので)。
  const computes = doc.signal.length > 0 || doc.floor !== null;
  const samples = doc.samples?.value ?? device.samples?.default ?? 8192;
  if (doc.samples === null && computes && !wrote(doc, 'samples')) said.push(notice(`samples: が無いので ${samples} で描いています`, null));
  const window = doc.window?.value ?? DEFAULT_WINDOW;
  if (doc.window === null && computes && !wrote(doc, 'window')) said.push(notice(`window: が無いので ${window} で描いています`, null));
  const { start, stop } = c.sweep;
  const df = resolutionOf(stop, samples);
  const bins = Math.floor((stop - start) / df) + 1;
  if (bins < 20) {
    said.push(notice(`分解能 (${formatHertzReading(df)}) に比べて掃引が狭いので bin が ${bins} 個しかありません (samples: を増やすか掃引を広くします)`, doc.sweep?.line ?? null));
  }
  const signal = doc.signal.map((one) => one.value);
  const limit = device.maxInput?.volts;
  if (limit !== undefined && peakOf(signal) > limit) {
    said.push(notice(`入力の上限 ±${limit} V を超えています (波の peak の和が ${peakOf(signal).toFixed(1)} V)`, doc.signal[0]?.line ?? null));
  }
  const floor = doc.floor === null ? null : fromUnit(doc.floor.value.value, doc.floor.value.unit);
  const read = signal.length === 0 && floor === null ? null : fftTrace({ signal, start, stop, samples, window, floor });
  if (read?.truncated === true) said.push(notice(`線が多すぎるので Nyquist より下の ${Math.floor(SYNTH_BUDGET / samples)} 本で打ち切りました`, doc.signal[0]?.line ?? null));
  const convert = (list: readonly Point[]): readonly Point[] => list.map((point) => ({ ...point, level: toUnit(point.level, c.unit) }));
  const live = convert(read?.points ?? []);
  const grid = { grid: [], rbw: null, cap: LIMITS.holdSweepsFft };
  // **積む掃引は、全部で 1 回ぶんの手間に収める。** 掃引ごとに上限いっぱいまで組むと、32 掃引で 4 行のフェンスが 8〜35 秒かかり、
  // その間プレビューも検査も止まる (同期の計算なので、エディタごと固まる)。
  let cut: number | null = null;
  const hold = holdOf(doc, grid, live, (waves, sweeps) => {
    const budget = Math.floor(SYNTH_BUDGET / sweeps);
    const one = fftTrace({ signal: waves, start, stop, samples, window, floor, budget });
    if (one.truncated) cut = linesWithin(budget, samples);
    return convert(one.points);
  }, said);
  if (cut !== null) {
    said.push(notice(`hold: の掃引が多いので、掃引ごとの線を Nyquist より下の ${cut} 本で打ち切りました (掃引の数か samples: を減らすと増えます)`, doc.hold[0]?.line ?? null));
  }
  const points = doc.hold.length > 0 && doc.signal.length === 0 ? [] : live;
  const first = [device.label, `${hz(start)}${labelsOf(lang).through}${hz(stop)}`, `${samples} pt`, `${labelsOf(lang).resolution} ${formatHertzReading(df)}`, WINDOW_LABEL[window]];
  return {
    start, stop, centered: c.centered, unit: c.unit, ref: c.ref, scale: c.scale, points, held: hold.held, holdSweeps: hold.sweeps,
    status: [first, withHold(display(c), hold.sweeps)], said, errors: [],
  };
}

function sweptScreen(doc: FenceDocument, device: Device, c: Common, said: FenceError[]): Screen {
  const errors: FenceError[] = [];
  const written = c.sweep.points ?? doc.points?.value ?? null;
  const fallback = device.points?.default ?? 450;
  const sweepUnread = doc.sweep === null && wrote(doc, 'sweep', 'center', 'span');
  if (written === null && !wrote(doc, 'points') && !sweepUnread) said.push(notice(`points: が無いので ${fallback} 点で描いています`, null));
  const snapped = snapPoints(device, written ?? fallback);
  if (snapped.said !== null) said.push(notice(snapped.said, doc.points?.line ?? doc.sweep?.line ?? null));
  const points = snapped.points;
  const { start, stop } = c.sweep;
  const auto = autoRbw(device, stop - start, points);
  const problem = doc.rbw === null ? null : rbwProblem(device, doc.rbw.value);
  if (problem !== null) errors.push({ message: problem, line: doc.rbw?.line ?? null });
  const rbw = doc.rbw === null || problem !== null ? auto : doc.rbw.value;
  if (doc.rbw === null && !wrote(doc, 'rbw')) said.push(notice(`rbw: が無いので ${hz(rbw)} (掃引の幅 ÷ 点数から選んだ値) で描いています`, null));
  const atten = doc.atten?.value ?? 0;
  const lna = doc.lna?.value ?? false;
  const writtenFloor = doc.floor === null ? null : toUnit(fromUnit(doc.floor.value.value, doc.floor.value.unit), 'dBm');
  if (device.danl === undefined && writtenFloor === null && !wrote(doc, 'floor')) {
    said.push(notice(`${device.label} のフロアは floor: で書きます (いまは ${formatSetting(floorOf(device, rbw, 0, false, null), 'dBm')} で描いています)`, null));
  }
  const floor = floorOf(device, rbw, atten, lna, writtenFloor);
  const read = linesOfSignal(doc.signal.map((one) => one.value), stop + 5 * rbw, LIMITS.lines);
  if (read.truncated) said.push(notice(`線が多すぎるので ${LIMITS.lines} 本で打ち切りました`, doc.signal[0]?.line ?? null));
  const tooMuch = inputNotice(device, read.lines);
  if (tooMuch !== null) said.push(notice(tooMuch, doc.signal[0]?.line ?? null));
  const traceOf = (lines: readonly SpectralLine[]): readonly Point[] => sweptTrace({ lines, start, stop, points, rbw, floor })
    .map((point) => ({ ...point, level: toUnit(dbvFromDbm(point.level), c.unit) }));
  const trace = traceOf(read.lines);
  const room = { grid: frequenciesOf(c.sweep, points), rbw, cap: LIMITS.holdSweeps };
  const hold = holdOf(doc, room, trace, (waves) => traceOf(linesOfSignal(waves, stop + 5 * rbw, LIMITS.lines).lines), said);
  const first = [device.label, ...sweepWords(c.sweep, c.centered), `${points} pt`];
  const second = withHold([`RBW ${hz(rbw)}`, `ATT ${formatSetting(atten, 'dB')}`, ...(lna ? ['LNA'] : []), ...display(c)], hold.sweeps);
  return {
    start, stop, centered: c.centered, unit: c.unit, ref: c.ref, scale: c.scale,
    points: doc.hold.length > 0 && doc.signal.length === 0 ? [] : trace, held: hold.held, holdSweeps: hold.sweeps,
    status: [first, second], said, errors,
  };
}

export function screenOf(doc: FenceDocument, device: Device, lang: Lang = 'ja'): Screen {
  const said: FenceError[] = [];
  const c = common(doc, device, said);
  return device.kind === 'fft' ? fftScreen(doc, device, c, said, lang) : sweptScreen(doc, device, c, said);
}
