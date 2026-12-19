/**
 * 自前の描き手 (draw/) が共有する寸法。どれも TeX (circuitikz) の図を測って写した数。
 */

/** 1 cm の pt (TeX の pt)。 */
export const PT_PER_CM = 72.27 / 2.54;
/** 字の大きさ (pt)。部品まわりの字と、升目の番号。 */
export const TEXT_PT = 10;
/** `X` の高さと幅 (字の大きさ 1 に対する比)。TeX は目印の `X` の箱で字の置き場を決めていた。 */
export const CAP_HEIGHT = 0.6833;
export const CAP_WIDTH = 0.734;
/** TikZ のノードの既定の余白 (`.3333em`)。**字の大きさによらない** (図の地の字で測られる。実測)。 */
export const INNER_SEP = TEXT_PT / 3;
export const DEG = Math.PI / 180;

export type Vec = { readonly x: number; readonly y: number };
