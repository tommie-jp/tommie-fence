import { NOTE_INK, NOTE_MARK_COLOR, NOTE_MARK_TEXT, hexDigits, textEm } from '../notes.ts';
import { partTypeOf } from '../parts.ts';
import type { NoteOverlay, PartSpec } from '../types.ts';
import { needsTextFont } from './escape.ts';
import { isMathLabel } from './mathLabel.ts';
import { num } from './num.ts';

/**
 * 部品の値と `l=` `i=` `v=` に書いた日本語を、**注釈と同じ道で**描く (52 の docs/179)。
 *
 * フェンスの TeX (WASM) には日本語のフォントが無く、渡すと例外ではなくプロセスごと落ちる。
 * そこで TeX には**字の幅ぶんの箱に入れた目印の 1 文字**だけを描かせ、描き上がった SVG で
 * 目印を本物の字に差し替える (render/noteText.ts の `applyNotes`)。
 *
 * - 箱の幅は字から見積もる (`textEm`)。TeX はその幅で値の置き場・寄せ・図の外枠を決めるので、
 *   差し込む側は置き場を知らなくてよい。
 * - 目印は箱の**真ん中**に幅 0 で置き、差し込む字も真ん中で揃える。見積もりが外れても、
 *   ずれは両側に半分ずつ出る。
 * - 書かれた字は TeX へ行かない。行くのは幅の数だけ (約束 3)。
 * - 色は目印そのものに付ける (`\textcolor[HTML]`)。前口上に色を足さずに済む。
 *
 * 書き出す `.tex` は本物の LaTeX で組めるので、今までどおり字をそのまま書く (`\circuittext`)。
 */

/** フェンスで目印に替える `l=` `i=` `v=` の字か。数式のラベル (`$…$`) は TeX が組むので替えない。 */
export const isMarkedText = (text: string | null): text is string =>
  text !== null && !isMathLabel(text) && needsTextFont(text);

/**
 * フェンスで目印に替える**値**か。値は数式として読まない (generate.ts の `annotationOf` に数式の枝は無い) ので、
 * `$x$` の形でも字のまま目印に替える。ここを isMarkedText にすると、目印は出るのに差し込む字が積まれず、
 * 後ろの部品の字が 1 つずつ前へずれる。
 */
const isMarkedValue = (text: string | null): text is string => text !== null && needsTextFont(text);

/** 目印の TeX。オプション (`a^=…`) の中にも置けるよう、丸ごと `{}` で包む。 */
export const valueMarkTex = (text: string): string =>
  `{\\makebox[${num(textEm(text))}em]{\\makebox[0pt][l]{\\textcolor[HTML]{${hexDigits(NOTE_MARK_COLOR)}}{${NOTE_MARK_TEXT}}}}}`;

const overlayOf = (text: string): NoteOverlay => ({
  text, color: NOTE_INK, mono: false, bold: false, align: 'center', rotate: 0,
});

/**
 * その部品が置く値の目印に差し込む字。**TeX に目印を書く順と同じ並び**にする
 * (差し込みは目印の出てくる順で当たる)。
 *
 * - 2 端子は `l_` → `a^` (値) → `i` → `v`。generate.ts の `drawTwoTerminal` がオプションに積む順で、
 *   circuitikz はその順に字を描く (実機で確かめた)。名札を出さない種類 (`nameless`) は `l` が無い。
 * - 光の矢のある記号は、値を記号の後の別ノードに置く (`lightValueNode`) ので値が最後。
 * - 多端子は値の 1 つだけ。ピンの名前より先に描く (`drawMultiTerminal`)。
 *
 * 数の食い違いは valueMarks.test.ts が全部の種類で見張る。
 */
export function valueOverlays(part: PartSpec): NoteOverlay[] {
  if (part.kind === 'one-terminal') return [];
  if (part.kind === 'multi-terminal') return isMarkedValue(part.value) ? [overlayOf(part.value)] : [];

  const type = partTypeOf(part);
  const label = type?.nameless === true ? null : part.label;
  const tags = (texts: readonly (string | null)[]): string[] => texts.filter(isMarkedText);
  const value = isMarkedValue(part.value) ? [part.value] : [];
  const ordered = type?.lightArrows === true
    ? [...tags([label, part.current, part.voltage]), ...value]
    : [...tags([label]), ...value, ...tags([part.current, part.voltage])];
  return ordered.map(overlayOf);
}
