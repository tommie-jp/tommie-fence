import { isBundledKicadRef } from 'kicad-symbols';

/** `ライブラリ/記号`。 */
const REF = /(?<![A-Za-z0-9_.+\-#/])[A-Za-z0-9_.+\-#]+\/[A-Za-z0-9_.+\-#]+(?![A-Za-z0-9_.+\-#/])/;

/**
 * 本文が使う KiCad の記号のうち、内蔵に無い物 (ライブラリから取って来る候補)。`kicad` の後ろの、同じ行で最初の参照を拾う。
 * **行を `kicad` で切ってから 1 回ずつ見る** — 1 本の正規表現で書くと、`kicad` の並んだ長い行で長さの 2 乗かかる。
 */
export const kicadRefsIn = (text: string): readonly string[] => {
  const refs = text.split('\n').flatMap((line) => line.split(/\bkicad\b/).slice(1)).map((rest) => REF.exec(rest)?.[0]);
  return [...new Set(refs)].filter((ref): ref is string => ref !== undefined && !isBundledKicadRef(ref));
};
