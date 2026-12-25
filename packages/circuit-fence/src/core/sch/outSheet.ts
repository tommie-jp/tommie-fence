import type { Mm } from './sheet.ts';

/** 書き出す図面 (52 の docs/215)。座標は mm で y は下向き、向きは KiCad の決まり。 */

export type OutField = { readonly text: string; readonly at: Mm; readonly angle: 0 | 90; readonly isHidden: boolean };

export type OutSymbol = {
  /** `Device:R`。 */
  readonly libId: string;
  readonly at: Mm;
  readonly angle: number;
  readonly mirror: 'x' | 'y' | null;
  readonly unit: number;
  readonly reference: OutField;
  readonly value: OutField;
};

export type OutLabel = { readonly text: string; readonly at: Mm; readonly angle: number; readonly isGlobal: boolean };

export type OutSheet = {
  readonly title: string | null;
  /** 図面に埋める記号の字 (`(symbol "Device:R" …)`)。 */
  readonly library: readonly string[];
  readonly symbols: readonly OutSymbol[];
  readonly wires: readonly (readonly [Mm, Mm])[];
  readonly junctions: readonly Mm[];
  readonly labels: readonly OutLabel[];
  readonly noConnects: readonly Mm[];
};
