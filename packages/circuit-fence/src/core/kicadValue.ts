import { fenceError, safeToken } from './errors.ts';
import { KICAD } from './kicadPart.ts';
import { kicadDeviceOf } from './spice/kicadDevice.ts';
import type { FenceError, MultiTerminalPart, PartSpec } from './types.ts';
import { unitValueProblem } from './values.ts';

/**
 * KiCad の記号に添えた値 (`R1: kicad 5,3 Device/R 10k` の `10k`)。
 *
 * 値の読み方と単位は、記号を読み替えた種類 (`resistor` など) と同じにする。計算できない記号
 * (`Device/L_Iron` `Device/C_Variable`) は、`Device` の名前の頭で決める。どれでもなければ型番として、字のまま出す。
 */
const BY_NAME: readonly (readonly [RegExp, string])[] = [
  [/^Device\/R(_|$)/, 'resistor'],
  [/^Device\/CP?\d?(_|$)/, 'capacitor'],
  [/^Device\/L(_|$)/, 'inductor'],
  [/^Device\/Crystal/, 'crystal'],
];

export const isKicadPart = (part: PartSpec): part is MultiTerminalPart => part.kind === 'multi-terminal' && part.type === KICAD;

/** 値を読む種類の名前。決まらなければ null (型番として扱う)。 */
export const kicadValueType = (part: MultiTerminalPart): string | null =>
  kicadDeviceOf(part)?.type ?? BY_NAME.find(([shape]) => shape.test(part.value ?? ''))?.[1] ?? null;

/** 読めない値を断って落とす (部品は残す)。素の数の容量 (`47`) や大きい `K` は、ほかの部品と同じに断る。 */
export function checkKicadValue<P extends PartSpec>(part: P, errors: FenceError[], textProblem: (text: string) => string | null): P {
  if (!isKicadPart(part) || part.kicadValue === undefined) return part;
  const { kicadValue, ...bare } = part;
  const type = kicadValueType(part);
  const refused = (type === null ? null : unitValueProblem(type, kicadValue)) ?? textProblem(kicadValue);
  if (refused === null) return part;
  errors.push(fenceError(`部品 ${safeToken(part.id)}: ${refused}`, part.line));
  return bare as P;
}
