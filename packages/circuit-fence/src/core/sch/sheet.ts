import type { KicadSymbol } from 'fence-kit';

/**
 * KiCad の回路図 (`.kicad_sch`) の中間の形 (52 の docs/215)。**読むのも書くのもここを通す。**
 * 言葉は KiCad の図面のまま: 座標は mm で y は下向き、向きは「反転してから反時計回り」。
 */

/** 図面の座標 (mm。y は下向き)。 */
export type Mm = readonly [x: number, y: number];

/** 読み手が断った記号でも、つなぐ場所だけは分かるように、要る欄だけを持つピン。 */
export type LibPin = {
  readonly number: string;
  readonly electrical: string;
  /** 記号の中の座標 (mm。y は上向き)。 */
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly unit: number;
};

/** 図面に埋めてある記号。 */
export type LibSymbol = {
  /** `Device:R`。 */
  readonly libId: string;
  /** `:` より後ろ (`R`)。 */
  readonly name: string;
  readonly isPower: boolean;
  /** 電源のピンの名前。無ければ null。 */
  readonly powerName: string | null;
  readonly pins: readonly LibPin[];
  readonly units: number;
  /** 読めた記号。読めなければ null で、理由が `error` に入る。 */
  readonly symbol: KicadSymbol | null;
  readonly error: string | null;
  /** 記号 1 つのライブラリ (`.kicad_sym`) にした字。中の記号の字は原文のまま。 */
  readonly text: string;
};

export type SheetSymbol = {
  readonly libId: string;
  /** 図面の中だけで形を変えた記号の名前 (`lib_name`)。無ければ `libId` と同じ。 */
  readonly shape: string;
  readonly at: Mm;
  readonly angle: number;
  readonly mirror: 'x' | 'y' | null;
  readonly unit: number;
  readonly reference: string;
  readonly value: string;
  /** `Footprint` や `Sim.Params` などの欄。 */
  readonly fields: Readonly<Record<string, string>>;
  readonly excludeFromSim: boolean;
  readonly line: number;
};

export type SheetLabel = { readonly text: string; readonly at: Mm; readonly line: number };

/** 読んだが写さない物。 */
export type Dropped = { readonly what: string; readonly count: number; readonly line: number };

export type Sheet = {
  readonly version: number;
  readonly library: ReadonlyMap<string, LibSymbol>;
  readonly symbols: readonly SheetSymbol[];
  readonly wires: readonly (readonly [Mm, Mm])[];
  readonly junctions: readonly Mm[];
  readonly labels: readonly SheetLabel[];
  readonly noConnects: readonly Mm[];
  readonly dropped: readonly Dropped[];
};

/** 同じ場所かを見る鍵 (0.1 µm まで)。 */
export const spotKey = ([x, y]: Mm): string => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
