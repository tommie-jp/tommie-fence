import type { IcPinout, IcSide } from '../icLayouts.ts';
import { num } from './num.ts';

/**
 * 回路図の IC (`ic`) の箱。**4 辺にピン**が出る (機器の箱は片側だけ、DIP は実物の
 * 並びで左右だけ)。どのピンがどの辺かは働きの並び (`icLayouts.ts`) が決める。
 *
 * **ピンは箱の中心から半マス刻み**に置く (`icStepOf`)。箱の中心を番地に置けば
 * ピンは半マスの番地 (`c8a5`) にちょうど乗るので、`-|` / `|-` で引いた線が
 * 折れずにまっすぐ届く。辺の中のピンが偶数本なら、1 本目が中心に来て残りは
 * 右 (下) へ並ぶ — 中心に揃えて半刻みずらすと、番地に乗らなくなる。
 *
 * アンカーは DIP と同じ呼び方: `pin K` がピンの先 (配線が付く)、`bpin K` が
 * 箱の縁 (ピンの名前を書く場所)。K は実物のピンの番号。
 */
const LEAD = 0.4;
/** ピンの間隔の範囲 (cm)。狭いとピンの名前が重なり、広いと箱が間延びする。 */
const MIN_STEP = 0.4;
const MAX_STEP = 1;

/**
 * ピンの間隔 (cm)。**半マス** (`pitch / 2`) を基本に、狭すぎれば 1 マス、
 * 広すぎれば 1/4 マスにする。どれでも番地の刻みに乗る。
 */
export function icStepOf(pitch: number): number {
  const half = pitch / 2;
  if (half < MIN_STEP) return pitch;
  return half > MAX_STEP ? pitch / 4 : half;
}
/** ピンの名前と型番 (どちらも `\scriptsize`) の字の幅の見積もり (cm / 字)。 */
const PIN_CHAR = 0.14;
const MODEL_CHAR = 0.15;
const MODEL_HEIGHT = 0.3;
/** 縁から字まで、字と字の間、字の太さの半分、端のピンから角まで。 */
const INSET = 0.1;
const GAP = 0.15;
const TEXT_HALF = 0.1;
const EDGE = 0.35;

export type IcPlace = {
  /** 実物のピンの番号 (1 始まり)。 */
  readonly pin: number;
  readonly side: IcSide;
  /** 辺に沿った位置 (cm)。左右の辺は y (上が +)、上下の辺は x (右が +)。 */
  readonly along: number;
};

export type IcBox = {
  readonly name: string;
  readonly halfWidth: number;
  readonly halfHeight: number;
  /** 並びは上の辺 (左から)・左の辺 (上から)・右の辺 (上から)・下の辺 (左から)。 */
  readonly places: readonly IcPlace[];
};

const SIDES: readonly IcSide[] = ['top', 'left', 'right', 'bottom'];

/** 辺の中の k 番目 (0 始まり) の位置。左右の辺は上から、上下の辺は左から。 */
function alongOf(side: IcSide, count: number, index: number, step: number): number {
  const middle = Math.floor((count - 1) / 2);
  return side === 'left' || side === 'right' ? (middle - index) * step : (index - middle) * step;
}

/** 0.1 cm に切り上げる (形の寸法を細かく揺らさない)。 */
const tenthsUp = (length: number): number => Math.ceil(length * 10 - 1e-9) / 10;

/**
 * ピンに刷る字 (`7 DISCH`) の長さ。番号は桁を揃える (名前付きの DIP と同じ)。
 * **`_` は 2 字に数える** — 大文字に挟まれた `_` のぶん見積もりより広く、SA612 の `OUT_A 4` が
 * 真ん中の型番に食い込んだ (実機で焼いて確かめた)。`_` の無い名前の箱の大きさは変わらない。
 */
const labelLength = (name: string, digits: number): number =>
  digits + 1 + [...name].reduce((length, char) => length + (char === '_' ? 2 : 1), 0);

export function icBox(pinout: IcPinout, step: number): IcBox {
  const digits = String(pinout.names.length).length;
  const numberOf = (name: string): number => pinout.names.indexOf(name) + 1;
  const places = SIDES.flatMap((side) => pinout.layout[side].map((name, index, row) => ({
    pin: numberOf(name), side, along: alongOf(side, row.length, index, step),
  })));

  // 辺ごとの字の列の幅 (左右は横に、上下は縦に伸びる)。
  const column = (side: IcSide): number =>
    Math.max(0, ...pinout.layout[side].map((name) => labelLength(name, digits))) * PIN_CHAR;
  const acrossX = places.filter((place) => place.side === 'top' || place.side === 'bottom').map((place) => place.along);
  const acrossY = places.filter((place) => place.side === 'left' || place.side === 'right').map((place) => place.along);
  const modelHalf = ([...pinout.model].length * MODEL_CHAR) / 2;

  const halfWidth = Math.max(
    // 上下のピンの縦書きの名前が、左右の列の字に掛からない。
    ...(acrossX.length === 0 ? [] : [
      INSET + column('left') + GAP + TEXT_HALF - Math.min(...acrossX),
      INSET + column('right') + GAP + TEXT_HALF + Math.max(...acrossX),
    ]),
    // 真ん中の型番が左右の列の字に掛からない。
    INSET + Math.max(column('left'), column('right')) + GAP + modelHalf,
    ...acrossX.map((x) => Math.abs(x) + EDGE),
  );
  const halfHeight = Math.max(
    // 上下の縦書きの名前が、真ん中の型番に掛からない。
    INSET + column('top') + GAP + MODEL_HEIGHT / 2,
    INSET + column('bottom') + GAP + MODEL_HEIGHT / 2,
    ...acrossY.map((y) => Math.abs(y) + EDGE),
  );
  // **間隔が違えば別の形** (TeX の形は寸法を引数に取れない)。
  return { name: `ic${pinout.model}s${Math.round(step * 1000)}`, halfWidth: tenthsUp(halfWidth), halfHeight: tenthsUp(halfHeight), places };
}

/** ピンの先と、箱の縁の点 (cm)。 */
function pinPoints(box: IcBox, place: IcPlace): { readonly tip: CmPoint; readonly edge: CmPoint } {
  const { halfWidth: w, halfHeight: h } = box;
  const a = place.along;
  if (place.side === 'left') return { tip: [-w - LEAD, a], edge: [-w, a] };
  if (place.side === 'right') return { tip: [w + LEAD, a], edge: [w, a] };
  if (place.side === 'top') return { tip: [a, h + LEAD], edge: [a, h] };
  return { tip: [a, -h - LEAD], edge: [a, -h] };
}

type CmPoint = readonly [number, number];

/** 形の寸法 (cm、TeX に書く数と同じに丸めたもの)。自前の描き手 (`draw/header.ts`) も同じ数から組む。 */
export type IcGeometry = {
  /** `center`・四辺・`north west`・ピンの先 (`pin K`)・箱の縁 (`bpin K`)。 */
  readonly anchors: Readonly<Record<string, CmPoint>>;
  /** 箱の左下と右上。 */
  readonly corners: readonly [CmPoint, CmPoint];
  /** ピンの線 (ピンの先 → 箱の縁)。並びは `places` と同じ。 */
  readonly leads: readonly (readonly [CmPoint, CmPoint])[];
};

const rounded = ([x, y]: CmPoint): CmPoint => [Number(num(x)), Number(num(y))];

export function icGeometry(box: IcBox): IcGeometry {
  const { halfWidth: w, halfHeight: h } = box;
  const legs = box.places.map((place) => ({ pin: place.pin, ...pinPoints(box, place) }));
  return {
    anchors: Object.fromEntries([
      ['center', [0, 0]], ['north', [0, h]], ['south', [0, -h]], ['east', [w, 0]], ['west', [-w, 0]], ['north west', [-w, h]],
      ...legs.flatMap((leg) => [[`pin ${leg.pin}`, leg.tip], [`bpin ${leg.pin}`, leg.edge]]),
    ].map(([name, at]) => [name as string, rounded(at as CmPoint)])),
    corners: [rounded([-w, -h]), rounded([w, h])],
    leads: legs.map((leg) => [rounded(leg.tip), rounded(leg.edge)] as const),
  };
}

const point = ([x, y]: CmPoint): string => `\\pgfpoint{${num(x)}cm}{${num(y)}cm}`;

/** 形の宣言。**使う型番のぶんだけ**前口上に書く (機器の箱と同じ)。 */
export function icShapeTex(box: IcBox): string[] {
  const { anchors, corners, leads } = icGeometry(box);
  const at = (name: string): string => point(anchors[name] ?? [0, 0]);
  return [
    '\\makeatletter',
    `\\pgfdeclareshape{${box.name}}{`,
    '  \\anchor{center}{\\pgfpointorigin}',
    // 型番は箱の真ん中。`text` は字の左下を置く点なので半分ずつ戻す。
    '  \\anchor{text}{\\pgfpoint{-.5\\wd\\pgfnodeparttextbox}{-.5\\ht\\pgfnodeparttextbox}}',
    ...['north', 'south', 'east', 'west', 'north west'].map((name) => `  \\anchor{${name}}{${at(name)}}`),
    ...box.places.flatMap((place) => [
      `  \\anchor{pin ${place.pin}}{${at(`pin ${place.pin}`)}}`,
      `  \\anchor{bpin ${place.pin}}{${at(`bpin ${place.pin}`)}}`,
    ]),
    '  \\backgroundpath{',
    `    \\pgfpathrectanglecorners{${point(corners[0])}}{${point(corners[1])}}`,
    ...leads.map(([tip, edge]) => `    \\pgfpathmoveto{${point(tip)}}\\pgfpathlineto{${point(edge)}}`),
    '  }',
    '}',
    '\\makeatother',
  ];
}

/** ピンの出る辺だけ (間隔に依らない)。並びは `icBox` の `places` と同じ。 */
export const icSides = (pinout: IcPinout): readonly { readonly pin: number; readonly side: IcSide }[] =>
  SIDES.flatMap((side) => pinout.layout[side].map((name) => ({ pin: pinout.names.indexOf(name) + 1, side })));
