import { isFullWidth } from '../notes.ts';
import { escapeHtml } from '../render/html.ts';
import type { ScaledValue } from '../values.ts';
import { ADVANCES } from './advance.generated.ts';
import { needsTextFont } from './escape.ts';
import { isMathLabel, mathInnerOf, mathLabelTex } from './mathLabel.ts';

/**
 * 図に出る字を、**TeX に組ませずに** SVG の字として組む (52 の docs/182 の段 1)。
 *
 * フェンスの TeX は線と記号だけを描く。字は、幅ぶんの箱に入れた目印を TeX に置かせ、
 * 描き上がった SVG でここが組んだ字に差し替える (marks.ts と render/noteText.ts)。
 * だから字について TeX に渡るのは**幅の数だけ**で、書き手の字は 1 字も TeX へ行かない (約束 3)。
 *
 * ここが決めるのは 3 つ。
 *
 * - `text` — 素の字 (読み上げと検索、字の数の検査に使う)
 * - `markup` — SVG の `<text>` の中身。添字と上の点は `<tspan>` で組む。**書き手の字は必ず escapeHtml を通す**
 * - `em` — 字の幅 (本体の字の大きさを 1 とする)。字送りの表 (advance.generated.ts) から出す
 */
export type FigureText = {
  readonly text: string;
  readonly markup: string;
  readonly em: number;
};

/** 表に無い半角の字の幅 (em)。notes.ts の見積もりと同じ。 */
const HALF_WIDTH = 0.6;

const ADVANCE_OF: ReadonlyMap<number, number> = new Map(ADVANCES);

/** 1 字の字送り (em)。表にある字は測った値、無い字は全角 1・半角 0.6。 */
export const advanceOf = (char: string): number => {
  const units = ADVANCE_OF.get(char.codePointAt(0) ?? 0);
  if (units !== undefined) return units / 1000;
  return isFullWidth(char) ? 1 : HALF_WIDTH;
};

/** 字の並びの幅 (em)。 */
export const advanceEm = (text: string): number => [...text].reduce((sum, char) => sum + advanceOf(char), 0);

/**
 * 添字の大きさ (本体に対する比)。TeX に組ませていたときの 8pt / 10pt と同じ
 * (ブラウザの `<sub>` の 83% とほぼ同じで、画面で見慣れた比)。添字の添字はもう 1 段。
 */
const SUBSCRIPT_SCALE = [1, 0.8, 0.64] as const;

/** 添字を下げる量 (本体の em)。段ごとに積む。 */
const SUBSCRIPT_DROP = [0, 0.21, 0.36] as const;

/**
 * 字の上の点 (フェーザ `\dot{V}`) に使うピリオドの形 (Noto Sans CJK JP)。
 *
 * **結合文字 (U+0307) には任せない** — フォントに「点を字の上に寄せる」情報が無く、点が字の右上へ流れた
 * (段 0 の試し)。単独の点 (U+02D9) は字の中ほどの高さにあって、これも使えない。ピリオドを持ち上げるのが確実。
 */
const DOT_GLYPH = '.';
/** ピリオドのインクの真ん中の x (em)。 */
const DOT_CENTRE = 0.139;
/** ピリオドを持ち上げる高さ (em)。大文字の高さ 0.733 の少し上。 */
const DOT_RISE = 0.83;

/** 組む前の字のひとかたまり。`level` は添字の段 (0 が本体)、`dotted` は上に点を載せるか。 */
type Run = { readonly text: string; readonly level: number; readonly dotted: boolean };

const round = (value: number): number => Math.round(value * 1000) / 1000;

const maxLevel = SUBSCRIPT_SCALE.length - 1;
const scaleOf = (level: number): number => SUBSCRIPT_SCALE[Math.min(level, maxLevel)] ?? 1;
const dropOf = (level: number): number => SUBSCRIPT_DROP[Math.min(level, maxLevel)] ?? 0;

/** tspan の属性。`dx` `dy` はその tspan の字の大きさの em で書く (SVG の決まり)。 */
const tspan = (text: string, scale: number, dx: number, dy: number): string => {
  const attributes = [
    ...(dx === 0 ? [] : [`dx="${round(dx / scale)}em"`]),
    ...(dy === 0 ? [] : [`dy="${round(dy / scale)}em"`]),
    ...(scale === 1 ? [] : [`font-size="${round(scale * 100)}%"`]),
  ];
  return attributes.length === 0 ? escapeHtml(text) : `<tspan ${attributes.join(' ')}>${escapeHtml(text)}</tspan>`;
};

/** 同じ段で続く字を 1 つのかたまりにまとめる (点の付くかたまりは、点の位置が変わるのでまとめない)。 */
const merged = (runs: readonly Run[]): Run[] =>
  runs.reduce<Run[]>((made, run) => {
    const last = made.at(-1);
    if (run.text === '') return made;
    if (last === undefined || last.dotted || run.dotted || last.level !== run.level) return [...made, run];
    return [...made.slice(0, -1), { ...last, text: last.text + run.text }];
  }, []);

/**
 * かたまりの並びを SVG の字にする。
 *
 * 添字は字を小さくして下げ、本体に戻るときに同じだけ上げる (`dy` は積み上がるので、差だけを書く)。
 * 点は「点 → 本体」の順に置く: 点を本体の真ん中の上へ進めて描き、本体はそこから戻して描く。
 * こうすると字送りは本体の分だけになり、後ろの字も寄せも動かない。
 */
function compose(written: readonly Run[]): FigureText {
  const runs = merged(written);
  let markup = '';
  let em = 0;
  // 今の基線が、本体の基線からどれだけ下がっているか (本体の em)。
  let dropped = 0;

  for (const run of runs) {
    const scale = scaleOf(run.level);
    const width = advanceEm(run.text) * scale;
    const dy = dropOf(run.level) - dropped;
    dropped = dropOf(run.level);

    if (run.dotted) {
      const rise = DOT_RISE * scale;
      const centre = DOT_CENTRE * scale;
      markup += tspan(DOT_GLYPH, scale, width / 2 - centre, dy - rise)
        + tspan(run.text, scale, -(width / 2 + centre), rise);
    } else {
      markup += tspan(run.text, scale, 0, dy);
    }
    em += width;
  }

  return { text: runs.map((run) => run.text).join(''), markup, em: round(em) };
}

/** 素の字。添字も点も無い。 */
export const plainText = (text: string): FigureText => compose([{ text, level: 0, dotted: false }]);

/**
 * 読み直した数式 (mathLabel.ts が組み直した綴り) を、かたまりの並びにする。
 *
 * 来る綴りは 5 つだけ: 英数字 1 字、`{…}`、`\dot{…}`、`\mathrm{…}`、`_{…}`。
 * `\mathrm` は立体にする命令だが、図の字はもともと立体なので中身をそのまま並べる。
 */
function runsOfMath(tex: string, level: number, dotted: boolean): Run[] {
  const runs: Run[] = [];
  let index = 0;

  /** `{` の位置から、対になる `}` までの中身を読んで進む。 */
  const group = (): string => {
    let depth = 0;
    const start = index + 1;
    for (; index < tex.length; index += 1) {
      if (tex[index] === '{') depth += 1;
      if (tex[index] === '}') depth -= 1;
      if (depth === 0) break;
    }
    index += 1;
    return tex.slice(start, index - 1);
  };

  while (index < tex.length) {
    const char = tex[index] ?? '';
    if (char === '_') {
      index += 1;
      runs.push(...runsOfMath(group(), level + 1, false));
    } else if (char === '{') {
      runs.push(...runsOfMath(group(), level, dotted));
    } else if (char === '\\') {
      const name = /^[a-z]+/.exec(tex.slice(index + 1))?.[0] ?? '';
      index += 1 + name.length;
      const inner = group();
      // 点は中身の字をひとかたまりにして、その真ん中の上に 1 つ載せる。
      runs.push(...(name === 'dot'
        ? [{ text: runsOfMath(inner, level, false).map((run) => run.text).join(''), level, dotted: true }]
        : runsOfMath(inner, level, dotted)));
    } else {
      runs.push({ text: char, level, dotted });
      index += 1;
    }
  }

  return runs;
}

/**
 * ラベル (ID の代わりの `l=`、電流の `i=`、電圧の `v=`、部品の名札) の字。読み方は TeX に組ませていたときと同じ。
 *
 * - `$…$` で囲めば数式の部分集合 (mathLabel.ts が読み直す。読めなければ `fallback` = 部品 ID)
 * - 積んだフォントの要る字 (日本語など) は、書かれたまま
 * - それ以外は回路図の慣習どおり、先頭 1 文字が本体・残りが添字 (`R1` → R の添字 1)
 */
export function labelText(written: string, fallback: string): FigureText {
  if (isMathLabel(written)) {
    const read = mathLabelTex(mathInnerOf(written));
    return read.ok ? compose(runsOfMath(read.tex, 0, false)) : labelText(fallback, fallback);
  }
  if (needsTextFont(written)) return plainText(written);

  const [first = '', ...rest] = [...written];
  return compose([
    { text: first, level: 0, dotted: false },
    { text: rest.join(''), level: 1, dotted: false },
  ]);
}

/** 単位の TeX の綴り (parts.ts の `unitTex`。`\Omega` `\mathrm{F}`) を字にする。 */
export const unitText = (unitTex: string): string =>
  unitTex.replace(/\\Omega/g, 'Ω').replace(/\\mu/g, 'µ').replace(/\\mathrm\{([^}]*)\}/g, '$1');

/** SI 接頭辞の字。`u` は µ。 */
const prefixText = (prefix: string): string => (prefix === 'u' ? 'µ' : prefix);

/**
 * 部品の値の字。数 + SI 接頭辞に読めた値には種類から単位を補う (`10k` (抵抗) → `10 kΩ`)。
 * 読めなかった値 (型番の `1N4148`、定格の `3A`) は書かれたまま出す (単位を勝手に足すと嘘になる)。
 */
export function valueText(value: string, unitTex: string | null, scaled: ScaledValue | null): FigureText {
  if (unitTex === null || scaled === null) return plainText(value);
  return plainText(`${scaled.digits} ${prefixText(scaled.prefix)}${unitText(unitTex)}${scaled.rest === '' ? '' : ` ${scaled.rest}`}`);
}

/** 電源レールの電圧の字 (`+5V` / `-5V`)。マイナスはハイフンではなく負の符号にする。 */
export const supplyText = (supply: string): FigureText =>
  plainText(supply.startsWith('-') ? `\u2212${supply.slice(1)}` : supply);
