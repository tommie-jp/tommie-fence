// 書庫の記号を、働き手に渡す束に切る (kicad:sweep・kicad:nets・kicad:pads が使う)。
import { kicadParentOf } from '../../packages/fence-kit/src/index.ts';

/** 働き手に 1 度に渡す記号の数。大きいと、終わりぎわに 1 人だけが働く。 */
const BATCH = 60;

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

/** `only` (冊か `冊/記号`) の束。空なら全部。書庫に無い名前は断る。 */
export function batchesOf(libraries, only) {
  const wanted = new Set(only);
  const batches = libraries.flatMap(({ library, symbols }) => {
    const names = [...symbols.keys()].filter((name) => only.length === 0 || wanted.has(library) || wanted.has(`${library}/${name}`)).sort();
    return Array.from({ length: Math.ceil(names.length / BATCH) }, (_, index) => names.slice(index * BATCH, (index + 1) * BATCH))
      .map((part) => ({ library, names: part, symbols: textsFor(part, symbols) }));
  });
  const known = new Set(libraries.flatMap(({ library, symbols }) => [library, ...[...symbols.keys()].map((name) => `${library}/${name}`)]));
  const unknown = only.filter((ref) => !known.has(ref));
  if (unknown.length > 0) throw new Error(`公式ライブラリに無い名前です: ${unknown.join(', ')}`);
  return batches;
}
