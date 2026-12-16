import { drawLedLegend, ledLegendSize, ledLegendStates } from 'fence-kit';
import type { Lang, LedLegendLook } from 'fence-kit';
import { PITCH } from '../model/layout.ts';
import type { Band } from '../model/layout.ts';
import type { PlacedPart } from '../types.ts';
import { monoText, monoWidth } from './monoBand.ts';
import type { Theme } from './theme.ts';

const lookOf = (theme: Theme, lang: Lang): LedLegendLook => {
  const size = theme.metrics.textSize;
  return {
    pitch: PITCH, lang, size, tile: theme.palette.chipBody,
    measure: (text) => monoWidth(text, size),
    write: (x, y, text) => monoText(x, y, text, { fill: theme.palette.caption, size }),
  };
};

/** LED の状態の凡例の帯が要る大きさ。`led=` も `blink=` も無い図では null。 */
export function ledLegendBandSize(parts: readonly PlacedPart[], theme: Theme, lang: Lang): { readonly width: number; readonly height: number } | null {
  const states = ledLegendStates(parts);
  return states.length === 0 ? null : ledLegendSize(states, lookOf(theme, lang));
}

/** LED の状態の凡例。部品表と同じく、地を敷かずに字と見本だけを並べる。 */
export const renderLedLegend = (parts: readonly PlacedPart[], band: Band, theme: Theme, lang: Lang): string =>
  drawLedLegend(ledLegendStates(parts), band, lookOf(theme, lang));
