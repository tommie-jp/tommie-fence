import { embedFonts, texFontFamilies } from 'circuit-fence/src/core';
import { loadTexFonts, texFontDir } from 'circuit-fence/tex-fonts';
import type { Drawers } from '../core/render.ts';

/**
 * SVG が使っている TeX のフォントを埋める (`fence_render` の `standalone`)。**ここだけがフォントのファイルを読む。**
 *
 * circuit の字は、フォントの中の番号のまま SVG に入っている (Ω は `¬`)。会話の中の画面は外の物を
 * 1 つも読めないので、フォントは SVG の中に持たせるしかない。フォントが見つからなければ、埋めずに返す
 * (字は化けるが、図は出る)。
 */
export const embedTexFonts: NonNullable<Drawers['fonts']> = (svg) => {
  try {
    return embedFonts(svg, loadTexFonts(texFontFamilies(svg), texFontDir()));
  } catch {
    return svg;
  }
};
