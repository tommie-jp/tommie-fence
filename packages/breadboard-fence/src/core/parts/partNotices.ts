import type { FenceError, PlacedPart, WireSpec } from '../types.ts';
import { onboardNotices } from './onboardNotices.ts';
import { toroidNotices } from './toroidNotices.ts';
import { trimmerNotices } from './trimmerNotices.ts';

export { onboardPinHint } from './onboardNotices.ts';

/** 置いた部品についてのお知らせ (トロイダル・トリマの挿し方、ボードの部品と取り合うピン)。止めずに知らせるだけ。 */
export const partNotices = (parts: readonly PlacedPart[], wires: readonly WireSpec[]): FenceError[] =>
  [...toroidNotices(parts), ...trimmerNotices(parts), ...onboardNotices(parts, wires)];
