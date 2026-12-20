import { lookupPartType } from '../parts.ts';
import type { TexTarget } from '../types.ts';
import { readScaled } from '../values.ts';
import type { ScaledValue } from '../values.ts';
import { escapeTex, needsTextFont } from './escape.ts';
import { labelText } from './figureText.ts';
import { TEXT_PT, boxedMark } from './marks.ts';
import { isMathLabel, mathInnerOf, mathLabelTex } from './mathLabel.ts';

/**
 * 部品のラベルと値を TeX にする。generate.ts から割った (行数の上限のため)。
 *
 * フェンス向けは字を組まず、幅ぶんの目印を返す (marks.ts)。ここに残る TeX の綴り (数式・siunitx・`\\circuittext`) は
 * **書き出す `.tex` のためだけ**のもの。
 */

/**
 * 図に出る字を組む。**書き方は 2 通りで、置き場所は 3 つ** (ID の代わりの
 * `l=`、電流の `i=`、電圧の `v=`)。どこでも同じ読み方をする。
 *
 * - `$…$` で囲めば数式の部分集合。教科書と同じ綴りをそのまま書ける
 *   (`$\dot{E}$`)。**生の TeX は渡さず読み直して組み直す** (mathLabel.ts)
 * - 囲まなければ回路図の慣習どおり、先頭 1 文字が本体・残りが添字
 *   (`R1` → R の添字 1、`Rload` → R の添字 load)
 *
 * 読めない `$…$` はここまで来ない (model/circuit.ts が落として ID に戻す)。
 * それでも来たときのために**必ず `fallback` (部品 ID) に落とす** — ID は
 * 英数字と `_` `-` に限ってあるので、書き手の書いた TeX が図へ漏れる道が無い。
 * 落とし先をここに置いておけば、この関門は 1 つのファイルの中で閉じる。
 */
export function labelOf(written: string, fallback: string, target: TexTarget): string {
  // フェンスは字を TeX に組ませない。幅ぶんの目印を置き、描き上がった SVG に字を差し込む (marks.ts)。
  if (target === 'fence') return boxedMark(labelText(written, fallback), TEXT_PT.normal);

  if (isMathLabel(written)) {
    const read = mathLabelTex(mathInnerOf(written));
    return read.ok ? `$${read.tex}$` : labelOf(fallback, fallback, target);
  }

  // 標準の TeX フォントに字形が無い字は、積んだフォントの側で組む。
  if (needsTextFont(written)) return `\\circuittext{${escapeTex(written)}}`;

  const [first = '', ...rest] = [...written];
  const subscript = rest.join('');
  return subscript.length === 0
    ? `$${escapeTex(first)}$`
    : `$${escapeTex(first)}_{${escapeTex(subscript)}}$`;
}

/** 部品の種類から来る単位。書き出す `.tex` は siunitx に組ませる。 */
export type Unit = { readonly tex: string | null; readonly si: string | null };

export const NO_UNIT: Unit = { tex: null, si: null };

/**
 * 種類から来る単位と、値の数の読み。**数 + SI 接頭辞 (+ 単位) に当てはまるときだけ**
 * 種類から単位を補う (`47pF` も `47p` と同じに読む。values.ts)。
 */
export const unitOf = (typeName: string, value: string): Unit & { readonly scaled: ScaledValue | null } => {
  const type = lookupPartType(typeName);
  if (type === null) return { ...NO_UNIT, scaled: null };
  return { tex: type.unitTex, si: type.unitSi, scaled: type.unitTex === null ? null : readScaled(typeName, value) };
};
