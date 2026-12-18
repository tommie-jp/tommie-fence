import { NOTE_INK, NOTE_MARK_COLOR, NOTE_MARK_TEXT, hexDigits } from '../notes.ts';
import type { NoteOverlay } from '../types.ts';
import type { FigureText } from './figureText.ts';
import { num } from './num.ts';

/**
 * フェンスの TeX に置く**目印**と、そこへ差し込む字の受け渡し (52 の docs/182 の段 1)。
 *
 * フェンスでは図の字を TeX に組ませない。TeX には目印の色の 1 文字だけを置かせ、描き上がった SVG で
 * 目印を本物の字に差し替える (render/noteText.ts の `applyNotes`)。差し替えは**目印の出てくる順**で当たるので、
 * 「TeX に目印を書いた順」と「差し込む字の並び」が食い違うと、後ろの字が 1 つずつずれる。
 *
 * そこで**目印を書く所で、差し込む字も一緒に書く**。目印の TeX のすぐ後ろに、字を包んだ札 (`overlayTag`) を
 * 付けておき、TeX を組み終わったところで札を順に抜き取る (`takeOverlays`)。並びを別の関数で数え直さないので、
 * 目印を足しても順は必ず合う。
 *
 * 札は TeX には残らない。図の途中の文字列にだけ居る。
 */

/** 札の始まりと終わり。図の字にも TeX にも出てこない制御文字 (字は札の中で % に包む)。 */
const TAG_OPEN = '\u0001';
const TAG_CLOSE = '\u0002';
const TAG = new RegExp(`${TAG_OPEN}([^${TAG_CLOSE}]*)${TAG_CLOSE}`, 'g');

/** 差し込む字を包んだ札。目印の TeX のすぐ後ろに付ける。 */
export const overlayTag = (overlay: NoteOverlay): string =>
  `${TAG_OPEN}${encodeURIComponent(JSON.stringify(overlay))}${TAG_CLOSE}`;

/** 組み終わった TeX から札を抜き取る。返す字の並びは、札が出てきた順 (= 目印を書いた順)。 */
export function takeOverlays(tex: string): { readonly tex: string; readonly notes: NoteOverlay[] } {
  const notes: NoteOverlay[] = [];
  const stripped = tex.replace(TAG, (_whole, packed: string) => {
    notes.push(JSON.parse(decodeURIComponent(packed)) as NoteOverlay);
    return '';
  });
  return { tex: stripped, notes };
}

/** TeX の字の大きさ (pt)。目印の箱の幅を pt で書くのに使う。 */
export const TEXT_PT = { normal: 10, script: 7, tiny: 5 } as const;

/**
 * 部品まわりの字 (値・ID・ラベル・升目の番号) の目印。**字の幅ぶんの箱**に入れて置く。
 *
 * - 箱の幅は字の幅 (`FigureText.em` × 字の大きさ)。TeX はその幅で字の置き場・寄せ・図の外枠を決めるので、
 *   差し込む側は置き場を知らなくてよい。circuitikz のラベルの寄せも重なりよけも、字を組ませていたときと同じに働く。
 * - 目印は箱の**真ん中**に幅 0 で置き、差し込む字も真ん中で揃える。読み手のフォントで幅が少し違っても、
 *   ずれは両側に半分ずつ出る。
 * - 色は目印そのものに付ける (`\textcolor[HTML]`)。前口上に色の定義を足さずに済む。
 * - 丸ごと `{}` で包む。包まないと、オプション (`a^=…`) の中の `[` `]` で TeX が止まる。
 *
 * `color` は差し込む字の色 (省くと図のほかの字と同じ色)。
 */
export function boxedMark(text: FigureText, pt: number, color: string = NOTE_INK): string {
  const overlay: NoteOverlay = {
    text: text.text, markup: text.markup, color, mono: false, bold: false, align: 'center', rotate: 0,
  };
  return `{\\makebox[${num(text.em * pt)}pt]{\\makebox[0pt][l]{\\textcolor[HTML]{${hexDigits(NOTE_MARK_COLOR)}}{${NOTE_MARK_TEXT}}}}}`
    + overlayTag(overlay);
}

/**
 * 注釈・題・ピンの名前の目印。**箱に入れない素の 1 文字**で、色はノードのオプションに書いてある。
 * 寄せと回しは差し込む側が決める (`overlay`)。場所は呼ぶ側が `\path` で取っておく。
 */
export const bareMark = (overlay: NoteOverlay): string => `${NOTE_MARK_TEXT}${overlayTag(overlay)}`;
