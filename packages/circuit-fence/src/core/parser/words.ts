import { fail, ok } from '../errors.ts';
import { describeChars } from '../tex/escape.ts';
import type { Result } from '../types.ts';

/**
 * 語の区切りとして読まない空白。半角の空白・タブ・全角の空白 (U+3000) のほかの、空白の仲間の字。
 * 改行しない空白 (U+00A0。Web やデータシートから貼ると紛れ込む)、細い空白 (U+2009)、BOM (U+FEFF) など。
 */
const ODD_SPACE = /[^\S \t\u3000]/gu;

/**
 * 1 行を語に分ける。区切りは半角の空白・タブ・全角の空白 (IME の打ち間違いでよく入るので、半角と同じに読む)。
 *
 * **見えない空白は区切りとして読まず、名前を言って断る。** 以前は `\s+` で分けていたので、`A` と `B` の間の
 * 改行しない空白で語が 2 つに割れ、「種類 番地 番地 … で書きます」という的外れなエラーになった。
 * 書き手には空白に見えるので、区切りのつもりか値の一部のつもりかは決められない (黙って別の意味に読まない)。
 */
export function wordsOf(text: string, subject: string, line: number): Result<string[]> {
  const odd = [...new Set(text.match(ODD_SPACE) ?? [])];
  if (odd.length > 0) {
    return fail(`${subject} の行に使えない文字があります: ${describeChars(odd)} (語の間は半角の空白で区切ります)`, line);
  }
  const words = [...text.matchAll(WORD)].map(([word]) => unquoted(word));
  const broken = words.find((word) => typeof word !== 'string');
  return broken === undefined ? ok(words as string[]) : fail(`${subject}: ${broken.problem}`, line);
}

/** 語 1 つ。引用符で囲んだ字は、語の頭 (`"100k 1%"`) か札の後ろ (`l="入力 1"`) に書ける。中の空白では切らない。 */
const WORD = /(?:[a-z]<?=)?"[^"]*"[^ \t\u3000]*|[^ \t\u3000]+/gu;
const QUOTED = /^([a-z]<?=)?"([^"]*)("?)(.*)$/su;

/** 囲みを外した語。続いた空白は 1 つに詰める (図でも 1 つに詰まる)。 */
function unquoted(word: string): string | { readonly problem: string } {
  const found = QUOTED.exec(word);
  if (found === null) return word;
  const [, tag = '', inside = '', close, after] = found;
  if (close === '') return { problem: `引用符 " が閉じていません (空白のある値は "100k 1%" のように囲みます)` };
  if (after !== '') return { problem: `閉じた引用符 " の後ろに字が続いています (空白で区切ります)` };
  const text = inside.trim().replace(/[ \t]+/g, ' ');
  if (text === '') return { problem: '引用符 "" の中が空です' };
  // `"l=入力 1"` を札と読まない。値に `=` は書けない。
  if (tag === '' && text.includes('=')) return { problem: '引用符の中に = は書けません (札は l="入力 1" のように、= の後ろを囲みます)' };
  return `${tag}${text}`;
}

/** 行に書く 1 語。空白のある字は引用符で囲む (`wordsOf` が同じ字に読み戻す)。 */
export const spellWord = (text: string): string => (/[ \t\u3000]/u.test(text) ? `"${text}"` : text);
