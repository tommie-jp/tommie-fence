import { pinPlaces, pinSideOf, turnSide } from '../parts.ts';
import type { PartType, PinSide, Turn } from '../parts.ts';

/**
 * 多端子部品の字 (型番と名札) の置き場の決め方。**TeX で描く道** (`generate.ts`) と
 * **自前で描く道** (`draw/drawCircuit.ts`) が同じ所に字を置けるよう、決め方だけをここに持つ。
 * どれも純関数で、返すのはアンカーの名前と寄せ。TeX の字に組むのは呼ぶ側。
 */

/**
 * 反対の辺。2 つに使う:
 *
 * - **値を記号の上に出す**とき、下にピンがある部品 (レギュレータの GND) の
 *   逃がし先を決める
 * - 字を**外へ**向けるとき、掛けた辺の反対側に寄せる (`at (U.south)` に
 *   `anchor=north` で字が下に出る)。**回すと辺が変わる**ので、
 *   `north` の決め打ちだと回した部品で字が記号に重なる
 */
export const OPPOSITE: Readonly<Record<string, string>> = {
  south: 'north', north: 'south', east: 'west', west: 'east',
};

/** 辺の名前を、TikZ のアンカー名に直す。 */
export const ANCHOR_OF: Readonly<Record<string, string>> = {
  left: 'west', right: 'east', top: 'north', bottom: 'south',
};

/** 辺の名前 (画面の側)。**アンカー名から辺へ**戻すとき使う。 */
export const SIDE_OF: Readonly<Record<string, PinSide>> = {
  north: 'top', south: 'bottom', east: 'right', west: 'left',
};

/** 名札を出す辺を探す順。**上が第一希望** — 回路図で名札は記号の上に来る。 */
const NAME_ORDER: readonly PinSide[] = ['top', 'bottom', 'left', 'right'];

/** 名札を値の外側へ 1 行ぶん逃がすときの押し出し (pt)。 */
export const STACK_PT = 9;

/**
 * 値を**塞がっているピンの反対側**へ出すときの、点と寄せ。
 *
 * **点は記号の中の向きで、寄せは画面の向きで数える。** アンカーは節点ごと
 * 回るので、記号の中で「ピンの反対側」を指しておけば、回しても空いている側に
 * 付いてくる。字のほうは回らないので、**回した先でピンがどちら側にあるか**を
 * 見て、その反対へ押し出す (実機で 3 つの向きを焼いて確かめた)。
 */
export function awayFrom(type: PartType, anchor: string, turn: Turn): {
  readonly place: string; readonly outward: string;
} | null {
  const inShape = pinSideOf(type, anchor);
  const onScreen = pinSideOf(type, anchor, turn);
  if (inShape === null || onScreen === null) return null;

  const place = OPPOSITE[ANCHOR_OF[inShape] ?? 'south'] ?? 'north';
  return { place, outward: ANCHOR_OF[onScreen] ?? 'north' };
}

/**
 * 画面のその側に来る**記号の中のアンカー**。アンカーは節点ごと回るので、
 * 回した部品で「画面の上」を指すには、回す前のどの辺が上へ来るかを引き戻す。
 */
export function anchorAt(side: PinSide, turn: Turn): string {
  const inShape = NAME_ORDER.find((one) => turnSide(one, turn) === side) ?? side;
  return ANCHOR_OF[inShape] ?? 'north';
}

/** 名札の置き場。`at` は記号のアンカー、`anchor` は名札のノードの寄せ、`stack` は値の外へ 1 行逃がす辺。 */
export type NamePlace = { readonly at: string; readonly anchor: string; readonly stack: PinSide | null };

/**
 * 多端子部品の名札 (`Q1` `U2` `J1`) の置き場。**置き場は空いている辺**。ピンのある辺に出すと線と字が重なる。
 * 塞がっていない辺が 1 つも無いとき (レギュレータ: 左右と下がピンで、上は値) は、
 * **値のさらに外側**へ積む — 値の置き場は空くように選んであるので、その 1 行外も空いている。
 */
export function namePlace(type: PartType, turn: Turn, valueSide: PinSide | null): NamePlace {
  // 4 辺ともピンが出る箱は、左上の角の上 (上のピンは中心から右へ並ぶ)。
  if (type.nameAtCorner === true) return { at: 'north west', anchor: 'south west', stack: null };

  const taken = new Set<PinSide>(pinPlaces(type, turn).map((place) => place.side));
  if (valueSide !== null) taken.add(valueSide);
  if (type.ornament !== undefined) taken.add(turnSide(type.ornament, turn));

  const free = NAME_ORDER.find((side) => !taken.has(side));
  const side = free ?? valueSide ?? 'top';
  return {
    at: anchorAt(side, turn),
    anchor: OPPOSITE[ANCHOR_OF[side] ?? 'north'] ?? 'south',
    stack: free === undefined ? side : null,
  };
}

/**
 * ピンの名前を、**回した先の辺**に合わせて置く向き。
 *
 * 箱を回すとピンも回る (`pinPlaces` が辺を返す)。左右の辺なら横書きのまま
 * 内側へ、上下の辺なら**縦に回して**内側へ書く — 横のままだと、隣り合う
 * ピンの名前どうしが重なって読めない (40 本なら間隔は 1 文字ぶんも無い)。
 *
 * TeX の `rotate` は反時計回り。上の辺は下へ読ませたいので -90 度。ずらし (`shift`) は pt。
 */
export function pinNamePlace(type: PartType, turn: Turn, index: number): {
  readonly anchor: string; readonly shift: { readonly x: number; readonly y: number }; readonly rotate: number; readonly side: PinSide;
} {
  const side = pinPlaces(type, turn).find((place) => place.anchor === `pin ${index + 1}`)?.side ?? 'left';
  if (side === 'left') return { anchor: 'west', shift: { x: 2, y: 0 }, rotate: 0, side };
  if (side === 'right') return { anchor: 'east', shift: { x: -2, y: 0 }, rotate: 0, side };
  // 上の辺: 字は下 (箱の中) へ読む。下の辺: 上へ読む。
  // 上下は縁から 4pt 離す。2pt では縦書きの字の頭がピンの線の端に触れて読みにくかった。
  if (side === 'top') return { anchor: 'west', shift: { x: 0, y: -4 }, rotate: -90, side };
  return { anchor: 'west', shift: { x: 0, y: 4 }, rotate: 90, side };
}

/**
 * ゲートのピンの番号 (`gateNumbers.ts`) を置く辺ごとの寄せとずらし (pt)。左右のピンは線の上
 * (左のピンは左へ、右のピンは右へ伸ばす)、上下のピンは線の右。
 */
export function gateNumberPlace(side: PinSide): { readonly anchor: string; readonly shift: { readonly x: number; readonly y: number } } {
  if (side === 'left') return { anchor: 'south west', shift: { x: -1, y: 1 } };
  if (side === 'right') return { anchor: 'south west', shift: { x: 1, y: 1 } };
  // 上下のピンは線の脇。下のピンだけ 2pt 胴の側へ寄せる (ピンの先に置くと下の型番に触れる)。
  return { anchor: 'west', shift: { x: 2, y: side === 'bottom' ? 2 : 0 } };
}
