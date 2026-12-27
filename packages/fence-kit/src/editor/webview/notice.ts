/**
 * 宿主のお知らせを帯へ足す。**読めなかった行と同じ見た目**にして、
 * 同じ所を見れば済むようにする (52 の docs/46)。
 *
 * **字は組まずに置く** (`textContent`) — 外から来た字なので、印を混ぜられても
 * 中身として出す。畳んであれば開く (出しても見えないと意味がない)。
 */
export function showNotice(text: string, bad: boolean): void {
  const band = document.querySelector('.cf-band');
  if (!band) return;
  const row = document.createElement('p');
  row.className = bad ? 'cf-issue cf-error' : 'cf-issue cf-notice';
  row.textContent = text;
  band.prepend(row);
  const box = band.closest('details');
  if (box instanceof HTMLDetailsElement) box.open = true;
}
