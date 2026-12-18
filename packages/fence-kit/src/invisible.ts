/**
 * 見えない字 (52 の docs/181)。
 *
 * 改行しない空白 (U+00A0) やソフトハイフン (U+00AD) は、Web やデータシートから貼ると紛れ込む。
 * **どの環境のどのフォントでも見えない**ので、書き手は図を見ても本文を見ても気づけない。
 * 字形の無い字 (箱になる) や結合文字 (ずれる) と違って、見れば分かるということがない。
 *
 * だから、SVG を直に組むフェンス (回路図のほか) は**図は描いたうえでお知らせを出す**。断らないのは、
 * 既に書かれた文書を壊さないためと、字そのものは害が無いため。回路図は TeX に組ませるので、字の関門で断る。
 */

/** 名前で言う字。お知らせとエラー文に出す。 */
const NAMES: Readonly<Record<string, string>> = {
  ' ': '空白', '\t': 'タブ', '\n': '改行', '\r': '復帰', '\u3000': '全角の空白', '\u00A0': '改行しない空白',
  '\u00AD': 'ソフトハイフン', '\u200B': 'ゼロ幅の空白', '\u200C': 'ゼロ幅の非接合子', '\u200D': 'ゼロ幅の接合子',
  '\uFEFF': 'BOM',
};

/** 見えない字 (制御文字・書式の字・空白の仲間)。 */
const INVISIBLE = /^[\p{C}\p{Z}]$/u;

/**
 * 見えない字の名前。見える字なら null。名前の表に無い見えない字は、符号位置で言う (`見えない字 U+202E`)。
 * 「」で囲んでも中が空に見える字を、エラー文やお知らせで名指すのに使う。
 */
export function invisibleCharName(char: string): string | null {
  const name = NAMES[char];
  if (name !== undefined) return name;
  if (!INVISIBLE.test(char)) return null;
  return `見えない字 U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * お知らせに出す見えない字。書き手がわざと打つ空白 (半角・タブ・改行・全角) は入れない。
 * 字の形を決める働きのあるつなぎ (ZWJ・ZWNJ。絵文字やペルシャ語で使う) も入れない。
 */
const REPORTED = /(?![ \t\n\r\u3000\u200C\u200D])[\p{C}\p{Z}]/gu;

/** お知らせ 1 件。`line` はフェンスの中の 1 始まり。 */
export type InvisibleNote = { readonly line: number; readonly message: string };

/**
 * フェンスの本文にある見えない字を、行ごとのお知らせにする。
 *
 * **本文そのものを見る** (読んだ値ではなく)。題・注記・ラベル・軸の名前のどこに書いても 1 か所で拾え、
 * 字の欄を足すたびに見張りを足し忘れることがない。コメントの中の字も拾う (本文に見えない字があること自体を言う)。
 */
export function invisibleNotes(source: string): InvisibleNote[] {
  return source.split('\n').flatMap((text, index) => {
    const found = [...new Set(text.match(REPORTED) ?? [])];
    if (found.length === 0) return [];
    const named = found.map((char) => `(${invisibleCharName(char) ?? char})`).join('');
    return [{ line: index + 1, message: `見えない字があります: ${named} (図には出ないか、空白に見えます。要らなければ消します)` }];
  });
}
