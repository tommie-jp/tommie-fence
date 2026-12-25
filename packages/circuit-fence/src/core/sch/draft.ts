import { spellWord } from '../parser/words.ts';
import type { Mm } from './sheet.ts';

/**
 * フェンスの言葉に直した図 (52 の docs/215)。番地はもう字になっている。
 * `draftSource` が字にする。**採点の道具は、ここを書き替えてから字にする** (回路ごとの手直しを製品の口に持ち込まない)。
 */
export type DraftPart = {
  readonly id: string;
  /** KiCad での名前 (`U1A` の `U1`)。 */
  readonly reference: string;
  readonly type: string;
  readonly at: readonly string[];
  /** 向きの語 (`r90 mirror`)。 */
  readonly turn: string;
  /** `kicad` の部品の記号 (`Device/R`)。 */
  readonly symbol: string | null;
  readonly value: string | null;
  /** `spice:` に書く行の中身。 */
  readonly spice: string | null;
};

export type Draft = {
  readonly title: string | null;
  /** 番地の間隔 (`style: pitch`)。 */
  readonly pitch: number;
  readonly parts: readonly DraftPart[];
  /** `R1.1 -- 5,3 -- R2.1`。 */
  readonly wires: readonly string[];
  /** 「つながない印」の付いたピン (`U1.5`)。 */
  readonly unused: readonly string[];
  readonly analysis: string | null;
  readonly input: string | null;
  /** 線が 3 つ以上の向きに分かれて見える所。採点の道具が、黒丸の抜けを数えるのに使う。 */
  readonly branches: readonly Mm[];
};

function partLine({ id, type, at, turn, symbol, value }: DraftPart): string {
  const written = value === null ? null : spellWord(value);
  const words = symbol === null ? [written, turn] : [turn, symbol, written];
  return `  ${[`${id}:`, type, ...at, ...words].filter((word) => word !== null && word !== '').join(' ')}`;
}

/** YAML で字のまま読める題か。読めなければ引用符でくるむ。数で始まる題 (`555`) と `null` などは、字でない物に読まれる。 */
const titleText = (title: string): string => (/^\p{L}[\p{L}\p{N} _.()・ー-]*$/u.test(title) && !/^(?:true|false|null|yes|no|on|off|y|n)$/i.test(title) ? title : JSON.stringify(title));

/** 行を割る字。読む所で落としてあるが、ここを抜けるとフェンスの外へ書けてしまうので、出口でも落とす。 */
const BREAKS = /[\r\n\u0085\u2028\u2029]+/g;

/** `unused:` を 1 行に並べる数。越えたら 1 本ずつ行にする。 */
const UNUSED_IN_LINE = 8;
const unusedLines = (unused: readonly string[]): readonly string[] => {
  if (unused.length === 0) return [];
  return unused.length <= UNUSED_IN_LINE ? [`unused: [${unused.join(', ')}]`] : ['unused:', ...unused.map((pin) => `  - ${pin}`)];
};

/** `parts:` の 1 つめの部品の行。 */
export const partsLine = ({ title }: Pick<Draft, 'title'>): number => (title === null || title === '' ? 2 : 3);

/** フェンスの中身 (YAML)。 */
export function draftSource({ title, parts, wires, unused, analysis, input, pitch }: Draft): string {
  const settings = parts.flatMap(({ id, spice }) => (spice === null ? [] : [`  ${id}: ${spice}`]));
  return `${[
    ...(title === null || title === '' ? [] : [`title: ${titleText(title)}`]),
    'parts:', ...parts.map(partLine),
    // 空の `wires:` は書き方の誤りになる。
    ...(wires.length === 0 ? [] : ['wires:', ...wires.map((wire) => `  - ${wire}`)]),
    ...unusedLines(unused),
    ...(settings.length > 0 || analysis !== null ? ['spice:'] : []),
    ...(analysis === null ? [] : [`  analysis: ${analysis}`]), ...(input === null ? [] : [`  in: ${input}`]), ...settings,
    'style:', `  pitch: ${pitch}`,
  ].map((line) => line.replace(BREAKS, ' ')).join('\n')}\n`;
}
