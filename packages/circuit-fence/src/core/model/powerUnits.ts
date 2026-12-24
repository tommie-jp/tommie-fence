import { inKicadUnit, kicadUnitId, kicadUnitLetters } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { FenceError, MultiTerminalPart } from '../types.ts';
import type { Circuit } from './circuit.ts';

/**
 * **描き忘れた電源のユニット。** KiCad の記号は、オペアンプや 74 シリーズの電源のピンを最後のユニットに分けている。
 * 使う回路のユニットだけを描くと、電源のピンが図のどこにも出てこない — 出てこないピンは「つながっていない」とも言えないので、ここで言う。
 *
 * - 描いていない**回路**のユニットは言わない (4 個のうち 1 個だけ使うのは普通)。電源のピン (`power_in`) を持つユニットだけ
 * - `isGiven` は、電源を省いたと書き手が示している部品 (`spice:` の `vp=` `vn=`)。ほかの理由で省くなら `expect:` で承知する
 */
export function missingPowerUnits(circuit: Circuit, isGiven: (id: string) => boolean): readonly FenceError[] {
  const drawn = circuit.parts.filter((part): part is MultiTerminalPart => part.kind === 'multi-terminal' && part.type === KICAD);
  const chips = new Map<string, readonly MultiTerminalPart[]>();
  for (const part of drawn) {
    const key = `${baseOf(part.id)} ${part.value}`;
    chips.set(key, [...(chips.get(key) ?? []), part]);
  }
  return [...chips.values()].flatMap((units) => {
    const [first] = units;
    const symbol = first === undefined ? undefined : kicadUnitOf(first.id, first.value)?.symbol;
    if (first === undefined || symbol === undefined || symbol.units === 1 || units.some(({ id }) => isGiven(id))) return [];
    const base = baseOf(first.id);
    const seen = new Set(units.map(({ id }) => id));
    const missing = Array.from({ length: symbol.units }, (_, index) => index + 1)
      .map((unit) => ({ id: `${base}${kicadUnitLetters(unit)}`, pins: inKicadUnit(symbol.pins, unit) }))
      .filter(({ id, pins }) => !seen.has(id) && pins.some(isPower));
    if (missing.length === 0) return [];
    const names = [...new Set(missing.flatMap(({ id }) => (kicadUnitOf(id, first.value)?.pins ?? []).filter(({ pin }) => isPower(pin)).map(nameOf)))];
    const shown = names.length > MAX_SHOWN ? `${names.slice(0, MAX_SHOWN).join('、')} ほか ${names.length - MAX_SHOWN} 本` : names.join('、');
    return [fenceError(
      `${safeToken(base)} の電源のピン (${shown}) が図にありません。${missing.map(({ id }) => id).join('・')} も描いて電源につなぎます (値は同じ ${safeToken(first.value ?? '')})`,
      first.line,
    )];
  });
}

/** 1 件に並べるピンの数の上限。 */
const MAX_SHOWN = 4;
/** ユニットの字を除いた名前 (`U1AA` → `U1`)。 */
const baseOf = (id: string): string => kicadUnitId(id)?.base ?? id;

const isPower = ({ electrical }: { readonly electrical: string }): boolean => electrical === 'power_in';
/** 名前で呼べないピン (同じ名前の電源が何本もある) は、刷る名前で言う。 */
const nameOf = ({ id, isNamed, label }: { readonly id: string; readonly isNamed: boolean; readonly label: string }): string => safeToken(isNamed || label === '' ? id : label);
