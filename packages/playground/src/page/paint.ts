import { missingNote, sourceOf } from '../data.ts';
import { render } from '../fences.ts';
import type { NetRow, Output } from '../fences.ts';
import type { DocFence } from '../document.ts';
import { attached } from './data.ts';
import { els } from './els.ts';
import { showFigure } from './layers.ts';
import { kicadCards } from './kicadSymbols.ts';

/**
 * Markdown の窓の右側 — いまのフェンス 1 本の**公開する図**と、
 * ネットリスト・読めなかった行。**文書の状態は持たない** (何を描くかは呼ぶ側が渡す)。
 */

/** フェンスの無い文書に出す断り。 */
const NO_FENCE = 'この文書に circuit / breadboard / perfboard / copper / vna / scope / spectrum / graph / logic のフェンスがありません';

/** 図の上に出す一言。null で消す。 */
function showNote(text: string | null): void {
  els.note.hidden = text === null;
  els.note.textContent = text ?? '';
}

/** ネットリストを表にする。**中身は生のデータ**なので textContent で入れる。 */
export function paintNetlist(netlist: readonly NetRow[]): void {
  els.netlist.replaceChildren();
  if (netlist.length === 0) return;

  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = 'ネットリスト (図から導いたもの)';
  table.append(caption);

  for (const net of netlist) {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = net.name;
    const refs = document.createElement('td');
    refs.textContent = net.refs.join(', ');
    row.append(name, refs);
    table.append(row);
  }
  els.netlist.append(table);
}

/**
 * vna の読み値。**ネットリストの場所に出す** (vna にネットリストは無い)。
 * 中身は生の字なので textContent で入れる。表は等幅で桁を揃えてある。
 */
export function paintReadings(lines: readonly string[]): void {
  if (lines.length === 0) return;
  const pre = document.createElement('pre');
  pre.className = 'readings';
  pre.textContent = lines.join('\n');
  els.netlist.append(pre);
}

/** 描くものが無いとき (フェンスの無い文書) の姿。`missing` はその断り。 */
function paintEmpty(missing: string | null): void {
  showFigure('');
  paintNetlist([]);
  els.messages.hidden = true;
  showNote(missing);
}

/** いまのフェンスを、頁が持つ添付と KiCad の記号で描く。窓に出す図と、コピーする図で同じ物を使う。 */
export const outputOf = (fence: DocFence): Output => render(fence.kind, fence.source, sourceOf(attached()), kicadCards());

type PaintOptions = {
  /** Markdown の窓が開いているか。**閉じているあいだは描かない。** */
  readonly open: boolean;
  /** 文書を開いているか。開いていて 1 本も無いときだけ断る (何も無い頁では黙る)。 */
  readonly hasDoc: boolean;
};

/**
 * **いまのフェンス 1 本**を描く。文書の他の行は図に出ない。
 *
 * **Markdown の窓が閉じているあいだは図を描かない** (52 の docs/48)。
 * 図の役はマップがしている。
 */
export function paintFence(fence: DocFence | null, { open, hasDoc }: PaintOptions): void {
  if (!open) return;
  if (fence === null) {
    paintEmpty(hasDoc ? NO_FENCE : null);
    return;
  }

  const output = outputOf(fence);
  // `data:` の名前を添えていなければ、頁の釦を案内する (コアの断りは頁の釦を知らない)。
  const missing = missingNote(fence.source, attached());

  // SVG は各コアが**それ自体で完結した形**で返し、フェンスから来た字は
  // 組む前にエスケープしてある (拡張のプレビューも同じものを貼っている)。
  showFigure(output.svg);
  showNote(null);

  paintNetlist(output.netlist);
  paintReadings(output.readings);
  const messages = missing === null ? output.messages : [...output.messages, missing];
  els.messages.hidden = messages.length === 0;
  els.messages.textContent = messages.join('\n\n');
}
