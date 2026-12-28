import { existsSync } from 'node:fs';
import { NO_INDEX, fillFromIndex, kicadDrawnNote, kicadRefsMissing, openIndex } from 'part-index/node';
import type { KicadIndex } from 'part-index/node';
import { KICAD_UNSEARCHED, undrawnNote } from '../core/kicad.ts';
import type { KicadLibrary } from '../core/kicad.ts';
import { LIMITS } from '../core/limits.ts';

/**
 * KiCad の公式ライブラリ (`part-index` の索引) を引く口 (52 の docs/197 の段 C4)。置き場は 2 通り。
 *
 * - **手元版 (`localKicad`)**: 利用者の控えの索引。無ければ、作り方を言う (黙ると、KiCad にも無い部品だと読まれる)。
 *   あるのに読めないときは理由を言う
 * - **公開版 (`serverKicad`)**: 名指ししたフォルダ (`FENCE_MCP_KICAD`。`host/kicadLibrary.ts` が作る)。
 *   **サーバーの中の話 (パス・索引の作り方・失敗の文面) は相手に返さない**
 */
const WITHOUT_INDEX = `${KICAD_UNSEARCHED.index}${NO_INDEX}`;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 置き場ごとに違う言葉。 */
type Words = {
  /** 索引が無い。 */
  readonly none: string;
  /** 索引を読めない (`why` は失敗の文面)。 */
  readonly failed: (why: string) => string;
  /** 記号を 1 つ取り出せない。 */
  readonly untaken: (ref: string, why: string) => string;
  /** 索引に無く、元のライブラリからも取り出せない名前 (書き間違いか、今の版に無い名前)。 */
  readonly absent: (ref: string, why: string) => string;
  /** ライブラリから読んで描いた、という知らせ。 */
  readonly drawn: (refs: readonly string[]) => string;
};

/** 名前が無いときの次の手。古い名前 (`Device/CP`) で書かれた回路図は多い。 */
const LOOK_AGAIN = 'fence_parts で探し直します (KiCad の版が上がって、名前が変わった記号かもしれません)';

const LOCAL: Words = {
  none: WITHOUT_INDEX,
  failed: (why) => why,
  untaken: (ref, why) => `${ref}: ${why}`,
  absent: (ref, why) => `お知らせ: ${ref} は、この機械の KiCad のライブラリから引けません (${why})。${LOOK_AGAIN}`,
  drawn: (refs) => kicadDrawnNote(refs),
};

const SERVER: Words = {
  none: KICAD_UNSEARCHED.broken,
  failed: () => KICAD_UNSEARCHED.broken,
  untaken: (ref) => `${ref}: このサーバーのライブラリから読めませんでした`,
  absent: (ref) => `お知らせ: ${ref} は、このサーバーに置いた KiCad の公式ライブラリに無い名前です (手元に写しても描けません)。${LOOK_AGAIN}`,
  drawn: (refs) => kicadDrawnNote(refs, 'このサーバーに置いた KiCad の公式ライブラリ'),
};

function kicadOf(open: () => KicadIndex | null, words: Words): KicadLibrary {
  function withIndex<Value>(none: Value, failed: (why: string) => Value, use: (index: KicadIndex) => Value): Value {
    let index: KicadIndex | null = null;
    try {
      index = open();
      return index === null ? none : use(index);
    } catch (error) {
      return failed(reason(error));
    } finally {
      index?.close();
    }
  }

  return {
    search: (query) => withIndex<ReturnType<KicadLibrary['search']>>(words.none, words.failed, (index) => index.search(query, { limit: LIMITS.kicadHits })),

    fill: (text, cards) => {
      const wanted = kicadRefsMissing(text, cards);
      const same = { cards, notes: [] };
      if (wanted.length === 0) return same;
      return withIndex<ReturnType<KicadLibrary['fill']>>({ cards, notes: [undrawnNote(wanted, words.none)] }, (why) => ({ cards, notes: [words.failed(why)] }), (index) => {
        const { cards: filled, drawn, failed, absent } = fillFromIndex(index, wanted, cards, LIMITS.kicadSymbols);
        const notes = [...failed.map(({ ref, error }) => words.untaken(ref, error)), ...absent.map(({ ref, error }) => words.absent(ref, error))];
        return { cards: filled, notes: drawn.length === 0 ? notes : [...notes, words.drawn(drawn)] };
      });
    },
  };
}

/** 手元版の口。利用者の控えの索引を引く。 */
export const localKicad: KicadLibrary = kicadOf(() => openIndex(), LOCAL);

/** 公開版の口。`dir` (`FENCE_MCP_KICAD`) に置いたライブラリだけを引く。 */
export const serverKicad = (dir: string): KicadLibrary => kicadOf(() => openIndex(dir), SERVER);

/**
 * 公開版が始まる前に、`dir` のライブラリを引けるか確かめて、記号の数を返す。引けなければ例外 (起こさずに止める —
 * 黙って起きると、ライブラリの欠けた版が「生きている」と見えたまま配られる)。
 *
 * **圧縮ファイルのままの索引は断る。** 記号を 1 つ取り出すたびに全体 (250 MB) をメモリに開くので、公開版には向かない。
 */
export function kicadSymbolsIn(dir: string): number {
  const index = openIndex(dir);
  if (index === null) throw new Error('KiCad の記号の索引がありません (node dist/kicad-library.cjs <フォルダ> で作ります)');
  try {
    if (index.origin.kind !== 'directory') throw new Error('圧縮ファイルから作った索引は使いません (node dist/kicad-library.cjs <フォルダ> で、展開した物から作ります)');
    if (!existsSync(index.origin.path)) throw new Error('索引を作ったときの記号のフォルダがありません (フォルダを動かしたら、索引を作り直します)');
    return index.symbols;
  } finally {
    index.close();
  }
}
