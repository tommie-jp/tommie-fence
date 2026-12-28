import { existsSync } from 'node:fs';
import { EMPTY_CARD_TABLE } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { kicadRefsIn } from 'part-index';
import { NO_INDEX, openIndex, takeFromIndex } from 'part-index/node';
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
  readonly drawn: (refs: string) => string;
};

const KEEP = '文書に残すなら .tommie-fence/kicad/ に写します';
const HOW = 'VS Code の命令「KiCad の記号を探して挿入」か、part-card vendor-kicad';
/** 名前が無いときの次の手。古い名前 (`Device/CP`) で書かれた回路図は多い。 */
const LOOK_AGAIN = 'fence_parts で探し直します (KiCad の版が上がって、名前が変わった記号かもしれません)';

const LOCAL: Words = {
  none: WITHOUT_INDEX,
  failed: (why) => why,
  untaken: (ref, why) => `${ref}: ${why}`,
  absent: (ref, why) => `お知らせ: ${ref} は、この機械の KiCad のライブラリから引けません (${why})。${LOOK_AGAIN}`,
  drawn: (refs) => `お知らせ: ${refs} は、この機械の KiCad のライブラリから読みました。${KEEP} (写さないと、VS Code のプレビューやほかの機械では描けません): ${HOW}`,
};

const SERVER: Words = {
  none: KICAD_UNSEARCHED.broken,
  failed: () => KICAD_UNSEARCHED.broken,
  untaken: (ref) => `${ref}: このサーバーのライブラリから読めませんでした`,
  absent: (ref) => `お知らせ: ${ref} は、このサーバーに置いた KiCad の公式ライブラリに無い名前です (手元に写しても描けません)。${LOOK_AGAIN}`,
  drawn: (refs) => `お知らせ: ${refs} は、このサーバーに置いた KiCad の公式ライブラリから読みました。${KEEP} (写さないと、VS Code のプレビューや CLI では描けません): ${HOW}`,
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
      const wanted = kicadRefsIn(text).filter((ref) => !Object.hasOwn(cards?.kicad ?? {}, ref));
      const same = { cards, notes: [] };
      if (wanted.length === 0) return same;
      return withIndex<ReturnType<KicadLibrary['fill']>>({ cards, notes: [undrawnNote(wanted, words.none)] }, (why) => ({ cards, notes: [words.failed(why)] }), (index) => {
        // 索引に無い名前も取り出してみる。索引に載らないのは、描けない記号 (ピンの無い物など) と、ライブラリに無い名前の 2 通りで、
        // 前の物は字を渡せばコアが「読めません」とわけを言う (渡さないと「手元に写すと描けます」と、できない事を勧める)。
        const refs = wanted.slice(0, LIMITS.kicadSymbols);
        const symbols: Record<string, KicadSymbolText> = {};
        const notes: string[] = [];
        const drawn: string[] = [];
        takeFromIndex(index, refs).forEach((taken, at) => {
          const ref = refs[at] ?? '';
          const isIndexed = index.has(ref);
          if (!taken.ok) {
            notes.push((isIndexed ? words.untaken : words.absent)(ref, taken.error));
            return;
          }
          if (isIndexed) drawn.push(`${taken.library}/${taken.name}`);
          for (const file of taken.files) symbols[`${taken.library}/${file.name}`] = { text: file.text };
        });
        if (drawn.length > 0) notes.push(words.drawn(drawn.join('・')));
        const base = cards ?? EMPTY_CARD_TABLE;
        return { cards: { ...base, kicad: { ...symbols, ...base.kicad } }, notes };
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
