import { icLayoutModels, lookupIcPinout } from '../icLayouts.ts';
import { KICAD, kicadProblem } from '../kicadPart.ts';
import { IC } from '../parts.ts';

/**
 * 型番 (値) が無いと描けない種類の、断る理由。描けるなら null。
 * 働きで並べた IC は型番で並びを引き、KiCad の記号は参照で記号を引く。
 */
export function modelProblem(type: string, id: string, value: string | null): string | null {
  if (type === IC && lookupIcPinout(value) === null) {
    return `${IC} には働きの並びのある型番を書きます (${icLayoutModels().join(' / ')})。ほかの IC は dip8 などで書きます`;
  }
  return type === KICAD ? kicadProblem(id, value) : null;
}
