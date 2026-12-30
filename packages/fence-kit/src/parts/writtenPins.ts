/**
 * フェンスの中の `pins:` に書いた、IC のピンの名前の決まり (52 の docs/231)。型番の表に無い IC に、書き手が名前を付ける。
 * **基板のフェンスどうしで同じ決まり**にする — 片方で通った名前が、写した先で断られないように。
 */

/**
 * 2 回書かれた名前。無ければ null。**2 列の IC (`dipN`) の `NC` だけは何本でも書ける**
 * (使わないピン。番号で呼び分けられる)。
 */
export function repeatedPinName(names: readonly string[], type: string): string | null {
  const isSpare = (name: string): boolean => name === 'NC' && /^dip\d/.test(type);
  return names.find((name, index) => names.indexOf(name) !== index && !isSpare(name)) ?? null;
}

/**
 * ピンの数と、数字の名前の断り。**数字だけの名前は、そのピン自身の番号だけ** — 別のピンの番号を
 * 名前にすると、`U1.2` がどちらのピンか決まらない。`clean` は図とエラーに出せる字に直す関数。
 */
export function writtenPinsProblem(names: readonly string[], pinCount: number, clean: (text: string) => string): string | null {
  if (names.length !== pinCount) return `pins は ${pinCount} 本ぶんの名前を書きます (今は ${names.length} 本)`;
  const wrong = names.findIndex((name, index) => /^\d+$/.test(name) && name !== String(index + 1));
  return wrong < 0 ? null : `ピン ${wrong + 1} に、別のピンの番号 ${clean(names[wrong] ?? '')} は付けられません`;
}
