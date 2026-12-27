// 書庫の記号を、働き手に渡す束に切る (kicad:sweep・kicad:nets・kicad:pads が使う)。
import { kicadParentOf } from '../../packages/fence-kit/src/index.ts';

/** 働き手に 1 度に渡す記号の数。大きいと、終わりぎわに 1 人だけが働く。 */
const BATCH = 60;

/** 働き手に 1 度に渡す記号の字の長さの目安。大きい FPGA ばかりの束を 1 人に持たせない (kicad:nets・kicad:every が使う)。 */
export const HEAVY = 1_000_000;

/** 名前と、その `extends` の親だけの字 (ライブラリ全部を働き手へ写さない)。 */
function textsFor(names, symbols) {
  const texts = new Map();
  for (const name of names) {
    for (let wanted = name; wanted !== undefined && symbols.has(wanted) && !texts.has(wanted);) {
      const text = symbols.get(wanted);
      texts.set(wanted, text);
      wanted = kicadParentOf(text);
    }
  }
  return texts;
}

/** 名前の並びを、`BATCH` 個か、字の長さの合計が `heavy` を越えない所で切る。 */
const cut = (names, symbols, heavy) => names.reduce(({ parts, size }, name) => {
  const text = symbols.get(name);
  const length = (symbols.get(kicadParentOf(text)) ?? text).length;
  const last = parts.at(-1);
  return last === undefined || last.length === BATCH || size + length > heavy
    ? { parts: [...parts, [name]], size: length }
    : { parts: [...parts.slice(0, -1), [...last, name]], size: size + length };
}, { parts: [], size: 0 }).parts;

/** `only` (冊か `冊/記号`) の束。空なら全部。書庫に無い名前は断る。 */
export function batchesOf(libraries, only, heavy = Infinity) {
  const wanted = new Set(only);
  const batches = libraries.flatMap(({ library, symbols }) => {
    const names = [...symbols.keys()].filter((name) => only.length === 0 || wanted.has(library) || wanted.has(`${library}/${name}`)).sort();
    return cut(names, symbols, heavy)
      .map((part) => ({ library, names: part, symbols: textsFor(part, symbols) }));
  });
  const known = new Set(libraries.flatMap(({ library, symbols }) => [library, ...[...symbols.keys()].map((name) => `${library}/${name}`)]));
  const unknown = only.filter((ref) => !known.has(ref));
  if (unknown.length > 0) throw new Error(`公式ライブラリに無い名前です: ${unknown.join(', ')}`);
  return batches;
}

/** 束を順に組へ配り、`shard.index` 組め (1 から) の束と、ほかの組が回す記号の参照を返す。`shard` が null なら全部が自分の分。 */
export function shardOf(batches, shard) {
  if (shard === null) return { mine: batches, elsewhere: new Set() };
  const isMine = (at) => at % shard.count === shard.index - 1;
  const others = batches.filter((_, at) => !isMine(at));
  return {
    mine: batches.filter((_, at) => isMine(at)),
    elsewhere: new Set(others.flatMap(({ library, names }) => names.map((name) => `${library}/${name}`))),
  };
}
