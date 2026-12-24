import type { SpiceResult } from 'circuit-fence/src/core';
import { quantity } from '../format.ts';
import type { Measured, Vector } from '../types.ts';
import { findBare } from '../vectors.ts';

/** 並べる部品の数。 */
const SHOWN = 20;
/** 値が 1 % 増えたときで言う。 */
const STEP = 0.01;

/** ネットリストの行から、振れる値 (抵抗・直流の電源) を拾う。こちらで足した抵抗は数えない。 */
function valuesOf(deck: string): readonly { readonly element: string; readonly value: number }[] {
  return deck.split('\n').flatMap((line) => {
    const [element = '', , , ...rest] = line.split(' ');
    if (!/^[RVI]/.test(element) || /^R_(leak|coil|port)_/.test(element)) return [];
    const value = Number(rest[0] === 'DC' ? rest[1] : rest[0]);
    return Number.isFinite(value) && value !== 0 ? [{ element, value }] : [];
  });
}

const signed = (value: number, unit: string): string => `${value > 0 ? '+' : ''}${quantity(value, unit)}`;

/** 部品の値が 1 % 増えたときに、出口の直流の電圧がどれだけ動くか。効く順に並べる。 */
export function measureSensitivity(vectors: readonly Vector[], spice: SpiceResult & { readonly deck: string }, output: number): { readonly measured: readonly Measured[]; readonly dropped: number } {
  const moves = valuesOf(spice.deck).flatMap(({ element, value }) => {
    const slope = findBare(vectors, element)?.real[0];
    if (slope === undefined) return [];
    const part = spice.elements.find((row) => row.element === element)?.part ?? element.replace(/^[A-Z]_(rail_)?/, '');
    return [{ part, move: slope * value * STEP }];
  }).sort((a, b) => Math.abs(b.move) - Math.abs(a.move));
  const largest = Math.abs(moves[0]?.move ?? 0);
  const felt = moves.filter(({ move }) => Math.abs(move) > Math.max(largest * 1e-6, 1e-12));
  return {
    measured: felt.slice(0, SHOWN).map(({ part, move }) => ({
      key: `sens.${part}`,
      label: `${part} が 1 % 増えると`,
      value: move,
      unit: 'V',
      text: `${signed(move, 'V')}${Math.abs(output) < 1e-9 ? '' : ` (出口の ${signed((100 * move) / Math.abs(output), '%')})`}`,
    })),
    dropped: Math.max(felt.length - SHOWN, 0),
  };
}
