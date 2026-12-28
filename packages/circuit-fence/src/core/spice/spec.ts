import { safeToken } from '../errors.ts';

/**
 * `spice:` の欄の中身 (52 の docs/203)。**SPICE の行は受けない** — 解析も部品の値も語で書き、
 * 数はフェンスの読み方で読む (`1M` は 1 メガ。SPICE の `1M` は 1 ミリ)。
 */
export type SpiceAnalysis =
  | { readonly kind: 'op' | 'pz' | 'tf' | 'sens' }
  | ({ readonly kind: 'ac' | 'noise' | 'disto' | 'sp' } & FrequencySweep)
  | { readonly kind: 'tran' | 'fft'; readonly step: number; readonly stop: number; readonly start: number }
  /** `outer` は 2 つめの電源。1 つめを端から端まで振るたびに、1 段ずつ進む。 */
  | ({ readonly kind: 'dc'; readonly outer?: DcSweep } & DcSweep);

export type FrequencySweep = { readonly scale: 'dec' | 'oct' | 'lin'; readonly points: number; readonly from: number; readonly to: number };
/** 電源の ID か、温度 (`temp`)。 */
export type DcSweep = { readonly source: string; readonly from: number; readonly to: number; readonly step: number };

/** `dc` で電源の代わりに書くと、温度 (℃) を振る語。 */
export const TEMPERATURE = 'temp';

export type SpiceSetting = {
  readonly line: number | null;
  readonly numbers: Readonly<Partial<Record<NumberKey, number>>>;
  readonly model?: string;
  /** `on` `off` か、切り替えスイッチの共通の端がつながるピン (`throwSwitch.ts`)。 */
  readonly state?: string;
  /** 渡された `.subckt` の足の順に並べた、図のピンの名前 (`placeSubckt.ts`)。1 組が 1 回路ぶん。 */
  readonly nodes?: readonly (readonly string[])[];
  /** 時間波形を始めるときの、容量の電圧かコイルの電流。 */
  readonly ic?: InitialValue;
  /** 折れ線の電源の点 (`[時刻, 高さ]`。時刻は小さい順)。 */
  readonly pwl?: readonly PwlPoint[];
  /** 高さの鍵に書いてあった単位 (書いてあった物だけ)。電圧源か電流源かは、図と突き合わせるときに見る。 */
  readonly units?: Readonly<Partial<Record<LevelKey, LevelUnit>>>;
};
/** 電圧源なら V、電流源なら A で書く鍵。 */
export type LevelKey = 'ac' | 'offset' | 'pwl';
export type LevelUnit = 'V' | 'A';
export type PwlPoint = readonly [seconds: number, level: number];
export type InitialValue = { readonly value: number; readonly unit: 'V' | 'A' };

export type SpiceSpec = {
  readonly line: number | null;
  readonly analysis: SpiceAnalysis | null;
  /** 利得の分母にする電源の ID (`in:`)。 */
  readonly input: string | null;
  /** 見る節点のネットの名前 (`out:`)。`dc` では電流計の ID も書ける。 */
  readonly output: string | null;
  /** 回す温度 (℃)。書かなければ ngspice の既定 (27 ℃)。 */
  readonly temp: number | null;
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
const OHM: Unit = { symbol: '', prefixes: 'kMGmu', bare: true, example: '8 / 4.7k / 1M' };
const FARAD: Unit = { symbol: 'F', prefixes: 'munpf', bare: false, example: '100n / 47p' };
const HENRY: Unit = { symbol: 'H', prefixes: 'munp', bare: false, example: '100u / 10m / 1H' };
const DEGREE: Unit = { symbol: 'deg', prefixes: '', bare: true, negative: true, example: '90 / -90deg' };
const CELSIUS: Unit = { symbol: 'C', prefixes: '', bare: true, negative: true, example: '-40 / 27 / 85C' };
const PERCENT: Unit = { symbol: '%', prefixes: '', bare: false, example: '50%' };
const RATIO: Unit = { symbol: '', prefixes: '', bare: true, example: '0.99' };
/** 制御電源の利得 (V/V か A/V)。 */
const GAIN: Unit = { symbol: '', prefixes: 'kMGmun', bare: true, negative: true, example: '10 / 1m / -100k' };
/** 開いたスイッチの抵抗。 */
const OPEN_OHM: Unit = { ...OHM, example: '1M / 1G' };

/** 部品の欄に書ける数の鍵。`%` は 0〜1 に直して持つ。 */
export const NUMBER_KEYS = {
  r: OHM, c: FARAD, l: HENRY, v: VOLT, i: AMPERE,
  ac: VOLT, freq: HERTZ, offset: VOLT, phase: DEGREE, duty: PERCENT,
  z0: OHM, pos: PERCENT, lp: HENRY, ls: HENRY, k: RATIO, gbw: HERTZ, vp: VOLT, vn: VOLT,
  gain: GAIN, thr: VOLT, hys: VOLT, ron: OHM, roff: OPEN_OHM, td: SECOND,
} as const satisfies Record<string, Unit>;
export type NumberKey = keyof typeof NUMBER_KEYS;
export const SETTING_KEYS: readonly string[] = [...Object.keys(NUMBER_KEYS), 'ic', 'model', 'state', 'pwl', 'nodes'];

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

export const isLevelKey = (key: string): key is LevelKey => key === 'ac' || key === 'offset' || key === 'pwl';

/** 高さ。V か A で書ける (どちらでもないときは、V の読み方で断る)。 */
function readLevel(text: string): Read<number> {
  const volts = readNumber(text, VOLT);
  const amperes = volts.ok ? volts : readNumber(text, AMPERE);
  return amperes.ok ? amperes : volts;
}
/** 高さの字の終わりの単位。無ければ null。 */
export const levelUnitOf = (text: string): LevelUnit | null => (text.endsWith('V') ? 'V' : text.endsWith('A') ? 'A' : null);

export const readSetting = (key: NumberKey, text: string): Read<number> => (isLevelKey(key) ? readLevel(text) : readNumber(text, NUMBER_KEYS[key]));

/** 始めの値。V か A かで意味が変わるので、**単位を省かせない** (`ic=5` は断る)。 */
export function readInitial(text: string): Read<InitialValue> {
  const unit = text.endsWith('A') ? 'A' : 'V';
  const read = readNumber(text, unit === 'A' ? AMPERE : { ...VOLT, bare: false, example: '5V / 0V / 10mA' });
  if (!read.ok) return read;
  if (!text.endsWith(unit)) return bad(`${safeToken(text)} に単位がありません (容量は ic=5V、コイルは ic=10mA のように書きます)`);
  return good({ value: read.value, unit });
}

/** 折れ線の点の上限。速いパルスを 1,000 周期ほど並べた波 (1 周期に 4 点) が入る数。 */
export const MAX_PWL_POINTS = 10_000;
const PWL_EXAMPLE = 'pwl=0:0,1m:5,2m:0 のように「時刻:高さ」をコンマで並べます';

/** 折れ線 (`0:0,1m:5`)。時刻は秒 (0 だけは単位を省ける)、高さは V か A。 */
export function readPwl(text: string): Read<{ readonly points: readonly PwlPoint[]; readonly unit: LevelUnit | null }> {
  const words = text.split(',');
  if (words.length > MAX_PWL_POINTS) return bad(`折れ線の点は ${MAX_PWL_POINTS} 個までです (${words.length} 個あります)`);
  const points: PwlPoint[] = [];
  const units = new Set<LevelUnit>();
  for (const word of words) {
    const [time = '', level = '', more] = word.split(':');
    if (level === '' || more !== undefined) return bad(`${safeToken(word)} を読めません (${PWL_EXAMPLE})`);
    const at = readNumber(time === '0' ? '0s' : time, SECOND);
    if (!at.ok) return at;
    const high = readLevel(level);
    if (!high.ok) return high;
    const unit = levelUnitOf(level);
    if (unit !== null) units.add(unit);
    const last = points.at(-1);
    if (last !== undefined && at.value <= last[0]) return bad(`時刻は小さい順に書きます (${safeToken(word)})`);
    points.push([at.value, high.value]);
  }
  if (points.length < 2) return bad(`点が 2 つ以上要ります (${PWL_EXAMPLE})`);
  if (units.size > 1) return bad('高さの単位が V と A で混ざっています');
  return good({ points, unit: [...units][0] ?? null });
}

/** 絶対零度より上の、回せる温度。 */
const COLDEST = -270;
const HOTTEST = 1000;
const inRange = (celsius: number): boolean => celsius >= COLDEST && celsius <= HOTTEST;
const TEMPERATURE_RANGE = `温度は ${COLDEST}〜${HOTTEST} ℃ で書きます`;

export function readTemperature(text: string): Read<number> {
  const read = readNumber(text.trim(), CELSIUS);
  return !read.ok || inRange(read.value) ? read : bad(TEMPERATURE_RANGE);
}

const FORMS = 'op / ac dec 点数 始 終 / tran 刻み 長さ [記録の始め] / dc 電源のIDかtemp 始 終 刻み [2 つめの電源 始 終 刻み]'
  + ' / fft 刻み 長さ [記録の始め] / noise・disto・sp dec 点数 始 終 / pz / tf / sens';

const FREQUENCY_KINDS = ['ac', 'noise', 'disto', 'sp'] as const;
const TIME_KINDS = ['tran', 'fft'] as const;
const BARE_KINDS = ['op', 'pz', 'tf', 'sens'] as const;
const among = <Kind extends string>(kinds: readonly Kind[], word: string): Kind | undefined => kinds.find((kind) => kind === word);

function numbersOf(words: readonly string[], unit: Unit): Read<readonly number[]> {
  const values: number[] = [];
  for (const word of words) {
    const read = readNumber(word, unit);
    if (!read.ok) return read;
    values.push(read.value);
  }
  return good(values);
}

/** `dc` の電源 1 つ分 (`V1 0 5 100m`)。`temp` なら温度。 */
function readDcSweep([source = '', ...range]: readonly string[]): Read<DcSweep> {
  // 電流源を振るときは A で書く (`dc I1 0A 10m 1m`)。V と A の両方を受け、どちらかは回路図の電源で決まる。
  const first = numbersOf(range, source === TEMPERATURE ? CELSIUS : VOLT);
  const read = first.ok || source === TEMPERATURE ? first : numbersOf(range, { ...AMPERE, bare: true });
  if (!read.ok) return read;
  const [from = 0, to = 0, step = 0] = read.value;
  if (step <= 0 || to <= from) return bad('dc は 始 < 終、刻み > 0 で書きます');
  if (source === TEMPERATURE && !(inRange(from) && inRange(to))) return bad(TEMPERATURE_RANGE);
  return good({ source, from, to, step });
}

/** 解析の語 (`ac dec 50 10 1M`) を読む。頭の `.` (SPICE の行) は断る。 */
export function readAnalysis(text: string): Read<SpiceAnalysis> {
  const words = text.trim().split(/\s+/);
  const [kind = '', ...rest] = words;
  if (kind.startsWith('.')) return bad(`SPICE の行ではなく語で書きます (${FORMS})。数もフェンスの読み方です (1M は 1 メガ)`);
  const bareKind = among(BARE_KINDS, kind);
  if (bareKind !== undefined && rest.length === 0) return good({ kind: bareKind });

  const frequencyKind = among(FREQUENCY_KINDS, kind);
  if (frequencyKind !== undefined && rest.length === 4) {
    const [scale = '', count = '', ...range] = rest;
    if (scale !== 'dec' && scale !== 'oct' && scale !== 'lin') return bad(`${kind} の刻みは dec / oct / lin です (${safeToken(scale)})`);
    if (!/^\d+$/.test(count) || Number(count) < 1) return bad(`${kind} の点数は 1 以上の整数です (${safeToken(count)})`);
    const read = numbersOf(range, HERTZ);
    if (!read.ok) return read;
    const [from = 0, to = 0] = read.value;
    if (from <= 0 || to <= from) return bad(`${kind} の周波数は 0 より大きく、始 < 終 で書きます`);
    return good({ kind: frequencyKind, scale, points: Number(count), from, to });
  }

  const timeKind = among(TIME_KINDS, kind);
  if (timeKind !== undefined && (rest.length === 2 || rest.length === 3)) {
    const read = numbersOf(rest.map((word) => (word === '0' ? '0s' : word)), SECOND);
    if (!read.ok) return read;
    const [step = 0, stop = 0, start = 0] = read.value;
    if (step <= 0 || stop <= step || start >= stop) return bad(`${kind} は 0 < 刻み < 長さ、記録の始め < 長さ で書きます`);
    return good({ kind: timeKind, step, stop, start });
  }

  if (kind === 'dc' && (rest.length === 4 || rest.length === 8)) {
    const inner = readDcSweep(rest.slice(0, 4));
    if (!inner.ok || rest.length === 4) return inner.ok ? good({ kind: 'dc', ...inner.value }) : inner;
    const outer = readDcSweep(rest.slice(4));
    if (!outer.ok) return outer;
    if (outer.value.source === inner.value.source) return bad(`dc の 2 つの電源が同じです (${safeToken(inner.value.source)})`);
    return good({ kind: 'dc', ...inner.value, outer: outer.value });
  }
  return bad(`解析を読めません: ${safeToken(text)} (${FORMS})`);
}

/** 波 1 周期のあたりに ngspice が刻む点の数 (方形波の縁の前後で細かくなる。測ると 32 ほど)。 */
const POINTS_PER_CYCLE = 40;

const stepsOf = ({ from, to, step }: DcSweep): number => Math.floor((to - from) / step + 1e-9) + 1;

/** 回す前に見積もる点の数。上限は回す側が決める。`cycles` は、過渡解析の記録に入る波の周期の数 (記録の始めより前の点は残らない)。 */
export function pointsOf(analysis: SpiceAnalysis, cycles = 0): number {
  switch (analysis.kind) {
    case 'op': case 'pz': case 'tf': case 'sens': return 1;
    case 'ac': case 'noise': case 'disto': case 'sp': {
      if (analysis.scale === 'lin') return analysis.points;
      const spans = Math.log(analysis.to / analysis.from) / Math.log(analysis.scale === 'dec' ? 10 : 2);
      return Math.ceil(spans * analysis.points) + 1;
    }
    case 'tran': case 'fft': return Math.ceil((analysis.stop - analysis.start) / analysis.step - 1e-9) + 1 + Math.ceil(cycles * POINTS_PER_CYCLE);
    case 'dc': return stepsOf(analysis) * (analysis.outer === undefined ? 1 : stepsOf(analysis.outer));
  }
}
