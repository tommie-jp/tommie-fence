import { addSymbol, applyAdded } from 'circuit-fence/src/core/edit/addSymbol.ts';
import type { SearchHit } from 'part-index';
import type { WebIndex } from 'part-index/web';
import { listenDialog, openDialog } from './dialog.ts';
import { els } from './els.ts';
import { bringSymbols, fetchGzip, kicadCards } from './kicadSymbols.ts';
import { reason, say, warn } from './log.ts';
import { changed, ws } from './workspace.ts';

/**
 * KiCad の公式の記号を言葉から探して、回路図に足す窓 (52 の docs/197 の段 C5)。
 * 索引 (6 MB) と SQLite (WASM) は、**この窓を初めて開いたときだけ**取る。描く経路には入らない。
 */

const SHOWN = 50;

let index: WebIndex | null = null;
let coming: Promise<void> | null = null;

async function load(): Promise<void> {
  const [{ default: init }, { openWebIndex }, bytes] = await Promise.all([
    import('@sqlite.org/sqlite-wasm'), import('part-index/web'), fetchGzip('kicad/index.sqlite.gz'),
  ]);
  // 束ねると WASM の隣が分からなくなるので、置き場を名指しする。
  const start = init as unknown as (options: { readonly locateFile: (name: string) => string }) => ReturnType<typeof init>;
  index = openWebIndex(await start({ locateFile: (name) => new URL(name, document.baseURI).href }), bytes);
}

function hitRow(hit: SearchHit): HTMLLIElement {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  const name = document.createElement('strong');
  name.textContent = hit.ref;
  const about = document.createElement('span');
  about.textContent = `${hit.bundled ? '内蔵・' : ''}ピン ${hit.pins} 本${hit.units > 1 ? `・${hit.units} ユニット` : ''} — ${hit.description}`;
  button.append(name, about);
  button.addEventListener('click', () => { void add(hit); });
  row.append(button);
  return row;
}

function showHits(): void {
  if (index === null) return;
  const query = els.kicadQuery.value.trim();
  const found = query === '' ? `記号 ${index.symbols} 個から探せます` : index.search(query, { limit: SHOWN });
  els.kicadHits.replaceChildren(...(typeof found === 'string' ? [] : found.hits.map(hitRow)));
  els.kicadSaid.textContent = typeof found === 'string' ? found
    : found.total === 0 ? '当たる記号がありません'
      : `${found.total} 個${found.total > found.hits.length ? ` (先頭の ${found.hits.length} 個。言葉を足すと絞れます)` : ''}。押すと回路図に足します`;
}

/** 記号をいまの回路図に足す。いまが回路図でなければ、文書の終わりにフェンスを 1 本作る。 */
async function add(hit: SearchHit): Promise<void> {
  try {
    if (!hit.bundled) await bringSymbols(`kicad ${hit.ref}`);
    const text = ws.text();
    const fence = ws.current();
    const inside = fence !== null && fence.kind === 'circuit';
    // `fence.line` は本文の 1 行目 (0 始まり) = 開き記号の行 (1 始まり)。
    const line = inside ? fence.line : text.split('\n').length;
    const added = addSymbol(text, line, hit, kicadCards());
    if (added.kind === 'problem') {
      els.kicadSaid.textContent = added.message;
      return;
    }
    ws.setText(applyAdded(text, line, added));
    if (!inside) ws.select(ws.fences.length - 1);
    els.kicadBox.close();
    changed('text');
    say(`${added.id} (${hit.ref}) を足しました`);
  } catch (error) {
    warn(`記号を足せませんでした: ${reason(error)}`);
  }
}

async function open(): Promise<void> {
  openDialog(els.kicadBox, els.kicad);
  if (index === null) {
    els.kicadSaid.textContent = '索引を取っています (約 6 MB)…';
    coming ??= load();
    try {
      await coming;
    } catch (error) {
      // 次に開いたときに取り直せるように、しくじりは覚えない。
      coming = null;
      els.kicadSaid.textContent = `この頁では KiCad の記号を探せません (${reason(error)})`;
      return;
    }
  }
  showHits();
}

export function listenKicad(): void {
  els.kicad.addEventListener('click', () => { void open(); });
  els.kicadQuery.addEventListener('input', showHits);
  listenDialog(els.kicadBox, els.kicad);
}
