/**
 * 見出しをどちらの言語で出すか。**URL の `?lang=ja` `?lang=en` が、ブラウザの言語に勝つ** —
 * 人に配るリンクで言語を決められるように。決め事は `location` を知らない (約束 5)。
 */
export type Lang = 'ja' | 'en';

/** `?lang=` の指定。`en-US` のような地域つきも受ける。無い・知らない言語は null。 */
export function askedLang(search: string): Lang | null {
  const primary = new URLSearchParams(search).get('lang')?.toLowerCase().split('-')[0];
  return primary === 'ja' || primary === 'en' ? primary : null;
}

/** 出す言語。指定が無ければブラウザの言語で、日本語でなければ英語。 */
export const langOf = (search: string, browser: string): Lang =>
  askedLang(search) ?? (browser.toLowerCase().startsWith('ja') ? 'ja' : 'en');

/** リンクに言語の指定を残す。**指定して開いた人のときだけ**付ける。 */
export function withLang(link: string, search: string): string {
  const lang = askedLang(search);
  if (lang === null) return link;
  return `${link}${link.includes('?') ? '&' : '?'}lang=${lang}`;
}

/** 問い合わせの `lang` を書き換える。**ほかの綴りは 1 字も変えない** (`doc=` の `/` を `%2F` にしない)。 */
export function searchWithLang(search: string, lang: Lang): string {
  const rest = search.replace(/^\?/, '').split('&').filter((part) => part !== '' && part.split('=')[0] !== 'lang');
  return `?${[...rest, `lang=${lang}`].join('&')}`;
}
