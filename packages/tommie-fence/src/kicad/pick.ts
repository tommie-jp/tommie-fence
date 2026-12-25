import { extractCircuitFences, outputStem } from 'circuit-fence/src/core';

/** 書き出すフェンスと、その書き出し先の名前。`line` はフェンスの開き記号の行 (1 始まり)。 */
export type Picked = { readonly source: string; readonly line: number; readonly stem: string };

/**
 * KiCad へ書き出す回路図。**カーソル (0 始まりの行) のある回路図**で、外にあるときは、文書に回路図が 1 枚だけならそれ。
 * 決められなければ null。名前の付け方は CLI の `to-kicad` と同じ。
 */
export function circuitAt(text: string, cursor: number, name: string): Picked | null {
  const fences = extractCircuitFences(text);
  const inside = fences.findIndex(({ line, source }) => {
    const body = source === '' ? 0 : source.replace(/\n$/, '').split('\n').length;
    return cursor >= line - 1 && cursor <= line + body;
  });
  const index = inside === -1 && fences.length === 1 ? 0 : inside;
  const fence = fences[index];
  return fence === undefined ? null : { source: fence.source, line: fence.line, stem: outputStem(name, index, fences.length) };
}
