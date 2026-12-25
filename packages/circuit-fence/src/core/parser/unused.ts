import { isScalar, isSeq } from 'yaml';
import type { Node, Pair } from 'yaml';
import { fenceError } from '../errors.ts';
import { LIMITS } from '../limits.ts';
import type { FenceError } from '../types.ts';

/** `unused:` の 1 項目。ピンが部品にあるかは、部品を読み終えてから見る (`model/circuit.ts`)。 */
export type UnusedSpec = { readonly part: string; readonly pin: string; readonly line: number };

type LineOf = (node: Node | Pair | null | undefined) => number | null;

/**
 * `unused:` — **意図して使わないピン**の並び (`[U1.5, U1.7]`。綴りはユニバーサル基板の図と同じ)。
 * 図には何も描かず、検査が「どこにもつながっていない」と言わなくなるだけ。
 */
export function readUnused(node: unknown, line: number | null, errors: FenceError[], lineOf: LineOf): readonly UnusedSpec[] {
  if (!isSeq(node)) {
    errors.push(fenceError('unused は `[U1.5, U1.7]` か「- U1.5」を並べたリストで書きます', line));
    return [];
  }
  const found = new Map<string, UnusedSpec>();
  for (const item of node.items) {
    const at = lineOf(item as Node) ?? line ?? 1;
    const text = isScalar(item) && typeof item.value === 'string' ? item.value : null;
    const [, part, pin] = /^([^.\s]+)\.(\S+)$/.exec(text ?? '') ?? [];
    if (part === undefined || pin === undefined) {
      errors.push(fenceError('unused は「部品 ID.ピンの名前」で書きます (例: U1.5)', at, null, text ?? undefined));
      continue;
    }
    if (found.size >= LIMITS.unused) {
      errors.push(fenceError(`unused は ${LIMITS.unused} 本までです。ここから先は読んでいません`, at));
      break;
    }
    if (!found.has(`${part}.${pin}`)) found.set(`${part}.${pin}`, { part, pin, line: at });
  }
  return [...found.values()];
}
