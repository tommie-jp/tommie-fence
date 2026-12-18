/**
 * 図に出る文字の関門。**ユーザーが書いた文字から任意の TeX を作らせない**ため、
 * 許可した文字だけを通し、TeX が自分の記法として読む文字は綴り直す
 * (CLAUDE.md 設計上の約束 3)。値やラベルは必ずここを通してから TeX へ渡す。
 */

import type { TexTarget } from '../types.ts';
import { UNICODE_RANGES } from './charset.ts';

// **フェンスの TeX にそのまま渡してよい字**。\ $ { } ^ & # ~ は入れない
// (ここに入れると、エスケープ漏れが 1 つあれば任意の TeX になる)。
// 値や注釈として通す字はもっと広い (TEXT_FONT_ASCII と UNICODE_DRAWABLE)。そちらは TeX にそのまま渡さず、
// 目印の道か escapeTex の綴り直しを通す。分けるのは needsTextFont — **「通す字 − ここの字」は必ず needsTextFont が真**
// (escape.test.ts が全部の符号位置で見張る)。
//
// `,` と `=` も入れない。circuitikz の `to[..., l=..., a=...]` の中では
// この 2 つがオプションの区切りとして読まれ、波括弧で包んでも守れない
// (実機で確認済み: `a=$1,5k$` も `a={$1,5k$}` もコンパイルが止まる)。
// 小数点は `.` で書ける。
const ASCII_DRAWABLE = 'A-Za-z0-9 .+\\-/()_%';

/**
 * 書き出す `.tex` と注釈でだけ通す、ASCII の外の字。並びと選び方は charset.ts。
 * **広げるのは字の種類だけ**で、記法として読まれる字 (`,` `=` `\\` `$` …) は latex でも通さない。
 * 全角の `＄` `＼` `，` `＝` は TeX の記法の字やオプションの区切りとは別の字なので、通しても TeX は組めない字を読まない。
 *
 * µ と Ω は**見た目が同じ字が 2 つずつある**ので両方入る。データシートから
 * 貼った値がどちらで来るかは選べず、片方だけ通すと目で見て直せないエラーになる
 * (µ は U+00B5 と U+03BC、Ω は U+03A9 と U+2126)。
 */
const UNICODE_DRAWABLE = UNICODE_RANGES.join('');

/**
 * 標準の TeX フォント (OT1 の cmr) では別の字に化ける ASCII の字。`<` `>` は ¡ ¿ に、`"` は ” になる。
 * `&` は TeX の記法の字なので `\\&` に綴り直す (escapeTex)。
 *
 * どれも**値と注釈で通すが、フェンスの TeX には渡さない** — 日本語と同じ目印の道 (valueMarks.ts・
 * render/noteText.ts) で SVG の字に差し込み、書き出す `.tex` では `\\circuittext{…}` (Noto Sans CJK JP) で組む。
 * 判定は needsTextFont。
 *
 * `!` `?` `;` `@` `*` `'` `` ` `` `|` `:` も同じ道に乗せる。標準の TeX フォントでは `!` と `?` が次の字と合字になり、
 * `'` は向きのある引用符に組まれるが、`\\circuittext` のフォントは TeX の合字を持たないので書いたとおりに出る (実測)。
 *
 * **TeX が記法として読む字 (`\` `$` `{` `}` `^` `~` `#`) と `[` `]` も通す。** 約束 3 が禁じているのは
 * 「ユーザーの字から任意の TeX を作らせること」で、字そのものではない。フェンスではどの字も TeX に渡らず、
 * 書き出す `.tex` では escapeTex が 1 字ずつ無害な綴りに直す (`\` → `\textbackslash{}`。書き出しの注釈と同じ流儀)。
 * YAML の記法の字 (`#` `[` `{` `|` など) は、書き手が引用符で囲めば YAML が字として読む。
 *
 * **値で通さないのは `,` と `=` だけ。** 部品の 1 行がフェンス自身の記法として読む —
 * `,` は番地 (`1,1`)、`=` は札 (`l=` `i=` `v=`)。注釈と題では、この 2 つも書ける。
 */
const TEXT_FONT_ASCII = '<>&"!?;@*\'`|:#$~{}\\[\\]\\\\\\^';

/**
 * 注釈 (`notes:`) に書ける字。**的を問わず日本語まで通す**。
 *
 * 値と違って、注釈の字はフェンスでは TeX に渡らない (描き上がった SVG に
 * 差し込む。render/noteText.ts) ので、フェンス側のフォントの有無に縛られない。
 * プレビューで見た図と書き出す `.tex` の図を同じに保つため、字種も同じにする。
 *
 * 値では通さない `:` をここだけ足してある。`to[..., l=...]` のオプションに
 * 渡らないので区切りとして読まれることがなく、部品の書き方
 * (`R1: resistor a1 a3 10k`) をそのまま注釈に書き写せる。
 * **`,` も通す。** 注釈と題の字は `\node[…] {字}` の波括弧の中に置かれ、オプションの
 * 並び (`[…]`) には入らないので、`,` が区切りとして読まれることがない。値とラベルの
 * 関門 (`ASCII_DRAWABLE`) は `to[..., l=...]` のオプションに入るので、そちらは通さない。
 * 記法として読まれる字 (`=` や TeX の `$` など) も字として通す。TeX にはそのまま渡さない (TEXT_FONT_ASCII の説明と約束 3)。
 */
const NOTE_CLASS = `${ASCII_DRAWABLE}${UNICODE_DRAWABLE}${TEXT_FONT_ASCII},=`;
const NOTE_DRAWABLE = new RegExp(`^[${NOTE_CLASS}]*$`, 'u');

/**
 * 元のフェンスをそのまま図に書き出す注釈 (`- source`) に通す字。
 *
 * 書き出すのは**書き手が書いた YAML そのもの**。YAML とフェンスの記法に出てくる字を足してある
 * (今は注釈の字も同じ広さになったので、足した分は重なっている)。
 *
 * TeX が自分の記法として読む字 (`\` `$` `{` `}` `^`) も足してある。ただし
 * **通すのではなく綴り直す** (`\` → `\textbackslash{}` など。escapeTexListing)。
 * 約束 3 が禁じているのは「ユーザーの字から任意の TeX を作らせること」なので、
 * 一文字ずつ無害な綴りに直すこの道はその狙いを崩さない。
 * これを足すまでは、ラベルの数式 (`l=$\dot{E}$`) を書いたフェンスだけ
 * 図に書き出せなかった。
 */
const SOURCE_EXTRA = ':`|"\'#,=\\[\\]!?;<>*@&~\\\\$${}^';
const SOURCE_DRAWABLE = new RegExp(`^[${ASCII_DRAWABLE}${UNICODE_DRAWABLE}${SOURCE_EXTRA}]*$`, 'u');

/** 注釈と題で使える字の説明 (お知らせに出す)。 */
export const NOTE_CHARSET = '英数字と半角の記号、日本語と欧文の字と記号 (JIS の漢字、é ü · © € ° µ Ω ± ① ㎑ → ※ など)';

const DRAWABLE: Readonly<Record<TexTarget, RegExp>> = {
  fence: new RegExp(`^[${ASCII_DRAWABLE}]*$`, 'u'),
  latex: new RegExp(`^[${ASCII_DRAWABLE}${UNICODE_DRAWABLE}${TEXT_FONT_ASCII}]*$`, 'u'),
};

const NON_ASCII = /[^ -~]/u;

/** その TeX で描ける字だけでできているか。 */
export const isDrawable = (text: string, target: TexTarget): boolean => DRAWABLE[target].test(text);

/** 注釈に書ける字だけでできているか。的によらず同じ (上のコメントの理由による)。 */
export const isNoteDrawable = (text: string): boolean => NOTE_DRAWABLE.test(text);

/** 元のフェンスを図に書き出せる字だけでできているか。 */
export const isSourceDrawable = (text: string): boolean => SOURCE_DRAWABLE.test(text);

/** ASCII だけでできているか。日本語などはフェンスの TeX にフォントが無い。 */
export const isAscii = (text: string): boolean => !NON_ASCII.test(text);

/**
 * 標準の TeX フォントに字形が無い字を含んでいるか。
 * 含む値があるときだけ、書き出す `.tex` にフォントの行を足す
 * (その 1 行だけが相手の環境で落ちうるので、要らないなら書かない)。
 */
export const hasUnicode = (text: string): boolean => !isAscii(text);

const TEXT_FONT_CHAR = new RegExp(`[${TEXT_FONT_ASCII}]`, 'u');

/**
 * フェンスの TeX に渡せず、目印の道か `\\circuittext{…}` で描く字を含んでいるか。
 * ASCII の外の字 (hasUnicode) に、標準の TeX フォントで化ける `<` `>` `&` `"` を足した物。
 * 書き出しの注釈 (`- source`) は `\\texttt` で組み、そこでは `<>"` が化けないので hasUnicode のまま。
 */
export const needsTextFont = (text: string): boolean => hasUnicode(text) || TEXT_FONT_CHAR.test(text);

/**
 * ≒ (U+2252)。cp932 の字のうち、書き出す `.tex` のフォント (Noto Sans CJK JP) に字形が無いただ 1 つの字。
 * 数式の記号に綴り直す (`\circuitnearly` は generate.ts の前文が定義する)。
 */
const NEARLY_EQUAL = '\u2252';
const NEARLY_EQUAL_TEX = '\\circuitnearly{}';

const TEX_ESCAPES: Record<string, string> = {
  _: '\\_', '%': '\\%', '&': '\\&', '#': '\\#', '~': '\\textasciitilde{}',
  // TeX の記法そのものの字。**通さずに綴り直す**ので、書き手の字から命令が組み上がることはない (約束 3)。
  '\\': '\\textbackslash{}', $: '\\$', '{': '\\{', '}': '\\}', '^': '\\textasciicircum{}',
  [NEARLY_EQUAL]: NEARLY_EQUAL_TEX,
};

/** 許可済みの文字のうち、TeX が自分の記法として読むものを綴り直す。 */
export const escapeTex = (text: string): string => text.replace(/[_%&#~\\$${}^\u2252]/g, (char) => TEX_ESCAPES[char] ?? char);

/**
 * 書き出しに通す字のうち、TeX が自分の記法として読むものを綴り直す。
 * 残りは等幅フォント (`\texttt`) にそのまま置ける字だけになっている。
 *
 * 空白も綴り直す。**字下げは書き出しの意味そのもの**なのに、TeX は続いた空白を
 * 1 つに詰めてしまう。制御綴りの空白 (`\ `) にすると書いたぶんだけ空く
 * (プレビュー側は SVG の xml:space で同じことをしている)。
 */
const LISTING_ESCAPES: Record<string, string> = {
  _: '\\_', '%': '\\%', '&': '\\&', '#': '\\#', '~': '\\textasciitilde{}', ' ': '\\ ',
  [NEARLY_EQUAL]: NEARLY_EQUAL_TEX,
  // TeX の記法そのものの字。**通さずに綴り直す**ので、書き手の字から
  // 命令が組み上がることはない (約束 3)。
  '\\': '\\textbackslash{}', $: '\\$', '{': '\\{', '}': '\\}', '^': '\\textasciicircum{}',
};

export const escapeTexListing = (text: string): string =>
  text.replace(/[_%&#~ \\$${}^\u2252]/g, (char) => LISTING_ESCAPES[char] ?? char);

const CLASS_OF = {
  fence: ASCII_DRAWABLE,
  latex: `${ASCII_DRAWABLE}${UNICODE_DRAWABLE}${TEXT_FONT_ASCII}`,
  note: NOTE_CLASS,
} as const;

/** 「どの字がだめか」を言う字の名前。見えない字や紛らわしい字は名前で言う。 */
const SPECIAL_NAMES: Readonly<Record<string, string>> = {
  ' ': '空白', '\t': 'タブ', '\n': '改行', '\r': '復帰', '\u3000': '全角の空白', '\u00A0': '改行しない空白',
  '\u00AD': 'ソフトハイフン', '\u200B': 'ゼロ幅の空白', '\u200C': 'ゼロ幅の非接合子', '\u200D': 'ゼロ幅の接合子',
  '\uFEFF': 'BOM',
};

/** 見えない字 (制御文字・書式の字・空白の仲間)。名前の表に無い物は、符号位置で言う。 */
const INVISIBLE = /^[\p{C}\p{Z}]$/u;

const nameOf = (char: string): string | null => {
  const name = SPECIAL_NAMES[char];
  if (name !== undefined) return name;
  if (!INVISIBLE.test(char)) return null;
  return `見えない字 U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;
};

/** お知らせに出す字の数の上限。長い文字列を丸ごと貼ると読めなくなる。 */
const SHOWN_CHARS = 8;

/**
 * `text` のうち、その種類で通らない字 (重複なし、出てきた順)。
 * 「使えない文字があります」とだけ言うと、どれを直すのか探すことになる。
 */
export function unusableChars(text: string, kind: keyof typeof CLASS_OF): readonly string[] {
  const allowed = new RegExp(`^[${CLASS_OF[kind]}]$`, 'u');
  return [...new Set([...text].filter((char) => !allowed.test(char)))];
}

/** `unusableChars` をお知らせに書く形にする (`「,」「$」`)。 */
export function describeChars(chars: readonly string[]): string {
  const shown = chars.slice(0, SHOWN_CHARS).map((char) => {
    const name = nameOf(char);
    return name === null ? `「${char}」` : `(${name})`;
  });
  const rest = chars.length - shown.length;
  return rest > 0 ? `${shown.join('')} ほか ${rest} 字` : shown.join('');
}
