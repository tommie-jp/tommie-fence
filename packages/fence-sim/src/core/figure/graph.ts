import { axisScale, digits, plain } from '../format.ts';
import type { AcSummary, Response } from '../measure/ac.ts';
import { simplify } from '../simplify.ts';

/** graph フェンスの 1 本。`name` に使えない字は落としてから渡す。 */
export type Line = {
  readonly name: string;
  readonly x: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  /** 線の族 (`V2=1V` `temp=-40`)。書いてあれば `name` の代わりに出す。 */
  readonly label?: string;
  /** 縦の量。図の縦の量と違うとき (電圧の図に載せる電流) だけ書く。別の枠に積む。 */
  readonly axis?: Axis;
};

/** 1 本に載せる点の数。図の幅 (数百 px) に足り、AI に返す字が膨らみすぎない数。 */
export const POINTS_PER_LINE = 200;
/** graph フェンスが縦に積める枠の数。 */
const FRAMES = 3;

/** 横の位置の字。長く回した終わりの所だけを見せる図では、6 桁だと縁の両側が同じ字になるので、桁を足す。 */
function placeOf(x: ArrayLike<number>): (value: number) => string {
  const [first, last] = [x[0] ?? 0, x[x.length - 1] ?? 0];
  const zoom = last > first ? Math.max(Math.ceil(Math.log10(Math.max(Math.abs(first), Math.abs(last)) / (last - first))), 0) : 0;
  return (value) => plain(value, Math.min(6 + zoom, 12));
}

/** 点の並び。縦の数は 6 桁に丸める。 */
const rows = ({ x, y }: Line, xScale: number, yScale: number, log = false, keep: readonly number[] = []): readonly string[] => {
  const place = placeOf(x);
  const seen = new Set<string>();
  return simplify(log ? Array.from(x, Math.log) : x, y, POINTS_PER_LINE, keep).flatMap((index) => {
    const at = place((x[index] as number) / xScale);
    // 丸めて同じ x になった点は、graph フェンスが断るので 1 つにする。
    if (seen.has(at)) return [];
    seen.add(at);
    return [`    - ${at} ${digits((y[index] as number) / yScale)}`];
  });
};

/** 線の名前。使えない字を直して同じになった名前には、番号を付ける。 */
function namesOf(lines: readonly Line[]): readonly string[] {
  const names: string[] = [];
  for (const { name, label } of lines) {
    const base = label === undefined ? name.replace(/[^A-Za-z0-9_]/g, '_') : label.replace(/[^A-Za-z0-9_=.+µ-]/g, '_');
    let unique = base;
    for (let count = 2; names.includes(unique); count += 1) unique = `${base}_${count}`;
    names.push(unique);
  }
  return names;
}

/**
 * 図の注釈。最後に**道具の名前と ngspice の版**を、グラフの下の字で書く — AI がほかの所の ngspice で回した図と、
 * 見ただけで分かれるように。題には入れない (題は「何が読めるか」を書く所で、AI や人が書き替える)。
 */
const notesOf = (version: string, marks: readonly number[] = []): readonly string[] => [
  'notes:',
  ...marks.map((value) => `  - mark ${digits(Number(value.toPrecision(4)))}`),
  `  - text below: tommie-fence の ngspice ${version} で計算`,
];

/** 周波数特性の graph フェンス (囲みの ``` の無い中身)。利得と位相を縦に積み、−3 dB に印を付ける。 */
export function responseFigure(response: Response, { low, high }: AcSummary, gain: boolean, version: string): string {
  const { hertz, decibels, degrees } = response;
  const [from = 1, to = 1] = [hertz[0], hertz.at(-1)];
  const marks = [low, high].filter((value): value is number => value !== null);
  // 印の両隣の点を残す (間引いた線の上で読むと、−3 dB の印が −3.04 dB になる)。
  const keep = marks.flatMap((mark) => {
    const after = Array.from(hertz).findIndex((value) => value >= mark);
    return after > 0 ? [after - 1, after] : [];
  });
  return [
    'title: 周波数特性 (シミュレーション)',
    `x: 周波数 Hz log ${digits(from)}..${digits(to)}`,
    'y:',
    `  - ${gain ? '利得' : '電圧'} dB`,
    '  - 位相 deg',
    'lines:',
    `  ${gain ? '利得' : '電圧'} dB:`,
    ...rows({ name: '', x: hertz, y: decibels }, 1, 1, true, keep),
    '  位相 deg:',
    ...rows({ name: '', x: hertz, y: degrees }, 1, 1, true, keep),
    ...notesOf(version, marks),
  ].join('\n');
}

const largest = (lines: readonly Line[], pick: 'x' | 'y'): number =>
  lines.reduce((best, line) => Array.from(line[pick]).reduce((size, value) => Math.max(size, Math.abs(value)), best), 0);

/** 軸の両端を、範囲の 1/100 より細かい所で外側へ丸める (`15.0006` を `15` に)。 */
function roundOut(from: number, to: number): readonly [number, number] {
  if (to <= from) return [from, to];
  const step = 10 ** (Math.floor(Math.log10(to - from)) - 2);
  return [Math.floor(from / step + 1e-6) * step, Math.ceil(to / step - 1e-6) * step];
}

/** ほかの線よりこれだけ小さい線は、同じ枠では平らに見えるので、単位を替えて別の枠にする。 */
const SMALL = 20;

export type Axis = { readonly name: string; readonly unit: string };
const VOLTAGE: Axis = { name: '電圧', unit: 'V' };
export const CURRENT: Axis = { name: '電流', unit: 'A' };

/** 時間波形と、電源を振ったときの特性。同じくらいの大きさの線は、1 つの枠で同じ尺度にして比べる。 */
export function linesFigure(lines: readonly Line[], x: Axis, title: string, version: string, y: Axis = VOLTAGE): string {
  const across = axisScale(largest(lines, 'x'));
  const ends = roundOut((lines[0]?.x[0] ?? 0) / across.scale, (lines[0]?.x[(lines[0]?.x.length ?? 1) - 1] ?? 0) / across.scale);
  const names = namesOf(lines);
  const place = placeOf(lines[0]?.x ?? []);
  const axisOf = (line: Line): Axis => line.axis ?? y;
  const scaleOf = (line: Line): ReturnType<typeof axisScale> => {
    const top = largest(lines.filter((other) => axisOf(other).unit === axisOf(line).unit), 'y');
    // 線の族は、小さい線も同じ尺度で比べる。
    if (line.label !== undefined) return axisScale(top);
    const size = largest([line], 'y');
    return axisScale(size > 0 && size * SMALL < top ? size : top);
  };
  const frameOf = (line: Line): string => `${axisOf(line).name} ${scaleOf(line).prefix}${axisOf(line).unit}`;
  const framesOf = (some: readonly Line[]): readonly string[] => [...new Set(some.map(frameOf))];
  // 別の量の線があれば、その枠を 1 つは残す。
  const others = framesOf(lines.filter(({ axis }) => axis !== undefined));
  const main = framesOf(lines.filter(({ axis }) => axis === undefined)).slice(0, FRAMES - Math.min(others.length, 1));
  const frames = [...main, ...others].slice(0, FRAMES);
  const shown = lines.filter((line) => frames.includes(frameOf(line)));
  return [
    `title: ${title} (シミュレーション)`,
    `x: ${x.name} ${across.prefix}${x.unit} ${ends.map(place).join('..')}`,
    ...(frames.length === 1 ? [`y: ${frames[0]}`] : ['y:', ...frames.map((frame) => `  - ${frame}`)]),
    'lines:',
    ...shown.flatMap((line) => {
      const { scale, prefix } = scaleOf(line);
      return [`  ${names[lines.indexOf(line)] ?? ''} ${prefix}${axisOf(line).unit}:`, ...rows(line, across.scale, scale)];
    }),
    ...notesOf(version),
  ].join('\n');
}

export type Curve = { readonly name: string; readonly y: ArrayLike<number> };
export type CurvesFigure = {
  readonly title: string;
  readonly hertz: ArrayLike<number>;
  readonly log: boolean;
  /** 縦の量。`range` を書かなければ値から決まる。 */
  readonly y: Axis & { readonly range?: readonly [number, number]; readonly log?: boolean };
  readonly curves: readonly Curve[];
  /** 間引いても残す点の番号 (山の頂点など)。 */
  readonly keep?: readonly number[];
  readonly version: string;
};

/** 横が周波数の、1 枠の図 (雑音・ひずみ・スペクトル・S パラメータ)。 */
export function curvesFigure({ title, hertz, log, y, curves, keep = [], version }: CurvesFigure): string {
  const across = log ? { scale: 1, prefix: '' } : axisScale(hertz[hertz.length - 1] ?? 1);
  const shape = (values: ArrayLike<number>): ArrayLike<number> => (y.log === true ? Array.from(values, Math.log) : values);
  const span = [hertz[0] ?? 0, hertz[hertz.length - 1] ?? 1].map((value) => digits(value / across.scale)).join('..');
  return [
    `title: ${title} (シミュレーション)`,
    `x: 周波数 ${across.prefix}Hz ${log ? 'log ' : ''}${span}`,
    `y: ${y.name} ${y.unit}${y.log === true ? ' log' : ''}${y.range === undefined ? '' : ` ${y.range.map(digits).join('..')}`}`,
    'lines:',
    ...curves.flatMap(({ name, y: values }) => {
      const at = simplify(log ? Array.from(hertz, Math.log) : hertz, shape(values), POINTS_PER_LINE, keep);
      const seen = new Set<string>();
      return [`  ${name} ${y.unit}:`, ...at.flatMap((index) => {
        const place = digits((hertz[index] as number) / across.scale);
        if (seen.has(place)) return [];
        seen.add(place);
        return [`    - ${place} ${digits(values[index] as number)}`];
      })];
    }),
    ...notesOf(version),
  ].join('\n');
}
