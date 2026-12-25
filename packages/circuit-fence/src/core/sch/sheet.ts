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
  /** 隠れた電源のピンの名前。KiCad は、線が無くても (あっても)、この名前のネットにつなぐ。ほかのピンは null。 */
  readonly hiddenNet: string | null;
};

/** 図面に埋めてある記号。 */
export type LibSymbol = {
  /** `Device:R`。 */
  readonly libId: string;
  /** `:` より後ろ (`R`)。 */
  readonly name: string;
  readonly isPower: boolean;
  /** 同じ番号のピンどうしが、中でつながっているか (KiCad 10 の `duplicate_pin_numbers_are_jumpers`)。 */
  readonly isJumper: boolean;
  /** 中でつながっているピンの番号の組 (KiCad 10 の `jumper_pin_groups`)。 */
  readonly jumpers: readonly (readonly string[])[];
  /** 電源のピンの名前。無ければ null。 */
  readonly powerName: string | null;
  readonly pins: readonly LibPin[];
  /** 番号の無いピンに付けた、仮の番号。 */
  readonly madeNumbers: readonly string[];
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
  /** もう 1 つの形 (De Morgan) で置いてあるか。ピンの置き場が違うことがある。 */
  readonly isAlternate: boolean;
  readonly reference: string;
  readonly value: string;
  /** `Footprint` や `Sim.Params` などの欄。 */
  readonly fields: Readonly<Record<string, string>>;
  readonly excludeFromSim: boolean;
  /** 基板に載せる部品か。載せない部品 (`on_board no`) は、KiCad のネットリストに出ない。 */
  readonly isOnBoard: boolean;
  readonly line: number;
};

/** 名札。1 枚の図面の中では、ローカル・グローバル・階層のどれでも、同じ字ならつながる。 */
export type SheetLabel = { readonly text: string; readonly at: Mm; readonly line: number };

/** 読んだが写さない物。 */
export type Dropped = { readonly what: string; readonly count: number; readonly line: number; /** 子のシートのファイル (重なりを除く)。 */ readonly files?: readonly string[] };

export type Sheet = {
  readonly version: number;
  readonly library: ReadonlyMap<string, LibSymbol>;
  readonly symbols: readonly SheetSymbol[];
  readonly wires: readonly (readonly [Mm, Mm])[];
  readonly junctions: readonly Mm[];
  readonly labels: readonly SheetLabel[];
  /** バスの中でつながるので、そろえた名札の字 (`B0` → `A0`)。 */
  readonly renamed: ReadonlyMap<string, string>;
  /** 中の線を読めなかった、バスの名札。 */
  readonly unread: readonly SheetLabel[];
  readonly noConnects: readonly Mm[];
  readonly dropped: readonly Dropped[];
};

/** 同じ場所かを見る鍵 (0.1 µm まで)。 */
export const spotKey = ([x, y]: Mm): string => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;

/** 同じ場所か。鍵の字を作らないので、線と点を総当たりする所で使う。 */
export const isSameSpot = (a: Mm, b: Mm): boolean => Math.round(a[0] * 1e4) === Math.round(b[0] * 1e4) && Math.round(a[1] * 1e4) === Math.round(b[1] * 1e4);

const ESCAPES: Readonly<Record<string, string>> = { slash: '/', backslash: '\\', lt: '<', gt: '>', colon: ':', dblquote: '"', space: ' ', tab: ' ', return: ' ', brace: '{' };
/** ネットの名前の字。KiCad は `/` を `{slash}` と書いて保存する (同じ名前として扱う)。 */
export const netText = (text: string): string => text.replace(/\{(\w+)\}/g, (all, name: string) => (Object.hasOwn(ESCAPES, name) ? ESCAPES[name] ?? all : all));
