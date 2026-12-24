import { safeToken } from '../errors.ts';

/**
 * `spice:` の欄の中身 (52 の docs/203)。**SPICE の行は受けない** — 解析も部品の値も語で書き、
 * 数はフェンスの読み方で読む (`1M` は 1 メガ。SPICE の `1M` は 1 ミリ)。
 */
export type SpiceAnalysis =
  | { readonly kind: 'op' }
  | { readonly kind: 'ac'; readonly scale: 'dec' | 'oct' | 'lin'; readonly points: number; readonly from: number; readonly to: number }
  | { readonly kind: 'tran'; readonly step: number; readonly stop: number; readonly start: number }
  | { readonly kind: 'dc'; readonly source: string; readonly from: number; readonly to: number; readonly step: number };

export type SpiceSetting = {
  readonly line: number | null;
  readonly numbers: Readonly<Partial<Record<NumberKey, number>>>;
  readonly model?: string;
  readonly state?: 'on' | 'off';
};

export type SpiceSpec = {
  readonly line: number | null;
  readonly analysis: SpiceAnalysis | null;
  /** 利得の分母にする電源の ID (`in:`)。 */
  readonly input: string | null;
  /** 見る節点のネットの名前 (`out:`)。 */
  readonly output: string | null;
  readonly parts: ReadonlyMap<string, SpiceSetting>;
};

export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };
const good = <T>(value: T): Read<T> => ({ ok: true, value });
const bad = <T>(message: string): Read<T> => ({ ok: false, message });

const EXPONENTS: Readonly<Record<string, number>> = { G: 9, M: 6, k: 3, '': 0, m: -3, u: -6, n: -9, p: -12, f: -15 };

/** 数 + 接頭辞を、丸めの誤差を足さずに数にする (`100n` は 1e-7)。 */
export const scaled = (digits: string, prefix: string): number => Number(`${digits}e${EXPONENTS[prefix] ?? 0}`);

type Unit = {
  readonly symbol: string;
  readonly prefixes: string;
  /** 接頭辞も単位も無い数を受けるか。 */
  readonly bare: boolean;
  readonly negative?: boolean;
  readonly example: string;
};

const HERTZ: Unit = { symbol: 'Hz', prefixes: 'kMG', bare: true, example: '1k / 455k / 1MHz' };
const SECOND: Unit = { symbol: 's', prefixes: 'munp', bare: false, example: '10u / 5ms / 1s' };
const VOLT: Unit = { symbol: 'V', prefixes: 'kmu', bare: true, negative: true, example: '5 / 100m / -5V' };
const AMPERE: Unit = { symbol: 'A', prefixes: 'munp', bare: false, negative: true, example: '1m / 10u / 1A' };
const OHM: Unit = { symbol: '', prefixes: 'kMGm', bare: true, example: '8 / 4.7k / 1M' };
const FARAD: Unit = { symbol: 'F', prefixes: 'munpf', bare: false, example: '100n / 47p' };
const HENRY: Unit = { symbol: 'H', prefixes: 'munp', bare: false, example: '100u / 10m / 1H' };
const DEGREE: Unit = { symbol: 'deg', prefixes: '', bare: true, negative: true, example: '90 / -90deg' };
const PERCENT: Unit = { symbol: '%', prefixes: '', bare: false, example: '50%' };
const RATIO: Unit = { symbol: '', prefixes: '', bare: true, example: '0.99' };

/** 部品の欄に書ける数の鍵。`%` は 0〜1 に直して持つ。 */
export const NUMBER_KEYS = {
  r: OHM, c: FARAD, l: HENRY, v: VOLT, i: AMPERE,
  ac: VOLT, freq: HERTZ, offset: VOLT, phase: DEGREE, duty: PERCENT,
  pos: PERCENT, lp: HENRY, ls: HENRY, k: RATIO, gbw: HERTZ,
} as const satisfies Record<string, Unit>;
export type NumberKey = keyof typeof NUMBER_KEYS;
export const SETTING_KEYS: readonly string[] = [...Object.keys(NUMBER_KEYS), 'model', 'state'];

function readNumber(text: string, unit: Unit): Read<number> {
  const symbol = unit.symbol === '' ? '' : `(${unit.symbol})?`;
  const prefixes = unit.prefixes === '' ? '()' : `([${unit.prefixes}]?)`;
  const found = new RegExp(`^(${unit.negative === true ? '-?' : ''}\\d+(?:\\.\\d+)?)${prefixes}${symbol}$`).exec(text);
  const hint = `(${unit.example} のように書きます)`;
  if (found === null) return bad(`${safeToken(text)} を読めません ${hint}`);
  const [, digits = '', prefix = '', written] = found;
  if (!unit.bare && prefix === '' && written === undefined) return bad(`${safeToken(text)} に接頭辞か単位がありません ${hint}`);
  const value = scaled(digits, prefix);
  if (!Number.isFinite(value)) return bad(`数が大きすぎます ${hint}`);
  return good(unit.symbol === '%' ? value / 100 : value);
}

export const readSetting = (key: NumberKey, text: string): Read<number> => readNumber(text, NUMBER_KEYS[key]);

const FORMS = 'op / ac dec 点数 始 終 / tran 刻み 長さ [記録の始め] / dc 電源のID 始 終 刻み';

function numbersOf(words: readonly string[], unit: Unit): Read<readonly number[]> {
  const values: number[] = [];
  for (const word of words) {
    const read = readNumber(word, unit);
    if (!read.ok) return read;
    values.push(read.value);
  }
  return good(values);
}

/** 解析の語 (`ac dec 50 10 1M`) を読む。頭の `.` (SPICE の行) は断る。 */
export function readAnalysis(text: string): Read<SpiceAnalysis> {
  const words = text.trim().split(/\s+/);
  const [kind = '', ...rest] = words;
  if (kind.startsWith('.')) return bad(`SPICE の行ではなく語で書きます (${FORMS})。数もフェンスの読み方です (1M は 1 メガ)`);
  if (kind === 'op' && rest.length === 0) return good({ kind: 'op' });

  if (kind === 'ac' && rest.length === 4) {
    const [scale = '', count = '', ...range] = rest;
    if (scale !== 'dec' && scale !== 'oct' && scale !== 'lin') return bad(`ac の刻みは dec / oct / lin です (${safeToken(scale)})`);
    if (!/^\d+$/.test(count) || Number(count) < 1) return bad(`ac の点数は 1 以上の整数です (${safeToken(count)})`);
    const read = numbersOf(range, HERTZ);
    if (!read.ok) return read;
    const [from = 0, to = 0] = read.value;
    if (from <= 0 || to <= from) return bad('ac の周波数は 0 より大きく、始 < 終 で書きます');
    return good({ kind: 'ac', scale, points: Number(count), from, to });
  }

  if (kind === 'tran' && (rest.length === 2 || rest.length === 3)) {
    const read = numbersOf(rest.map((word) => (word === '0' ? '0s' : word)), SECOND);
    if (!read.ok) return read;
    const [step = 0, stop = 0, start = 0] = read.value;
    if (step <= 0 || stop <= step || start >= stop) return bad('tran は 0 < 刻み < 長さ、記録の始め < 長さ で書きます');
    return good({ kind: 'tran', step, stop, start });
  }

  if (kind === 'dc' && rest.length === 4) {
    const [source = '', ...range] = rest;
    // 電流源を振るときは A で書く (`dc I1 0A 10m 1m`)。V と A の両方を受け、どちらかは回路図の電源で決まる。
    const volts = numbersOf(range, VOLT);
    const read = volts.ok ? volts : numbersOf(range, { ...AMPERE, bare: true });
    if (!read.ok) return read;
    const [from = 0, to = 0, step = 0] = read.value;
    if (step <= 0 || to <= from) return bad('dc は 始 < 終、刻み > 0 で書きます');
    return good({ kind: 'dc', source, from, to, step });
  }
  return bad(`解析を読めません: ${safeToken(text)} (${FORMS})`);
}

/** 波 1 周期のあたりに ngspice が刻む点の数 (方形波の縁の前後で細かくなる。測ると 32 ほど)。 */
const POINTS_PER_CYCLE = 40;

/** 回す前に見積もる点の数。上限は回す側が決める。`cycles` は、過渡解析の記録に入る波の周期の数 (記録の始めより前の点は残らない)。 */
export function pointsOf(analysis: SpiceAnalysis, cycles = 0): number {
  switch (analysis.kind) {
    case 'op': return 1;
    case 'ac': {
      if (analysis.scale === 'lin') return analysis.points;
      const spans = Math.log(analysis.to / analysis.from) / Math.log(analysis.scale === 'dec' ? 10 : 2);
      return Math.ceil(spans * analysis.points) + 1;
    }
    case 'tran': return Math.ceil((analysis.stop - analysis.start) / analysis.step - 1e-9) + 1 + Math.ceil(cycles * POINTS_PER_CYCLE);
    case 'dc': return Math.floor((analysis.to - analysis.from) / analysis.step + 1e-9) + 1;
  }
}

/** 解析を SPICE の行にする。 */
export function analysisLine(analysis: SpiceAnalysis, sourceElement: string): string {
  switch (analysis.kind) {
    case 'op': return '.op';
    case 'ac': return `.ac ${analysis.scale} ${analysis.points} ${analysis.from} ${analysis.to}`;
    case 'tran': return `.tran ${analysis.step} ${analysis.stop} ${analysis.start} ${analysis.step}`;
    case 'dc': return `.dc ${sourceElement} ${analysis.from} ${analysis.to} ${analysis.step}`;
  }
}
