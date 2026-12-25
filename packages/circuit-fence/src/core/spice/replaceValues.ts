import { fenceError, safeToken } from '../errors.ts';
import { isKicadPart, kicadValueType } from '../kicadValue.ts';
import { normalizeNewlines } from '../newlines.ts';
import { ORIENTATIONS } from '../parser/compact.ts';
import { spellWord } from '../parser/words.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { FenceError, PartSpec } from '../types.ts';
import { lookupPartType } from '../parts.ts';
import { valueKeyOf } from './sources.ts';
import { readScaled } from '../values.ts';

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 本文での値の字。引用符で囲んで書いてあることがあり、中の空白の数は問わない。 */
const writtenValue = (value: string): string => {
  const text = value.split(' ').map(escaped).join('\\s+');
  return `(?:"\\s*${text}\\s*"|${text})`;
};

/** 参照と値の間に入る向きの語。 */
const TURNS = `(?:\\s+(?:${ORIENTATIONS.map(escaped).join('|')}))*`;

/** 差し替える値の持ち方。KiCad の記号では、値は参照 (`ref`) の後ろに書く。差し替えられない部品は null。 */
function holderOf(part: PartSpec): { readonly type: string; readonly value: string | null; readonly ref: string | null } | null {
  if (part.kind === 'two-terminal') return { type: part.type, value: part.value, ref: null };
  if (!isKicadPart(part)) return null;
  const type = kicadValueType(part);
  return type === null || lookupPartType(type)?.kind !== 'two-terminal' ? null : { type, value: part.kicadValue ?? null, ref: part.value };
}

/**
 * 部品の値を差し替えたフェンスを返す (値を振る計算と、選んだ値の回路図が使う)。
 * **本文の値の字だけを書き替える**ので、図もネットリストも同じ本文から作られ、食い違わない。
 * 差し替えられるのは、数の値を持つ 2 端子の部品だけ。書き替えた後に読み直して、その値で読めたことを確かめる。
 */
export function replaceValues(
  fence: string,
  values: Readonly<Record<string, string>>,
): { readonly source: string; readonly errors: readonly FenceError[] } {
  let source = normalizeNewlines(fence);
  const first = parseFence(source);
  // 読めない行があると、あるはずの部品が見つからない。そちらを先に言う。
  if (first.errors.length > 0) return { source, errors: first.errors };
  const errors: FenceError[] = [];
  for (const [id, value] of Object.entries(values)) {
    const part = parseFence(source).doc.parts.find((candidate) => candidate.id === id);
    const held = part === undefined ? null : holderOf(part);
    if (part === undefined || held === null) {
      errors.push(fenceError(`${safeToken(id)}: 値を差し替えられる 2 端子の部品ではありません`, part?.line ?? null, null, id));
      continue;
    }
    const key = valueKeyOf(held.type);
    if (first.doc.spice?.parts.get(id)?.numbers[key] !== undefined) {
      errors.push(fenceError(`${id}: spice: の ${key}= が値を決めているので、差し替えても効きません (図の値に数を書いて、${key}= を消します)`, part.line, null, id));
      continue;
    }
    if (first.doc.spice?.parts.get(id)?.pwl !== undefined) {
      errors.push(fenceError(`${id}: spice: の pwl= が波形を決めているので、値を差し替えても効きません`, part.line, null, id));
      continue;
    }
    if (readScaled(held.type, value) === null) {
      errors.push(fenceError(`${id}: 値 ${safeToken(value)} を ${held.type} の値として読めません`, part.line, null, value));
      continue;
    }
    const lines = source.split('\n');
    const index = part.line - 1;
    // KiCad の記号では、番地と参照の間にも、参照と値の間にも、向きの語が入ることがある。
    const head = [part.written, ...part.spelling].map(escaped).join('\\s+') + (held.ref === null ? '' : `(?:\\s+\\S+)*?\\s+${escaped(held.ref)}${held.value === null ? '' : TURNS}`);
    // 前後の字 (引用符・注記・フロー形式の括弧) には触らない。
    const shape = new RegExp(`(\\b${escaped(id)}["']?\\s*:\\s*["']?${head})${held.value === null ? '' : `\\s+${writtenValue(held.value)}`}(?=$|[\\s"',}])`);
    lines[index] = (lines[index] ?? '').replace(shape, (_, kept: string) => `${kept} ${spellWord(value)}`);
    const next = lines.join('\n');
    const reread = parseFence(next).doc.parts.find((candidate) => candidate.id === id);
    if (reread === undefined || holderOf(reread)?.value !== value) {
      errors.push(fenceError(`${id}: この行の書き方では値を差し替えられません (1 行の形で書きます)`, part.line));
      continue;
    }
    source = next;
  }
  return { source, errors };
}
