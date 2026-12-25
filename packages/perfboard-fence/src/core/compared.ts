import { hasSheets, normalizeNewlines, splitSheets, withCards } from 'fence-kit';
import type { CardTable, ComparedPart } from 'fence-kit';
import { parseFence } from './parser/parseFence.ts';
import { placeParts } from './placement/place.ts';

/** 部品の種類 (姿があれば `capacitor/electrolytic`) と値。突き合わせ (fence-kit の `compareNetlists`) に渡す。基板の外の機器も入る。 */
export function comparedPartsOfPerfboard(input: string, options: { readonly cards?: CardTable } = {}): readonly ComparedPart[] {
  return withCards(options.cards, () => {
    const source = normalizeNewlines(input);
    const texts = hasSheets(source) ? splitSheets(source, { shared: ['lang'] }).sheets.map(({ text }) => text) : [source];
    return texts.flatMap((text) => {
      const { doc } = parseFence(text);
      return [
        ...placeParts(doc.parts, doc.board).parts.map(({ id, type, variant, value }) => ({
          id, type: variant === null ? type : `${type}/${variant}`, ...(value === null ? {} : { value }),
        })),
        // 名札 (`label: Pico 2` `label: 電源 5V`) から、何の機器かと電圧を知る。書いていない名札は ID なので返さない。
        ...doc.devices.map(({ id, label }) => ({ id, type: 'device', ...(label === id ? {} : { value: label }) })),
      ];
    });
  });
}
