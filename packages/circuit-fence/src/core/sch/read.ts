import type { KicadSymbolText } from 'fence-kit';
import type { FenceError } from '../types.ts';
import { draftSource } from './draft.ts';
import { readSheet } from './readSheet.ts';
import { toDraft } from './toDraft.ts';
import type { DraftOptions } from './toDraft.ts';

/** KiCad の回路図を読むときの指定。 */
export type KicadReadOptions = Pick<DraftOptions, 'title' | 'aliases' | 'isTaken'>;

export type KicadReadResult = {
  /** フェンスの中身 (YAML)。読めなければ null。 */
  readonly source: string | null;
  /** 内蔵に無い記号 (`ライブラリ/記号` → `.kicad_sym` の字)。描くときは `CardTable` の `kicad` に渡す。 */
  readonly symbols: Readonly<Record<string, KicadSymbolText>>;
  /** 読めなかった所。行は `.kicad_sch` の行。 */
  readonly errors: readonly FenceError[];
  /** 写さなかった物・読み替えた物。 */
  readonly notices: readonly FenceError[];
};

/** KiCad の回路図 (`.kicad_sch` の字) を、回路図フェンスの中身にする。位置・向き・線は KiCad のまま。 */
export function readKicadSchematic(text: string, options: KicadReadOptions = {}): KicadReadResult {
  const sheet = readSheet(text);
  if (!sheet.ok) return { source: null, symbols: {}, errors: [sheet.error], notices: [] };
  const { title, aliases, isTaken } = options;
  const made = toDraft(sheet.value, { ...(title === undefined ? {} : { title }), ...(aliases === undefined ? {} : { aliases }), ...(isTaken === undefined ? {} : { isTaken }) });
  if (!made.ok) return { source: null, symbols: {}, errors: [made.error], notices: [] };
  const { draft, symbols, notices } = made.value;
  if (draft.parts.length === 0) {
    return { source: null, symbols: {}, errors: [{ message: '図面に、写せる部品がありません', line: null }], notices };
  }
  return { source: draftSource(draft), symbols, errors: [], notices };
}
