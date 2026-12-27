import type { Lang } from 'fence-kit';
import type { THEME_NAMES } from './limits.ts';

/**
 * copper フェンスの型。**perfboard と分けてある理由は物理**で、
 * 銅張り基板には穴の格子が無い。位置は mm で、導通は銅の形そのもの
 * (触れ合う形は 1 つのネット)。52 の docs/73・74 に決めと理由がある。
 */

export type FenceError = {
  readonly message: string;
  readonly line: number | null;
  /** 読めなかった綴り。行の中で 1 か所に決まるときだけ、報告に印が付く。 */
  readonly token?: string;
  /** その行の中身。`attachSourceText` が添える。 */
  readonly text?: string;
  /** 行の中で指す範囲 (0 始まりの桁と、コードポイントで数えた長さ)。 */
  readonly at?: { readonly column: number; readonly length: number };
  /** お知らせ (読めているが思ったとおりに出ない)。 */
  readonly notice?: boolean;
  /** `expect:` で承知したお知らせの理由 (52 の docs/145)。 */
  readonly expected?: string;
  /** 指摘ではない知らせ (計算した値など)。 */
  readonly info?: boolean;
};

/** フェンスの一番外側に書けるキー。知らないキーを名指すのにも使う。 */
export const TOP_LEVEL_KEYS = ['board', 'f', 'lang', 'title', 'copper', 'parts', 'wires', 'nets', 'notes', 'style', 'expect'] as const;

export type TopLevelKey = (typeof TOP_LEVEL_KEYS)[number];

/** mm の点。**原点は基板の左上**、x は右、y は下 (perfboard の `a1` と同じ向き)。 */
export type Mm = { readonly x: number; readonly y: number };

/** mm の矩形 (左上と大きさ)。 */
export type RectMm = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** 画布の点と矩形 (px)。 */
export type Point = { readonly x: number; readonly y: number };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** 基板の辺。端面 SMA を載せる所。 */
export type Side = 'left' | 'right' | 'top' | 'bottom';

/**
 * 地 (GND) の在りか。
 *
 * - `back` — 両面板で**裏がベタ**。表は線路だけ残して剥がす (マイクロストリップ)
 * - `front` — **表が地**。線路と島を溝で切り出す (CPW。裏は使わない)
 * - `both` — 表も裏も地 (CPWG・Manhattan を両面板で)
 * - `none` — 地が無い (片面板を剥がしただけ)
 */
export type Ground = 'back' | 'front' | 'both' | 'none';

/** 基板。**実寸と基材**で、Z0 の式の入力になる。 */
export type Board = {
  /** 幅と高さ (mm)。 */
  readonly width: number;
  readonly height: number;
  /** 基材の厚さ (mm)。 */
  readonly h: number;
  /** 比誘電率。 */
  readonly er: number;
  readonly ground: Ground;
  /** 表が地の基板で、島のまわりに切る溝の幅 (mm)。線路ごとに `gap` で変えられる。 */
  readonly cut: number;
};

/** 向き。**時計回り**に回してから、`mirror` なら左右を裏返す (perfboard と同じ語彙)。 */
export type Turn = 0 | 90 | 180 | 270;
export type Orient = { readonly turn: Turn; readonly mirror: boolean };

// ---- 銅の形 (`copper:`) ----

/** 線路。**縦横の区間の折れ線**と幅。 */
export type LineSpec = {
  readonly kind: 'line';
  readonly id: string;
  readonly points: readonly Mm[];
  readonly width: number;
  /** 表が地の基板で両脇に切る溝 (mm)。null は基板の `cut`。 */
  readonly gap: number | null;
  readonly line: number | null;
};

/** 島 (矩形の銅)。中心と大きさ。Manhattan の足場・パッチ・地の島。 */
export type PadSpec = {
  readonly kind: 'pad';
  readonly id: string;
  readonly at: Mm;
  readonly width: number;
  readonly height: number;
  readonly line: number | null;
};

/** 裏の地へ落とす穴 (実物は穴に線を通して両面を半田付けする)。 */
export type ViaSpec = {
  readonly kind: 'via';
  readonly id: string;
  readonly at: Mm;
  /** 穴の径 (mm)。 */
  readonly drill: number;
  readonly line: number | null;
};

/** 地の切り欠き (スロットアンテナ・地の分断)。**銅ではない**。 */
export type SlotSpec = {
  readonly kind: 'slot';
  readonly id: string;
  readonly at: Mm;
  readonly width: number;
  readonly height: number;
  readonly line: number | null;
};

export type CopperSpec = LineSpec | PadSpec | ViaSpec | SlotSpec;

// ---- 部品 (`parts:`) ----

type PartCommon = {
  readonly id: string;
  readonly type: string;
  readonly variant: string | null;
  readonly value: string | null;
  readonly line: number | null;
};

/** 端面 SMA。辺と、辺に沿った位置 (mm)。 */
export type EdgePartSpec = PartCommon & {
  readonly kind: 'edge';
  readonly side: Side;
  readonly offset: number;
};

/** 2 ピンの面実装 (チップ・SOD)。中心の点。**乗った線路を切る**。 */
export type ChipPartSpec = PartCommon & {
  readonly kind: 'chip';
  readonly at: Mm;
  /** 書いていなければ null (乗った線路の向き、無ければ横)。 */
  readonly orient: Orient | null;
};

/** 3 ピンの面実装 (SOT)。中心の点。 */
export type SotPartSpec = PartCommon & {
  readonly kind: 'sot';
  readonly at: Mm;
  readonly orient: Orient | null;
};

/** 箱 (SAW・缶・モジュール)。中心と大きさとピンの数。ピンは左右の辺に並ぶ。 */
export type BoxPartSpec = PartCommon & {
  readonly kind: 'box';
  readonly at: Mm;
  readonly width: number;
  readonly height: number;
  readonly pins: number;
  readonly orient: Orient | null;
};

/** ピンのある部品。**端は島の名前か点**。 */
export type LeadedPartSpec = PartCommon & {
  readonly kind: 'leaded';
  readonly ends: readonly [string, string];
};

/**
 * ピンが 3〜4 本の部品 (TO-92・TO-220 のトランジスタ、4 ピンの MMIC など)。
 * **端はピンの並びの順**にピンの数だけ、島の名前か点。姿を書かなければ種類ごとの既定。
 */
export type MultiPartSpec = PartCommon & {
  readonly kind: 'multi';
  readonly ends: readonly string[];
  /** 書いていなければ null (ピンの総延長がいちばん短い向きを選ぶ)。 */
  readonly orient: Orient | null;
};

export type PartSpec = EdgePartSpec | ChipPartSpec | SotPartSpec | BoxPartSpec | LeadedPartSpec | MultiPartSpec;

/**
 * 基板の外の機器 (電源・測定器・マイク・アンテナ線)。**基板には載らない**ので部品ではなく別に持つ。
 * 位置は箱の中心 (mm。基板の外)。ピンは基板の側の辺から出て、配線からは `名前.ピン` で指す。
 */
export type DeviceSpec = {
  readonly id: string;
  readonly at: Mm;
  readonly label: string;
  readonly pins: readonly string[];
  /** ピンを出す辺。書かなければ null (基板のいる側を向く)。 */
  readonly face: Side | null;
  readonly line: number | null;
};

/** 配線。端は島の名前・点・機器のピン (`名前.ピン`)。 */
export type WireSpec = {
  readonly from: string;
  readonly to: string;
  readonly color: string | null;
  readonly line: number | null;
};

// ---- 注釈 (`notes:`) ----

export type NoteKind = 'mark' | 'box' | 'arrow' | 'text' | 'dim' | 'source' | 'parts';

export type NoteSpec = {
  readonly kind: NoteKind;
  readonly from: Mm | null;
  readonly to: Mm | null;
  readonly color: string | null;
  readonly text: string | null;
  readonly turn: Turn;
  readonly line: number | null;
};

// ---- 見た目 (`style:`) ----

export type ThemeName = (typeof THEME_NAMES)[number];

export type StyleSpec = {
  readonly theme: ThemeName | null;
  readonly width: number | null;
  readonly debug: boolean | null;
  readonly stamp: boolean | null;
  readonly check: boolean | null;
  /** 1mm の方眼を敷くか。 */
  readonly grid: boolean | null;
  /** 裏から見た図を下に出すか。 */
  readonly back: boolean | null;
};

export type FenceDocument = {
  readonly board: Board;
  /** 設計の周波数 (Hz)。書くと線路の電気長を出す。 */
  readonly f: number | null;
  /** 図の中の固定の字の言語。書かなければ null (呼び出し側の指定か既定の ja)。 */
  readonly lang: Lang | null;
  readonly title: string | null;
  readonly copper: readonly CopperSpec[];
  readonly parts: readonly PartSpec[];
  /** 基板の外の機器。`parts:` の中に入れ子で書いたもの。 */
  readonly devices: readonly DeviceSpec[];
  readonly wires: readonly WireSpec[];
  readonly notes: readonly NoteSpec[];
  readonly style: StyleSpec;
};
