import { drawLedLegend, ledLegendSize, ledLegendStates } from 'fence-kit';
import type { Lang, LedLegendLook } from 'fence-kit';
import { PITCH } from '../model/layout.ts';
import type { PlacedPart } from '../types.ts';
import { PAD_RATIO, plateInk } from './partsList.ts';
import { element, num, svgText } from './svg.ts';
import { textWidth } from './textFit.ts';
import type { RenderTheme } from './theme.ts';

/** 凡例の下に空ける高さ (部品リストの下と同じ)。 */
const GAP = 12;

const lookOf = (theme: RenderTheme, lang: Lang): LedLegendLook => {
  const { textSize } = theme.metrics;
  const ink = plateInk(theme);
  return {
    pitch: PITCH, lang, size: textSize, tile: theme.palette.chipBody,
    measure: (text) => textWidth(text) * textSize,
    write: (x, y, text) => svgText(x, y, text, { 'font-size': num(textSize), fill: ink, anchor: 'start' }),
  };
};

/** LED の状態の凡例が図の下に足す高さ (下の余白まで)。`led=` も `blink=` も無い図では 0。 */
export function ledLegendHeight(parts: readonly PlacedPart[], theme: RenderTheme, lang: Lang): number {
  const { height } = ledLegendSize(ledLegendStates(parts), lookOf(theme, lang));
  return height === 0 ? 0 : height + GAP;
}

/** LED の状態の凡例が要る幅 (左右の余白まで)。切り抜いた図 (`view:`) の幅の下限になる。凡例の無い図では 0。 */
export function ledLegendWidth(parts: readonly PlacedPart[], theme: RenderTheme, lang: Lang): number {
  const look = lookOf(theme, lang);
  const { width } = ledLegendSize(ledLegendStates(parts), look);
  return width === 0 ? 0 : width + 2 * look.size * PAD_RATIO;
}

/** LED の状態の凡例。部品リストのすぐ上に、同じ幅と地の色の帯で置く。 */
export function renderLedLegend(parts: readonly PlacedPart[], x: number, y: number, width: number, theme: RenderTheme, lang: Lang): string {
  const states = ledLegendStates(parts);
  if (states.length === 0) return '';
  const look = lookOf(theme, lang);
  const plate = element('rect', {
    x: num(x), y: num(y), width: num(width), height: num(ledLegendSize(states, look).height), rx: 6,
    fill: theme.palette.plate, stroke: theme.palette.plateEdge,
  });
  return plate + drawLedLegend(states, { x: x + look.size * PAD_RATIO, y }, look);
}
