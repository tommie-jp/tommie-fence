import { outputStem, writeKicadSchematic } from 'circuit-fence/src/core';
import { els } from './els.ts';
import { download } from './files.ts';
import { kicadCards } from './kicadSymbols.ts';
import { note, say, warn } from './log.ts';
import { ws } from './workspace.ts';

/** いまの回路図を KiCad の回路図 (`.kicad_sch`) で落とす釦 (52 の docs/215 の段 7)。**回路図を見ているときだけ出す。** */

export function syncKicadOut(): void {
  els.kicadOut.hidden = ws.current()?.kind !== 'circuit';
}

function send(): void {
  const fence = ws.current();
  if (fence === null || fence.kind !== 'circuit') return;
  const circuits = ws.fences.filter(({ kind }) => kind === 'circuit');
  const stem = outputStem(ws.doc.name.replace(/\.(?:md|markdown)$/i, ''), circuits.findIndex(({ line }) => line === fence.line), circuits.length);
  const cards = kicadCards();
  const { text, errors, notices } = writeKicadSchematic(fence.source, { project: stem, ...(cards === undefined ? {} : { cards }) });
  if (text === null) {
    warn(`KiCad の回路図にできませんでした: ${errors.map(({ message }) => message).join('、')}`);
    return;
  }
  download(new File([text], `${stem}.kicad_sch`, { type: 'text/plain' }));
  for (const { message } of notices) note(message);
  say(`${stem}.kicad_sch をダウンロードに入れました${notices.length > 0 ? ` (お知らせ ${notices.length} 件はログに)` : ''}`);
}

export function listenKicadOut(): void {
  els.kicadOut.addEventListener('click', send);
}
