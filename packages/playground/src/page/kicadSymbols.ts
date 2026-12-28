import { EMPTY_CARD_TABLE, isSafeKicadName, kicadParentOf } from 'fence-kit';
import type { CardTable, KicadSymbolText } from 'fence-kit';
import { kicadRefsIn } from 'part-index';
import { note } from './log.ts';

/**
 * 図が使う KiCad の記号を、頁の置き場 (`kicad/<ライブラリ>.json.gz`) から取って来る (52 の docs/197 の段 C5)。
 * **頁と同じ出所だけ。** 取るのは図に出てきたライブラリだけで、1 度取ったら頁を閉じるまで持つ。
 */

type Symbols = Readonly<Record<string, KicadSymbolText>>;
/** 頁の置き場から取って来た記号。文書を替えても持ち続ける。 */
let fetched: Symbols = {};
/** 開いた `.kicad_sch` の中にあった記号。**その文書だけの物** — 同じ名前でも、別の図面では形が違う。 */
let own: Symbols = {};
let table: CardTable | undefined;

function setTable(): void {
  const kicad = { ...fetched, ...own };
  table = Object.keys(kicad).length === 0 ? undefined : { ...EMPTY_CARD_TABLE, kicad };
}

/** 図を描くときに渡す表。記号が無ければ undefined。 */
export const kicadCards = (): CardTable | undefined => table;

/** 文書を開くとき。前の図面の記号は捨てる。 */
export function keepSheetSymbols(symbols: Symbols): void {
  own = symbols;
  setTable();
}

/** gzip を解いて読む。置き場は中身をそのまま返す (Content-Encoding を付けない)。 */
export async function fetchGzip(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok || response.body === null) throw new Error(`${path} がありません (HTTP ${response.status})`);
  return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

type Pack = Readonly<Record<string, string>>;
/** 取りに行ったライブラリ。取れなかった物も覚え、打つたびに取りに行かない。 */
const packs = new Map<string, Promise<Pack | null>>();

function packOf(library: string): Promise<Pack | null> {
  const known = packs.get(library);
  if (known !== undefined) return known;
  const coming = fetchGzip(`kicad/${encodeURIComponent(library)}.json.gz`)
    .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as Pack)
    .catch(() => {
      note(`KiCad のライブラリ ${library} を取れませんでした`);
      return null;
    });
  packs.set(library, coming);
  return coming;
}

/** 記号と、`extends` の親の字。 */
function withParents(library: string, name: string, pack: Pack): Symbols {
  const found: Record<string, KicadSymbolText> = {};
  for (let wanted: string | undefined = name; wanted !== undefined && found[`${library}/${wanted}`] === undefined;) {
    const text: string | undefined = Object.hasOwn(pack, wanted) ? pack[wanted] : undefined;
    if (text === undefined) break;
    found[`${library}/${wanted}`] = { text, from: 'library' };
    wanted = kicadParentOf(text);
  }
  return found;
}

/** 本文が使う記号をそろえる。新しく来た記号があれば true (描き直す)。 */
export async function bringSymbols(text: string): Promise<boolean> {
  const have = (): Symbols => table?.kicad ?? {};
  let came = false;
  for (const ref of kicadRefsIn(text)) {
    const [library = '', name = ''] = ref.split('/');
    if (Object.hasOwn(have(), ref) || !isSafeKicadName(library)) continue;
    const pack = await packOf(library);
    if (pack === null || Object.hasOwn(have(), ref)) continue;
    const found = withParents(library, name, pack);
    if (Object.keys(found).length === 0) continue;
    fetched = { ...fetched, ...found };
    setTable();
    came = true;
  }
  return came;
}
