import type { SearchHit } from 'part-index';
import type { WebIndex } from 'part-index/web';
import { bringSymbols, fetchGzip } from './kicadSymbols.ts';
import { reason, warn } from './log.ts';

/**
 * KiCad の記号の索引 (52 の docs/197 の段 C5)。マップの部品の検索欄が使う。
 * 索引 (6 MB) と SQLite (WASM) は、**初めて探したときだけ**取る。描く経路には入らない。
 */

const SHOWN = 50;

let index: WebIndex | null = null;
let coming: Promise<WebIndex> | null = null;

async function load(): Promise<WebIndex> {
  const [{ default: init }, { openWebIndex }, bytes] = await Promise.all([
    import('@sqlite.org/sqlite-wasm'), import('part-index/web'), fetchGzip('kicad/index.sqlite.gz'),
  ]);
  // 束ねると WASM の隣が分からなくなるので、置き場を名指しする。
  const start = init as unknown as (options: { readonly locateFile: (name: string) => string }) => ReturnType<typeof init>;
  return openWebIndex(await start({ locateFile: (name) => new URL(name, document.baseURI).href }), bytes);
}

async function openKicadIndex(): Promise<WebIndex> {
  coming ??= load();
  try {
    index = await coming;
    return index;
  } catch (error) {
    // 次に探したときに取り直せるように、しくじりは覚えない。
    coming = null;
    throw error;
  }
}

/** 記号の下に添える 1 行。 */
const aboutHit = ({ bundled, pins, units, description }: SearchHit): string =>
  `${bundled ? '内蔵・' : ''}ピン ${pins} 本${units > 1 ? `・${units} ユニット` : ''} — ${description}`;

export type SymbolAnswer = { readonly said: string; readonly hits: readonly { readonly ref: string; readonly about: string }[] };

/** マップの部品の検索欄が訊く口。索引を開いて、当たった記号を返す。 */
export const mapSymbols = {
  isReady: (): boolean => index !== null,
  find: async (query: string): Promise<SymbolAnswer> => {
    try {
      const found = (await openKicadIndex()).search(query, { limit: SHOWN });
      if (typeof found === 'string') return { said: `KiCad の記号: ${found}`, hits: [] };
      const more = found.total > found.hits.length ? ` (先頭の ${found.hits.length} 個)` : '';
      return {
        said: found.total === 0 ? 'KiCad の記号: 当たる記号がありません' : `KiCad の記号 (CC-BY-SA 4.0): ${found.total} 個${more}`,
        hits: found.hits.map((hit) => ({ ref: hit.ref, about: aboutHit(hit) })),
      };
    } catch (error) {
      return { said: `KiCad の記号を探せません (${reason(error)})`, hits: [] };
    }
  },
  /** 選んだ記号の形を取って来る。取れなければ false。 */
  take: async (ref: string): Promise<boolean> => {
    try {
      await bringSymbols(`kicad ${ref}`);
      return true;
    } catch (error) {
      warn(`記号 ${ref} を取れませんでした: ${reason(error)}`);
      return false;
    }
  },
};
