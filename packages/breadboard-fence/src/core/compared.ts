import { hasSheets, splitSheets, withCards } from 'fence-kit';
import type { CardTable, ComparedPart } from 'fence-kit';
import { createBoard } from './model/board.ts';
import { normalizeNewlines } from './newlines.ts';
import { parseFence } from './parser/parseFence.ts';
import { placeParts } from './placement/place.ts';

/** 部品の種類 (姿があれば `capacitor/electrolytic`) と値。突き合わせ (fence-kit の `compareNetlists`) に渡す。全部の枚を続けて返す。 */
export function comparedPartsOfBreadboard(input: string, options: { readonly cards?: CardTable } = {}): readonly ComparedPart[] {
  return withCards(options.cards, () => {
    const source = normalizeNewlines(input);
    const texts = hasSheets(source) ? splitSheets(source, { shared: ['lang'] }).sheets.map(({ text }) => text) : [source];
    return texts.flatMap((text) => {
      const { doc } = parseFence(text);
      return placeParts(doc.parts, createBoard(doc.board)).parts.map(({ id, type, variant, value, label, model }) => {
        // 機器は、名札 (`label: Pico 2` `label: 電源 5V`) から何の機器かと電圧を知る。
        const written = value ?? (type === 'device' ? label : null) ?? model ?? null;
        return { id, type: variant === null ? type : `${type}/${variant}`, ...(written === null ? {} : { value: written }) };
      });
    });
  });
}
