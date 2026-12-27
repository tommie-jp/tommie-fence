import { KICAD, kicadNaming } from '../kicadPart.ts';

/**
 * マップで置く種類の綴り `kicad ライブラリ/記号`。**殻は種類を 1 つの字で運ぶ**ので、記号の参照もそこに載せる。
 * 影の試し当て・回転・「もう 1 つ置く」が、ほかの部品と同じ道を通る。
 */

/** 綴りの中の参照。`kicad` だけ、またはほかの種類なら null。 */
export const kicadRefOf = (type: string): string | null => (type.startsWith(`${KICAD} `) ? type.slice(KICAD.length + 1) : null);

/** 空いている番号の ID。ユニットに分かれた記号は 1 つ目のユニット (`U1A`)。**読めない行の名前も使用中に数える。** */
export function kicadIdFor(source: string, { prefix, units }: { readonly prefix: string; readonly units: number }): string {
  const used = new Set([...source.matchAll(new RegExp(`(?:^|[\\s{,])${prefix}(\\d+)[A-Z]*:`, 'gm'))].map((found) => Number(found[1])));
  let number = 1;
  while (used.has(number)) number += 1;
  return `${prefix}${number}${units > 1 ? 'A' : ''}`;
}

/** 記号の参照から ID を決める。記号が無ければ null。 */
export function nextKicadId(source: string, ref: string): string | null {
  const naming = kicadNaming(ref);
  return naming === null ? null : kicadIdFor(source, naming);
}
