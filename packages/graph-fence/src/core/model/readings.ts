import { isMeasured, peakOf, valuesAt } from './lines.ts';
import type { LineSpec, Point } from './lines.ts';
import { formatReading } from './quantity.ts';

/**
 * 読み値 — `mark` の表と `peak` の表。**図の帯と CLI の `check` が同じ物を出す**
 * (AI は `check` の字を本文の「見るべき値」の表と数で突き合わせる。52 の docs/92 決め 10)。
 */

export type Readings = {
  /**
   * 1 行目は見出し (x と線の名前)、続いて mark ごとに 1 行。mark が無ければ空。
   * **曲線群では縦横を入れ替える** — 1 行目が x の値、続いて線ごとに 1 行 (線の数だけ横に伸びて図が広がるのを防ぐ)。
   */
  readonly markRows: readonly (readonly string[])[];
  /** 1 行目は見出し、続いて線ごとに頂点。peak が無ければ空。 */
  readonly peakRows: readonly (readonly string[])[];
  /** 値の出どころ。mixed は理想の線と実測の線が両方ある。 */
  readonly basis: 'model' | 'data' | 'mixed' | 'none';
};

const DASH = '—';

/** 1 つの x に書く値の数。道は同じ x を何度でも通れるので、越えたら数だけを言う。 */
const VALUES_PER_MARK = 4;

/**
 * mark の欄 1 つ。**道が同じ x を何度か通るなら、通る順に全部** (`0.800 V / −0.800 V`)。
 * 刷って同じ字になる値 (閉じた曲線の始めと終わり) は 1 つにする。
 */
function cellAt(line: LineSpec, x: number, log: boolean): string {
  const values = [...new Set(valuesAt(line, x, log).map((value) => formatReading(value, line.unit)))];
  if (values.length === 0) return DASH;
  const shown = values.slice(0, VALUES_PER_MARK).join(' / ');
  return values.length > VALUES_PER_MARK ? `${shown} … (${values.length})` : shown;
}

const transpose = (rows: readonly (readonly string[])[]): readonly (readonly string[])[] =>
  (rows[0] ?? []).map((_, column) => rows.map((row) => row[column] ?? ''));

/** 見出しの線の名前。重ねた線は凡例の名前 (既定は実測) を添える (同じ名前の理想と並ぶため)。 */
export const columnName = (line: LineSpec, dataLabel: string): string => (isMeasured(line) ? `${line.name} (${dataLabel})` : line.name);

export function readingsOf(input: {
  readonly lines: readonly LineSpec[];
  /** 線ごとの描いた点 (peak を探す)。 */
  readonly sampled: ReadonlyMap<LineSpec, readonly Point[]>;
  readonly marks: readonly number[];
  readonly peak: boolean;
  readonly xName: string;
  readonly xUnit: string;
  readonly xLog: boolean;
  /** `data:` の凡例の名前 (既定は実測)。 */
  readonly dataLabel: string;
  /** peak の表の見出し「値」。 */
  readonly valueHeading: string;
  /** 曲線群か (mark の表を線ごとに 1 行にする)。 */
  readonly family?: boolean;
}): Readings {
  const { lines, marks, xUnit, xLog } = input;
  const measured = lines.some(isMeasured);
  const ideal = lines.some((line) => !isMeasured(line));
  const basis = lines.length === 0 ? 'none' : measured && ideal ? 'mixed' : measured ? 'data' : 'model';
  const byMark = marks.length === 0 || lines.length === 0
    ? []
    : [
      [input.xName, ...lines.map((line) => columnName(line, input.dataLabel))],
      ...marks.map((x) => [
        formatReading(x, xUnit),
        ...lines.map((line) => cellAt(line, x, xLog)),
      ]),
    ];
  const markRows = input.family === true ? transpose(byMark) : byMark;
  const peakRows = !input.peak || lines.length === 0
    ? []
    : [
      ['peak', input.xName, input.valueHeading],
      ...lines.map((line) => {
        const top = peakOf(input.sampled.get(line) ?? []);
        return [columnName(line, input.dataLabel), top === null ? DASH : formatReading(top.x, xUnit), top === null ? DASH : formatReading(top.y, line.unit)];
      }),
    ];
  return { markRows, peakRows, basis };
}
