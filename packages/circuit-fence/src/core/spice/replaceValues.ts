import { fenceError, safeToken } from '../errors.ts';
import { KICAD } from '../kicadPart.ts';
import { normalizeNewlines } from '../newlines.ts';
import { parseFence } from '../parser/parseFence.ts';
import type { FenceError } from '../types.ts';
import { valueKeyOf } from './deck.ts';
import { readScaled } from '../values.ts';

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
    if (part === undefined || part.kind !== 'two-terminal') {
      const hint = part?.type === KICAD ? ' (KiCad の記号には値の欄が無いので、spice: の r= などを書き替えます)' : '';
      errors.push(fenceError(`${safeToken(id)}: 値を差し替えられる 2 端子の部品ではありません${hint}`, part?.line ?? null, null, id));
      continue;
    }
    const key = valueKeyOf(part.type);
    if (first.doc.spice?.parts.get(id)?.numbers[key] !== undefined) {
      errors.push(fenceError(`${id}: spice: の ${key}= が値を決めているので、差し替えても効きません (図の値に数を書いて、${key}= を消します)`, part.line, null, id));
      continue;
    }
    if (readScaled(part.type, value) === null) {
      errors.push(fenceError(`${id}: 値 ${safeToken(value)} を ${part.type} の値として読めません`, part.line, null, value));
      continue;
    }
    const lines = source.split('\n');
    const index = part.line - 1;
    const head = [part.written, ...part.spelling].map(escaped).join('\\s+');
    // 前後の字 (引用符・注記・フロー形式の括弧) には触らない。
    const shape = new RegExp(`(\\b${escaped(id)}["']?\\s*:\\s*["']?${head})${part.value === null ? '' : `\\s+${escaped(part.value)}`}(?=$|[\\s"',}])`);
    lines[index] = (lines[index] ?? '').replace(shape, (_, kept: string) => `${kept} ${value}`);
    const next = lines.join('\n');
    const reread = parseFence(next).doc.parts.find((candidate) => candidate.id === id);
    if (reread?.kind !== 'two-terminal' || reread.value !== value) {
      errors.push(fenceError(`${id}: この行の書き方では値を差し替えられません (1 行の形で書きます)`, part.line));
      continue;
    }
    source = next;
  }
  return { source, errors };
}
