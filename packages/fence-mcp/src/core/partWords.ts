import type { CardTable } from 'fence-kit';
import type { PolarPart } from './pinLevels.ts';

/** 記号の説明 (`(property "Description" "…")`)。 */
const DESCRIPTION = /\(property\s+"Description"\s+"([^"]*)"/;

/**
 * フェンスの字に、**使っている手元の部品の働き** (部品カードの `role:` と KiCad の記号の説明) を足した物。
 * 負の電圧を作る IC かどうかは、手元の型番とピンの名前だけでは分からない。
 */
export function wordsOf(source: string, cards?: CardTable): string {
  if (cards === undefined) return source;
  const upper = source.toUpperCase();
  const roles = [...cards.pinouts, ...cards.discretes, ...cards.modules]
    .filter(({ models }) => models.some((model) => upper.includes(model.toUpperCase())))
    .map(({ role }) => role);
  const drawn = Object.entries(cards.kicad ?? {}).filter(([ref]) => source.includes(ref)).map(([, { text }]) => DESCRIPTION.exec(text)?.[1] ?? '');
  return [source, ...roles, ...drawn].join('\n');
}

/** 部品 1 つの字。1 行の形 (`D1: led …`) と、下の行に欄の並ぶ形の両方。 */
function blockOf(lines: readonly string[], id: string): string {
  const start = lines.findIndex((line) => line.trimStart().startsWith(`${id}:`));
  if (start < 0) return '';
  const depthOf = (line: string): number => line.length - line.trimStart().length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim() !== '' && depthOf(line) <= depthOf(lines[start]!));
  return [lines[start]!, ...(end < 0 ? rest : rest.slice(0, end))].join('\n');
}

const COLOR = /\b(red|green|blue|yellow|white|orange|amber|pink|purple|violet)\b|[赤緑青黄白橙紫]/i;

/** LED の色。書いていなければ undefined。 */
export const colorIn = (source: string, id: string): string | undefined => COLOR.exec(blockOf(source.split('\n'), id).replaceAll(/\s#.*$/gm, ''))?.[0].toLowerCase();

const AMMETER = /電流計|ammeter/i;
const METER = /電圧計|テスタ|マルチメータ|検流計|voltmeter|multimeter|\bDMM\b/i;

/** 機器の箱で描いた計器は、`+` と `-` があっても電源ではない。種類を、回路図の計器の記号とそろえる。 */
export function withMeters(parts: readonly PolarPart[], ids: readonly string[], source: string): readonly PolarPart[] {
  if (!AMMETER.test(source) && !METER.test(source)) return parts;
  const lines = source.split('\n');
  const known = new Set(parts.map(({ id }) => id));
  const outside = [...new Set(ids)].filter((id) => !known.has(id)).map((id): PolarPart => ({ id, type: '' }));
  return [...parts, ...outside].map((part) => {
    if (part.type !== 'device' && part.type !== '') return part;
    const words = blockOf(lines, part.id);
    return AMMETER.test(words) ? { ...part, type: 'ammeter' } : METER.test(words) ? { ...part, type: 'voltmeter' } : part;
  });
}
