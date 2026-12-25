/**
 * 行末の注釈 (空白の並び + `#` + 行末まで) を落とす。`text.replace(/\s+#.*$/, '')` と同じ結果を返す。
 *
 * **正規表現で書かない。** その形は、`#` の続かない長い空白の並びがあると、並びの 1 字ごとに並びの残りを読み直し、
 * 長さの 2 乗の時間がかかる (空白 10 万個の 1 行で 15 秒。その間、プレビューも検査も MCP の道具も止まった)。
 * ここは前から 1 度だけ読む。
 */
const isSpace = (char: string | undefined): boolean => char !== undefined && /\s/.test(char);

export function dropComment(text: string): string {
  // `.*$` は行の区切りを越えないので、当たるのは最後の区切りより後ろの `#` だけ。
  const lastBreak = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'), text.lastIndexOf('\u2028'), text.lastIndexOf('\u2029'));
  for (let hash = text.indexOf('#', lastBreak + 1); hash !== -1; hash = text.indexOf('#', hash + 1)) {
    if (!isSpace(text[hash - 1])) continue;
    // 手前の空白の並びの頭まで戻る (並びは行の区切りを含んでよい)。
    let start = hash - 1;
    while (start > 0 && isSpace(text[start - 1])) start -= 1;
    return text.slice(0, start);
  }
  return text;
}
