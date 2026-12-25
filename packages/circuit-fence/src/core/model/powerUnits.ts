import { inKicadUnit, kicadUnitId, kicadUnitLetters } from 'fence-kit';
import { fenceError, safeToken } from '../errors.ts';
import { hiddenKicadAnchors, KICAD, kicadUnitOf } from '../kicadPart.ts';
import type { FenceError, MultiTerminalPart } from '../types.ts';
import type { Circuit } from './circuit.ts';
import { netLookupOf } from './nets.ts';
import { unusedNodes } from './unused.ts';

/**
 * **描き忘れた電源のユニット。** KiCad の記号は、オペアンプや 74 シリーズの電源のピンを最後のユニットに分けている。
 * 使う回路のユニットだけを描くと、電源のピンが図のどこにも出てこない — 出てこないピンは「つながっていない」とも言えないので、ここで言う。
 *
 * - 描いていない**回路**のユニットは言わない (4 個のうち 1 個だけ使うのは普通)。電源のピン (`power_in`) を持つユニットだけ
 * - `isGiven` は、電源を省いたと書き手が示している部品 (`spice:` の `vp=` `vn=`)。ほかの理由で省くなら `expect:` で承知する
 */
export function missingPowerUnits(circuit: Circuit, isGiven: (id: string) => boolean): readonly FenceError[] {
  return chipsOf(circuit).flatMap((units) => {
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
    return [fenceError(
      `${safeToken(base)} の電源のピン (${listed(names)}) が図にありません。${missing.map(({ id }) => id).join('・')} も描いて電源につなぎます (値は同じ ${safeToken(first.value ?? '')})`,
      first.line,
    )];
  });
}

/**
 * **つながっていない、隠れた電源のピン。** 古い 74 シリーズなどの記号は、VCC と GND のピンを見せない (`hide`)。
 * KiCad は同じ名前の電源に自動でつなぐが、図には現れないので、フェンスはつながずにここで言う。
 *
 * - どのユニットにも同じ番号のピンが付くので、IC ごとに見て、どれか 1 つで引いてあればよい
 * - 見えているピンと同じ場所に重ねた物は、見えるピンが受け持つので言わない
 */
export function openHiddenPower(circuit: Circuit): readonly FenceError[] {
  const { ofPin } = netLookupOf(circuit);
  const unused = unusedNodes(circuit);
  return chipsOf(circuit).flatMap((units) => {
    const [first] = units;
    if (first === undefined) return [];
    const placed = units.flatMap(({ id, value }) => {
      const hidden = hiddenKicadAnchors(id, value);
      const pins = kicadUnitOf(id, value)?.pins ?? [];
      const isCovered = (one: (typeof pins)[number]): boolean => pins.some(({ pin }) => !pin.hidden && pin.x === one.pin.x && pin.y === one.pin.y);
      return pins.filter((one) => isPower(one.pin) && hidden.has(one.anchor) && !isCovered(one)).map((one) => ({ id, one }));
    });
    const wired = new Set(placed.filter(({ id, one }) => ofPin(id, one.anchor) !== null || unused.has(`${id}.${one.anchor}`)).map(({ one }) => one.pin.number));
    const open = placed.filter(({ one }) => !wired.has(one.pin.number));
    const [example] = open;
    if (example === undefined) return [];
    return [fenceError(
      `${safeToken(baseOf(first.id))} の隠れた電源のピン (${listed([...new Set(open.map(({ one }) => nameOf(one)))])}) がつながっていません。`
      + `この記号は電源のピンを見せず、KiCad は同じ名前の電源に自動でつなぎますが、図ではつなぎません。${safeToken(`${example.id}.${example.one.id}`)} のように名前で線を引きます`,
      first.line,
    )];
  });
}

/** KiCad の記号で描いた部品を、IC ごと (ユニットの字を除いた名前と値) にまとめる。 */
function chipsOf(circuit: Circuit): readonly (readonly MultiTerminalPart[])[] {
  const drawn = circuit.parts.filter((part): part is MultiTerminalPart => part.kind === 'multi-terminal' && part.type === KICAD);
  const chips = new Map<string, readonly MultiTerminalPart[]>();
  for (const part of drawn) {
    const key = `${baseOf(part.id)} ${part.value}`;
    chips.set(key, [...(chips.get(key) ?? []), part]);
  }
  return [...chips.values()];
}

/** 1 件に並べるピンの数の上限。 */
const MAX_SHOWN = 4;
const listed = (names: readonly string[]): string =>
  (names.length > MAX_SHOWN ? `${names.slice(0, MAX_SHOWN).join('、')} ほか ${names.length - MAX_SHOWN} 本` : names.join('、'));
/** ユニットの字を除いた名前 (`U1AA` → `U1`)。 */
const baseOf = (id: string): string => kicadUnitId(id)?.base ?? id;

const isPower = ({ electrical }: { readonly electrical: string }): boolean => electrical === 'power_in';
/** 名前で呼べないピン (同じ名前の電源が何本もある) は、刷る名前で言う。 */
const nameOf = ({ id, isNamed, label }: { readonly id: string; readonly isNamed: boolean; readonly label: string }): string => safeToken(isNamed || label === '' ? id : label);
