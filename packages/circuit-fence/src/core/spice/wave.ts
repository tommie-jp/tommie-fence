/**
 * 方形波と三角波を SPICE の電源の字にする。
 *
 * t = 0 の形は、オシロスコープの図 (fence-kit の `sampleWave`) に揃える: 方形波は立ち上がり、三角波は底。
 *
 * `PULSE` の**負の遅れ**は処理系で違う (LTspice は 0 として回し、ngspice は守る)。途中の位相から始まる波は、
 * 折れ点を並べた `PWL` で書いて、どちらでも同じ波にする。
 */
export type Wave = {
  readonly type: 'square' | 'triangle';
  readonly low: number;
  readonly high: number;
  readonly period: number;
  /** 0〜1。t = 0 が 1 周期のどこか (位相 90° なら 0.25)。 */
  readonly start: number;
  readonly duty: number;
};

/** 折れ点の上限。これより長い波は断る。 */
export const MAX_CORNERS = 4000;
/** 方形波の立ち上がりと立ち下がり (周期に対する割合)。 */
const EDGE = 0.001;
const PER_LINE = 6;

type Corner = readonly [at: number, level: number];

const cornersOf = (wave: Wave): readonly Corner[] =>
  (wave.type === 'triangle'
    ? [[0, wave.low], [0.5, wave.high]]
    : [[0, wave.low], [EDGE, wave.high], [wave.duty, wave.high], [wave.duty + EDGE, wave.low]]);

const tidy = (value: number): number => Number(value.toPrecision(10));

/** `stop` 秒までの折れ点。多すぎるときは null。 */
function pwlOf(wave: Wave, stop: number): string | null {
  const shape = cornersOf(wave);
  const cycles = Math.ceil(stop / wave.period) + 1;
  if (cycles * shape.length > MAX_CORNERS) return null;
  // 1 周期前から並べて、t = 0 の値は両隣の折れ点から出す。
  const all = Array.from({ length: cycles + 1 }, (_, index) => index - 1).flatMap((cycle) =>
    shape.map(([at, level]): Corner => [(cycle + at - wave.start) * wave.period, level]));
  const next = all.findIndex(([time]) => time > 0);
  const [before, after] = [all[next - 1], all[next]] as [Corner, Corner];
  const first = before[1] + ((after[1] - before[1]) * (0 - before[0])) / (after[0] - before[0]);
  const points: readonly Corner[] = [[0, first], ...all.slice(next)];
  const lines = Array.from({ length: Math.ceil(points.length / PER_LINE) }, (_, row) =>
    points.slice(row * PER_LINE, (row + 1) * PER_LINE).map(([time, level]) => `${tidy(time)} ${tidy(level)}`).join(' '));
  return `PWL(${lines.join('\n+ ')})`;
}

/** 波の字。`stop` は過渡解析の長さ (解析が無いときは null)。折れ点が多すぎるときは null。 */
export function waveText(wave: Wave, stop: number | null): string | null {
  const { low, high, period, start, duty } = wave;
  if (stop !== null && (wave.type === 'triangle' || start > 0)) return pwlOf(wave, stop);
  if (wave.type === 'triangle') return `PULSE(${low} ${high} 0 ${period * 0.4995} ${period * 0.4995} ${period * 0.001} ${period})`;
  const edge = period * EDGE;
  return `PULSE(${low} ${high} 0 ${edge} ${edge} ${duty * period - edge} ${period})`;
}
