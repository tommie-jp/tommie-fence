// 名前の表の数え方と、`kicad:reach` の結果を表で読む所 (純関数)。
//
// 全数の試験は「引けない記号が無いか」しか言わない。表は、**よく使う部品ほど重く**見た割合と、全数には出てこない
// 「今の書庫に無い名前」への断り方を見る。

const LIB_ID = /\(lib_id\s+"((?:[^"\\]|\\.)*)"/g;

const ranked = (counts) => Object.fromEntries([...counts].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)));

/** 回路図の字から、公式の記号の名前ごとの枚数。`official` は ライブラリ → 記号の名前の集まり。 */
export function countNames(texts, official, isSafe = () => true) {
  const [names, absent] = [new Map(), new Map()];
  for (const text of texts) {
    for (const id of new Set([...text.matchAll(LIB_ID)].map(([, one]) => one))) {
      const [library, name, ...rest] = id.split(':');
      const symbols = official.get(library);
      // フェンスに書けない名前 (`{slash}` など) は、頼みようが無い。
      if (symbols === undefined || rest.length > 0 || name === undefined || !isSafe(name)) continue;
      const table = symbols.has(name) ? names : absent;
      table.set(`${library}/${name}`, (table.get(`${library}/${name}`) ?? 0) + 1);
    }
  }
  return { names: ranked(names), absent: ranked(absent) };
}

/** 表の記号のうち図になった割合。`drawn` は図になった参照の集まり。`missed` は枚数の多い順。 */
export function shareOf(names, drawn) {
  const rows = Object.entries(names);
  const sum = (list) => list.reduce((total, [, count]) => total + count, 0);
  const got = rows.filter(([ref]) => drawn.has(ref));
  return {
    kinds: { got: got.length, all: rows.length },
    uses: { got: sum(got), all: sum(rows) },
    missed: rows.filter(([ref]) => !drawn.has(ref)).map(([ref, count]) => ({ ref, count })),
  };
}

const percent = ({ got, all }) => (all === 0 ? '—' : `${((100 * got) / all).toFixed(1)}%`);

/** 表 1 つぶんの行。 */
export function lineOfShare(title, share) {
  const missed = share.missed.slice(0, 5).map(({ ref, count }) => `${ref} (${count})`).join('・');
  return `  ${title}: 使った回数で ${percent(share.uses)} (${share.uses.got}/${share.uses.all})・種類で ${percent(share.kinds)} (${share.kinds.got}/${share.kinds.all})${missed === '' ? '' : `。描けない: ${missed}${share.missed.length > 5 ? ' …' : ''}`}`;
}
