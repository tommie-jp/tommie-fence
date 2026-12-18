import type { NoteOverlay } from '../types.ts';

/**
 * **試験のための道具。** フェンスの TeX の目印を、そこへ差し込む字に戻して読める形にする。
 *
 * フェンスの TeX には図の字が入っていない (目印と幅だけ。marks.ts)。そのままだと試験が
 * 「どの字がどこに置かれたか」を見られないので、目印を `«字»` に書き戻した TeX を作る。
 *
 *     l_={\makebox[11.9pt]{…{X}}}, a^={\makebox[36.2pt]{…{X}}}   →   l_=«R1», a^=«10 kΩ»
 *     \node[circuitnotemark, …] at (…) {X};                        →   \node[circuitnotemark, …] at (…) {«GP0 1»};
 *
 * 差し込む字は、目印の出てくる順に当てる (描き上がった SVG に差し込むときと同じ決まり)。
 */
const MARK = /\{\\makebox\[[0-9.]+pt\]\{\\makebox\[0pt\]\[l\]\{\\textcolor\[HTML\]\{FE00FE\}\{X\}\}\}\}|(?<=\{)X(?=\};)/g;

export function markedText(output: { readonly tex: string; readonly notes: readonly NoteOverlay[] }): string {
  let index = 0;
  return output.tex.replace(MARK, () => {
    const text = output.notes[index]?.text ?? '?';
    index += 1;
    return `«${text}»`;
  });
}

/** 目印の箱の幅 (pt)。書いた順。素の目印 (注釈・ピンの名前) は箱を持たないので入らない。 */
export const markWidths = (tex: string): number[] =>
  [...tex.matchAll(/\{\\makebox\[([0-9.]+)pt\]\{\\makebox\[0pt\]/g)].map((found) => Number(found[1]));
