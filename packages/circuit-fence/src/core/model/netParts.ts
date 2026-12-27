import type { NetPart } from 'fence-kit';
import { partTypeOf, pinRefName } from '../parts.ts';
import type { PartSpec } from '../types.ts';

/**
 * `nets:` と突き合わせるための、部品とピンの一覧 (fence-kit の `netProblems`)。`ref` は `computeNets` が出す綴りと同じにする。
 * 電源・GND・端子の記号は、ピンの名前を付けずに ID だけで指す (`G1`)。
 */
export function netPartsOf(parts: readonly PartSpec[]): readonly NetPart[] {
  return parts.map((part) => {
    if (part.kind === 'one-terminal') return { id: part.id, type: part.type, isMark: true, pins: [{ ref: part.id, names: [] }] };
    const type = partTypeOf(part);
    const names = new Map<string, string[]>();
    for (const [name, anchor] of Object.entries(type?.pins ?? {})) {
      const ref = `${part.id}.${pinRefName(type, anchor)}`;
      names.set(ref, [...(names.get(ref) ?? [ref.slice(part.id.length + 1)]), name]);
    }
    const ends = part.kind === 'two-terminal' ? ['1', '2'].map((end) => ({ ref: `${part.id}.${end}`, names: [end] })) : [];
    return { id: part.id, type: part.type, isMark: false, pins: [...ends, ...[...names].map(([ref, one]) => ({ ref, names: one }))] };
  });
}
