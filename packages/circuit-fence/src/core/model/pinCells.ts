import { LIMITS } from '../limits.ts';
import { withCards } from 'fence-kit';
import type { CardTable } from 'fence-kit';
import { DEFAULT_STANDARD, partAnchorPoint } from '../draw/drawCircuit.ts';
import { DEFAULT_WIRE_WIDTH } from '../draw/layout.ts';
import { normalizeNewlines } from '../newlines.ts';
import { parseFence } from '../parser/parseFence.ts';
import { partTypeOf, pinPlaces, shownPinName } from '../parts.ts';
import type { PinSide } from '../parts.ts';
import type { PartSpec, StyleSpec } from '../types.ts';
import { DEFAULT_PITCH, formatAddress } from './address.ts';
import { buildCircuit } from './circuit.ts';

/**
 * 多端子部品の**ピンの番地**。書き手 (AI) が、図を描いて目で読まなくても相手の番地を決められるようにする —
 * 番地に乗る刻みは規則で書けるが、箱の幅は種類・ピンの名前・`pitch` で変わるので、書いただけでは分からない。
 *
 * 位置は描き手が線の端を決めるのと同じ数え方 (`partAnchorPoint`) で出すので、図とずれない。
 */

export type PinCell = {
  /** 配線に書く名前 (`U1.OUT` の `OUT`)。図とネットリストに出る字と同じ。 */
  readonly name: string;
  /** ピンの番号。番号の無い記号 (トランジスタなど) と、名前がそのまま番号のピンは null。 */
  readonly number: string | null;
  /** ピンの出ている辺 (回した後の向き)。 */
  readonly side: PinSide;
  /**
   * 番地の綴り (`6,4`)。小数 3 桁まで。**図の端に寄せた部品では 1 より小さくなる** (`5,0.5`) — 配線には書けない所だが、
   * 端へ丸めると嘘の位置を言うことになる (`formatAddress` は丸めるので使わない)。
   */
  readonly at: string;
  /** 相手を並べる側の座標 (左右のピンなら行、上下のピンなら列) が、丸めずに番地で書けるか。書ければ `--` でまっすぐ届く。 */
  readonly exact: boolean;
};

export type PartPinCells = {
  readonly id: string;
  readonly type: string;
  /** 部品を置いた番地。 */
  readonly at: string;
  readonly line: number;
  /** 辺ごとに、上から下・左から右の順。 */
  readonly pins: readonly PinCell[];
};

/** 1 cm の pt (描き手の座標の単位)。 */
const PT_PER_CM = 72.27 / 2.54;

/** 番地に書ける桁に丸める。 */
const rounded = (value: number): number => Number(value.toFixed(LIMITS.addressDecimals));
const isExact = (value: number): boolean => Math.abs(value - rounded(value)) < 1e-6;

const SIDES: readonly PinSide[] = ['left', 'right', 'top', 'bottom'];
/** `pin 6 #2` は、同じ番号が離れて 2 本ある KiCad の記号の 2 本目 (`kicadPart.ts`)。番号は 6。 */
const BOX_PIN = /^pin (.+?)(?: #\d+)?$/;

/** フェンスの多端子部品ごとの、ピンの番地。読めない部品は出さない。 */
export function pinCellsOf(input: string, cards?: CardTable): readonly PartPinCells[] {
  return withCards(cards, () => {
    const { doc } = parseFence(normalizeNewlines(input));
    // 検証を通した部品で数える (回せない種類に書いた向きは、図では落ちている)。
    return buildCircuit(doc).circuit.parts.flatMap((part) => cellsOfPart(part, doc.style));
  });
}

/** ピン 1 本の置き場所。`col` `row` は番地の目盛りで、丸めていない。 */
export type PinPlace = {
  /** 種類の表の正式名。節点の鍵 (`nets.ts` の `U1.pin 3`) に使う。 */
  readonly anchor: string;
  readonly name: string;
  readonly number: string | null;
  readonly side: PinSide;
  readonly col: number;
  readonly row: number;
};

/** 多端子部品のピンの置き場所。多端子でない部品は空。 */
export function pinPlacesOnGrid(part: PartSpec, style: StyleSpec): readonly PinPlace[] {
  const type = part.kind === 'multi-terminal' ? partTypeOf(part) : null;
  if (part.kind !== 'multi-terminal' || type === null) return [];
  const pitch = style.pitch ?? DEFAULT_PITCH;
  const cell = pitch * PT_PER_CM;
  return pinPlaces(type, part.turn).flatMap(({ anchor, side }) => {
    const point = partAnchorPoint(part, anchor, pitch, style.standard ?? DEFAULT_STANDARD, style.wireWidth ?? DEFAULT_WIRE_WIDTH);
    if (point === null) return [];
    const name = shownPinName(type, anchor);
    const number = BOX_PIN.exec(anchor)?.[1] ?? null;
    // 描き手の座標は 1,1 が原点で y が上向き。
    return [{ anchor, name, number: number === name ? null : number, side, col: point.x / cell + 1, row: -point.y / cell + 1 }];
  });
}

function cellsOfPart(part: PartSpec, style: StyleSpec): PartPinCells[] {
  const placed = pinPlacesOnGrid(part, style);
  if (part.kind !== 'multi-terminal' || placed.length === 0) return [];
  const pins = SIDES.flatMap((side) => placed
    .filter((pin) => pin.side === side)
    .sort((a, b) => (side === 'left' || side === 'right' ? a.row - b.row : a.col - b.col))
    .map(({ name, number, col, row }) => ({
      name,
      number,
      side,
      at: `${rounded(col)},${rounded(row)}`,
      exact: isExact(side === 'left' || side === 'right' ? row : col),
    })));
  return [{ id: part.id, type: part.type, at: formatAddress(part.at), line: part.line, pins }];
}
