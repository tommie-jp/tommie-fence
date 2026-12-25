import type { Mm } from './sheet.ts';
import type { OutField, OutLabel, OutSheet, OutSymbol } from './outSheet.ts';

/** 図面の中間の形を `.kicad_sch` の字にする (52 の docs/215)。**同じ入力からはいつも同じ字**が出る。 */

/** KiCad 9 の形式。KiCad 9 と 10 の両方が開ける。 */
const VERSION = 20250114;
/** 書き手の名前。KiCad で保存すると `eeschema` に替わるので、手を入れた図面かが分かる。 */
export const GENERATOR = 'tommie-fence';

/** 番号は通し番号から決める (時刻や乱数を使うと、同じ図でも字が変わる)。 */
const uuidOf = (index: number): string => `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')}"`;
/** KiCad の刻みは 0.1 µm。 */
const mm = (value: number): string => String(Math.round(value * 1e4) / 1e4 + 0);
const spot = ([x, y]: Mm): string => `${mm(x)} ${mm(y)}`;
const FONT = '(font (size 1.27 1.27))';

const PAPERS = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]] as const;
const MARGIN = 20;

/** 図の入る紙。A0 にも入らなければ、大きさを数で書く。 */
function paperOf({ symbols, wires, labels }: OutSheet): string {
  const spots = [...symbols.map(({ at }) => at), ...wires.flat(), ...labels.map(({ at }) => at)];
  const reach = (axis: 0 | 1): number => spots.reduce((max, one) => Math.max(max, one[axis]), 0) + MARGIN;
  const [width, height] = [reach(0), reach(1)];
  const paper = PAPERS.find(([, w, h]) => width <= w && height <= h);
  return paper === undefined ? `(paper "User" ${Math.ceil(width)} ${Math.ceil(height)})` : `(paper "${paper[0]}")`;
}

const property = (name: string, { text, at, angle, isHidden }: OutField): string =>
  `(property "${name}" ${quoted(text)} (at ${spot(at)} ${angle}) (effects ${FONT}${isHidden ? ' (hide yes)' : ''}))`;

const symbolText = (symbol: OutSymbol, id: string, project: string): string => [
  `(symbol (lib_id ${quoted(symbol.libId)}) (at ${spot(symbol.at)} ${symbol.angle})${symbol.mirror === null ? '' : ` (mirror ${symbol.mirror})`} (unit ${symbol.unit})`,
  `(exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid "${id}")`,
  property('Reference', symbol.reference), property('Value', symbol.value),
  ...['Footprint', 'Datasheet'].map((name) => property(name, { text: '', at: symbol.at, angle: 0, isHidden: true })),
  `(instances (project ${quoted(project)} (path "/${uuidOf(0)}" (reference ${quoted(symbol.reference.text)}) (unit ${symbol.unit})))))`,
].join(' ');

/** 字の寄せ。右や上へ伸びる名札は左寄せ。 */
const labelText = ({ text, at, angle, isGlobal }: OutLabel, id: string): string =>
  `(${isGlobal ? 'global_label' : 'label'} ${quoted(text)}${isGlobal ? ' (shape passive)' : ''} (at ${spot(at)} ${angle}) (effects ${FONT} (justify ${angle === 180 || angle === 270 ? 'right' : 'left'}${isGlobal ? '' : ' bottom'})) (uuid "${id}"))`;

/** `project` は KiCad のプロジェクトの名前 (拡張子の無いファイルの名前)。部品の番号は、この名前の下に書く。 */
export function writeSheet(sheet: OutSheet, project: string): string {
  let count = 0;
  const next = (): string => uuidOf(count += 1);
  return `${[
    `(kicad_sch (version ${VERSION}) (generator "${GENERATOR}") (generator_version "9.0") (uuid "${uuidOf(0)}") ${paperOf(sheet)}`,
    ...(sheet.title === null ? [] : [`(title_block (title ${quoted(sheet.title)}))`]),
    `(lib_symbols\n${sheet.library.join('\n')}\n)`,
    ...sheet.junctions.map((at) => `(junction (at ${spot(at)}) (diameter 0) (color 0 0 0 0) (uuid "${next()}"))`),
    ...sheet.noConnects.map((at) => `(no_connect (at ${spot(at)}) (uuid "${next()}"))`),
    ...sheet.wires.map(([from, to]) => `(wire (pts (xy ${spot(from)}) (xy ${spot(to)})) (stroke (width 0) (type default)) (uuid "${next()}"))`),
    ...sheet.labels.map((label) => labelText(label, next())),
    ...sheet.symbols.map((symbol) => symbolText(symbol, next(), project)),
    '(sheet_instances (path "/" (page "1")))',
  ].join('\n')}\n)\n`;
}
