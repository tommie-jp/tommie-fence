import { lookupPartType } from '../parts.ts';
import type { TexTarget } from '../types.ts';
import { readScaled } from '../values.ts';
import type { ScaledValue } from '../values.ts';
import { escapeTex, needsTextFont } from './escape.ts';
import { labelText, valueText } from './figureText.ts';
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


/** SI 接頭辞の siunitx での綴り。書き出す `.tex` でだけ使う。 */
const SI_PREFIXES: Readonly<Record<string, string>> = {
  k: '\\kilo', M: '\\mega', G: '\\giga', m: '\\milli', u: '\\micro', n: '\\nano', p: '\\pico',
};

/**
 * フェンスの TeX での SI 接頭辞。u だけは \\mu (数式のフォント cmmi10 の µ。斜体で出る)。
 * 字のまま \\mathrm{u} で出すと `1.5 uF` と読める図になる。立体の µ は textcomp の
 * フォントが要り、フェンスの TeX にあるかは確かめていない。
 */
const texPrefix = (prefix: string): string => {
  if (prefix === '') return '';
  return prefix === 'u' ? '\\mu' : `\\mathrm{${prefix}}`;
};

/**
 * 数式の中で、数式のフォントの別の番号に組まれてしまう記号を、文字の組 (`\mbox{…}`) に入れる。
 *
 * - `-` は数式では引き算の − (cmsy の 0 番) になって前後が空く (`HC − SR04`)。
 *   型番の `-` はハイフン
 * - `.` と `/` は数式では cmmi (斜体) の 0x3A 番・0x3D 番で組まれる。描き上がった SVG には
 *   番号がそのまま `:` `=` の字で入るので、TeX のフォントを読まない描き手 (librsvg で焼いた
 *   PNG、フォントを埋めない SVG、字の検索) では `3.3` が `3:3`、`6V/12V` が `6V=12V` に見えた
 *
 * 文字の組に入れると cmr の字になり、番号が ASCII と同じになる。`+` `(` `)` `\%` は数式でも
 * cmr の ASCII と同じ番号に組まれるので触らない (図の見た目を動かさない)。
 */
const asTextGlyphs = (tex: string): string => tex.replace(/[-./]/g, (char) => `\\mbox{${char}}`);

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

/**
 * 値に単位を補う。`10k` (抵抗) → 10 kΩ。
 * 当てはまらない書き方 (型番の `1N4148`、定格の `3A` など) は書かれたとおりに出す
 * (単位を勝手に足すと嘘になる)。数式モードに置くので、
 * そのままだと `1N4148` の N が変数扱いで斜体になる。立体で組む。
 */
export function annotationOf(
  value: string,
  unit: Unit & { readonly scaled?: ScaledValue | null },
  target: TexTarget,
  pt: number = TEXT_PT.normal,
): string {
  // フェンスは字を TeX に組ませない。幅ぶんの目印を置き、描き上がった SVG に字を差し込む (marks.ts)。
  // `pt` は目印を置く所の字の大きさ (箱の幅を pt で書くのに要る)。
  if (target === 'fence') return boxedMark(valueText(value, unit.tex, unit.scaled ?? null), pt);

  // 標準の TeX フォントに字形が無い字は、積んだフォントの側で組む。
  if (needsTextFont(value)) return `\\circuittext{${escapeTex(value)}}`;

  const matched = unit.tex === null ? null : unit.scaled ?? null;
  // 数式の中では空白が捨てられる (`Analog Discovery` が詰まった)。空白は `\ ` にする。
  if (!matched) {
    return `$\\mathrm{${asTextGlyphs(escapeTex(value).replaceAll(' ', '\\ '))}}$`;
  }

  const { digits, prefix } = matched;
  // siunitx なら u が µ で出る。フェンスには siunitx が無いので、接頭辞は自前で組む。
  if (target === 'latex' && unit.si !== null) {
    return `\\qty{${digits}}{${SI_PREFIXES[prefix] ?? ''}${unit.si}}`;
  }

  const scale = texPrefix(prefix);
  return `$${asTextGlyphs(digits)}\\,${scale}${unit.tex ?? ''}$`;
}

/** 電源レールの電圧の字 (`+5V` / `-5V`)。マイナスは数式にして、ハイフンに見えないようにする。 */
export function supplyTex(supply: string): string {
  return supply.startsWith('-') ? `$-$${escapeTex(supply.slice(1))}` : escapeTex(supply);
}
