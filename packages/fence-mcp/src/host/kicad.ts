import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { kicadRefsIn } from 'part-index';
import { NO_INDEX, openIndex, takeFromIndex } from 'part-index/node';
import type { KicadIndex } from 'part-index/node';
import { KICAD_UNSEARCHED, undrawnNote } from '../core/kicad.ts';
import type { KicadLibrary } from '../core/kicad.ts';
import { LIMITS } from '../core/limits.ts';

/**
 * 手元の KiCad の公式ライブラリ (`part-index` の索引) を引く口。**手元版 (stdio) だけが持つ** (52 の docs/197 の段 C4)。
 * 索引が無ければ、作り方を言う (黙ると、KiCad にも無い部品だと読まれる)。あるのに読めないときは理由を言う。
 */
const WITHOUT_INDEX = `${KICAD_UNSEARCHED.index}${NO_INDEX}`;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function withIndex<Value>(none: Value, failed: (why: string) => Value, use: (index: KicadIndex) => Value): Value {
  let index: KicadIndex | null = null;
  try {
    index = openIndex();
    return index === null ? none : use(index);
  } catch (error) {
    return failed(reason(error));
  } finally {
    index?.close();
  }
}

export const localKicad: KicadLibrary = {
  search: (query) => withIndex<ReturnType<KicadLibrary['search']>>(WITHOUT_INDEX, (why) => why, (index) => index.search(query, { limit: LIMITS.kicadHits })),

  fill: (text, cards) => {
    const wanted = kicadRefsIn(text).filter((ref) => !Object.hasOwn(cards?.kicad ?? {}, ref));
    const same = { cards, notes: [] };
    if (wanted.length === 0) return same;
    return withIndex<ReturnType<KicadLibrary['fill']>>({ cards, notes: [undrawnNote(wanted, WITHOUT_INDEX)] }, (why) => ({ cards, notes: [why] }), (index) => {
      const refs = wanted.filter((ref) => index.has(ref)).slice(0, LIMITS.kicadSymbols);
      if (refs.length === 0) return same;
      const symbols: Record<string, KicadSymbolText> = {};
      const notes: string[] = [];
      const drawn: string[] = [];
      takeFromIndex(index, refs).forEach((taken, at) => {
        if (!taken.ok) {
          notes.push(`${refs[at] ?? ''}: ${taken.error}`);
          return;
        }
        drawn.push(`${taken.library}/${taken.name}`);
        for (const file of taken.files) symbols[`${taken.library}/${file.name}`] = { text: file.text };
      });
      if (drawn.length > 0) {
        notes.push(`お知らせ: ${drawn.join('・')} は、この機械の KiCad のライブラリから読みました。文書に残すなら .tommie-fence/kicad/ に写します`
          + ' (写さないと、VS Code のプレビューやほかの機械では描けません): VS Code の命令「KiCad の記号を探して挿入」か、part-card vendor-kicad');
      }
      const base = cards ?? EMPTY_CARD_TABLE;
      return { cards: { ...base, kicad: { ...symbols, ...base.kicad } }, notes };
    });
  },
};
