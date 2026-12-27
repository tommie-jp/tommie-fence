import { listenDialog, openDialog } from './dialog.ts';
import { els } from './els.ts';

/** 開発中の札を押すと、お詫びの看板を出す。札は言語ごとに 1 つずつある (`labels.ts`)。 */
export function listenSign(): void {
  for (const badge of [els.devJa, els.devEn]) {
    badge.addEventListener('click', () => { openDialog(els.signBox, badge); });
    listenDialog(els.signBox, badge);
  }
}
