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
  return ok(text.trim().split(/[ \t\u3000]+/u).filter((word) => word.length > 0));
}
