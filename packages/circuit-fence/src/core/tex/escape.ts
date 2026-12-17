/**
 * 図に出る文字の関門。**ユーザーが書いた文字から任意の TeX を作らせない**ため、
 * 許可した文字だけを通し、TeX が自分の記法として読む文字は綴り直す
 * (CLAUDE.md 設計上の約束 3)。値やラベルは必ずここを通してから TeX へ渡す。
 */

import type { TexTarget } from '../types.ts';

// 回路図の値とラベルに要る字だけ。\ $ { } ^ & # ~ は入れない
// (通してしまうと、エスケープ漏れが 1 つあれば任意の TeX になる)。
//
// `,` と `=` も入れない。circuitikz の `to[..., l=..., a=...]` の中では
// この 2 つがオプションの区切りとして読まれ、波括弧で包んでも守れない
// (実機で確認済み: `a=$1,5k$` も `a={$1,5k$}` もコンパイルが止まる)。
// 小数点は `.` で書ける。
const ASCII_DRAWABLE = 'A-Za-z0-9 .+\\-/()_%';

/**
 * 書き出す `.tex` でだけ通す字。フォントを積めるので、標準の TeX フォントに
 * 字形が無いものも出せる。**広げるのは字の種類だけ**で、記法として読まれる字
 * (`,` `=` `\` `$` …) は latex でも通さない。
 *
 * ひらがな・カタカナ・漢字 (と拡張 A)・々・読点と句点、それに値でよく使う
 * µ Ω ° を入れる。ハングルや絵文字は入れない (フォントが持っている保証がない)。
 *
 * **全角の括弧と記号**も入れる (52 の docs/179): 全角の英数字と記号 (U+FF01〜FF5E)、
 * `〈〉《》「」『』【】` (U+3008〜3011)、`〔〕` (U+3014〜3015)、`〜` (U+301C)、`…` (U+2026)。
 * 日本語の図でも `電源（9V）` や `「出力」` と書きたくなる。全角の `＄` `＼` `，` `＝` は TeX の記法の
 * 字やオプションの区切りとは別の字なので、通しても TeX は組めない字を読まない。
 * **全角の空白 (U+3000) は入れない** — 見えないので、字下げの誤りに紛れる。
 *
 * µ と Ω は**見た目が同じ字が 2 つずつある**ので両方入れる。データシートから
 * 貼った値がどちらで来るかは選べず、片方だけ通すと目で見て直せないエラーになる
 * (µ は U+00B5 と U+03BC、Ω は U+03A9 と U+2126)。
 */
const UNICODE_DRAWABLE =
  '\\u00B0\\u00B5\\u03A9\\u03BC\\u2126\\u2026\\u3001\\u3002\\u3005\\u3008-\\u3011\\u3014\\u3015\\u301C'
  + '\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uFF01-\\uFF5E';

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
 * 記法として読まれる字 (`\\` `$` `=`) は注釈でも通さない (約束 3)。
 */
const NOTE_CLASS = `${ASCII_DRAWABLE}${UNICODE_DRAWABLE}:,`;
const NOTE_DRAWABLE = new RegExp(`^[${NOTE_CLASS}]*$`, 'u');

/**
 * 元のフェンスをそのまま図に書き出す注釈 (`- source`) に通す字。
 *
 * 書き出すのは**書き手が書いた YAML そのもの**なので、注釈の字よりも広い。
 * YAML とフェンスの記法に出てくる字 (`` ` `` `|` `"` `'` `#` `,` `=` `[` `]`
 * `!` `?` `;` `<` `>` `*` `@` `&` `~`) を足してある。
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
export const NOTE_CHARSET = '英数字と . , + - / ( ) _ % : 、日本語、全角の括弧と記号、µ Ω °';

const DRAWABLE: Readonly<Record<TexTarget, RegExp>> = {
  fence: new RegExp(`^[${ASCII_DRAWABLE}]*$`, 'u'),
  latex: new RegExp(`^[${ASCII_DRAWABLE}${UNICODE_DRAWABLE}]*$`, 'u'),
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

const TEX_ESCAPES: Record<string, string> = { _: '\\_', '%': '\\%' };

/** 許可済みの文字のうち、TeX が自分の記法として読むものを綴り直す。 */
export const escapeTex = (text: string): string => text.replace(/[_%]/g, (char) => TEX_ESCAPES[char] ?? char);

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
  // TeX の記法そのものの字。**通さずに綴り直す**ので、書き手の字から
  // 命令が組み上がることはない (約束 3)。
  '\\': '\\textbackslash{}', $: '\\$', '{': '\\{', '}': '\\}', '^': '\\textasciicircum{}',
};

export const escapeTexListing = (text: string): string =>
  text.replace(/[_%&#~ \\$${}^]/g, (char) => LISTING_ESCAPES[char] ?? char);

const CLASS_OF = {
  fence: ASCII_DRAWABLE,
  latex: `${ASCII_DRAWABLE}${UNICODE_DRAWABLE}`,
  note: NOTE_CLASS,
} as const;

/** 「どの字がだめか」を言う字の名前。見えない字や紛らわしい字は名前で言う。 */
const SPECIAL_NAMES: Readonly<Record<string, string>> = {
  '\t': 'タブ', '\n': '改行', '\r': '復帰', '\u3000': '全角の空白', '\u00A0': '改行しない空白',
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
    const name = SPECIAL_NAMES[char];
    return name === undefined ? `「${char}」` : `(${name})`;
  });
  const rest = chars.length - shown.length;
  return rest > 0 ? `${shown.join('')} ほか ${rest} 字` : shown.join('');
}
