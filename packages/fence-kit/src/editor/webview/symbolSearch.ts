/**
 * 部品の一覧の検索欄で、KiCad の公式の記号も探す。**索引はホストが持つ** — ここは訊いて、来た答えを一覧の下に出すだけ。
 *
 * 出すのは、ホストが探せると名乗り (`panelHtml` の `findsSymbols`)、いまのフェンスのパレットに
 * 置き場 (`.cf-symbols`) があるときだけ。基板のフェンスには置き場が無い。
 */

export type SymbolHit = { readonly ref: string; readonly about: string };
export type SymbolsFound = { readonly kind: 'symbols'; readonly query: string; readonly said: string; readonly hits: readonly SymbolHit[] };

/** 打つ手が止まるまで待つ時間 (ms) と、訊き始める字数。1 字では当たりすぎて選べない。 */
const REST = 250;
const SHORTEST = 2;
const PLACEHOLDER = '種類・略記・名前・KiCad の記号で探す';

const query = <T extends HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const list = (): HTMLElement | null =>
  (query('.cf-chrome-palette')?.dataset.symbols === '1' ? query('.cf-symbols') : null);

function show(said: string, hits: readonly SymbolHit[]): void {
  const box = list();
  const line = query('.cf-symbols-said');
  if (box === null || line === null) return;
  line.textContent = said;
  line.hidden = said === '';
  box.hidden = hits.length === 0;
  // 外から来た字なので、markup にせず字として置く。
  box.replaceChildren(...hits.map(({ ref, about }) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cf-pick';
    button.dataset.symbol = ref;
    button.dataset.type = `kicad ${ref}`;
    button.title = `${ref}\n${about}`;
    const name = document.createElement('strong');
    name.textContent = ref;
    const note = document.createElement('span');
    note.textContent = about;
    button.append(name, note);
    row.append(button);
    return row;
  }));
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** 最後に訊いた言葉。**遅れて来た前の答えを出さない。** */
let asked = '';

/** 検索欄の字が変わった。 */
export function askSymbols(text: string, post: (message: { readonly kind: string; readonly text: string }) => void): void {
  if (list() === null) return;
  clearTimeout(timer);
  asked = text.trim();
  if (asked.length < SHORTEST) {
    show('', []);
    return;
  }
  const wanted = asked;
  timer = setTimeout(() => post({ kind: 'findSymbols', text: wanted }), REST);
}

export function showSymbols(found: SymbolsFound): void {
  if (found.query === asked) show(found.said, found.hits);
}

/** パレットを組み直したあと。探せるときだけ、欄の案内に KiCad を足す。 */
export function readySymbols(): void {
  const box = query<HTMLInputElement>('.cf-search');
  if (list() !== null && box !== null) box.placeholder = PLACEHOLDER;
}
