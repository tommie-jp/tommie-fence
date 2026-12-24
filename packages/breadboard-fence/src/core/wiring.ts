import { formatAddress } from './model/address.ts';
import { devicePinStrip, stripOf } from './model/board.ts';
import type { Address, PartKind, PlacedPart, StripId } from './types.ts';

/**
 * 図の**つなぎ方の表** — 部品がどの穴に挿さり、線がどこからどこへ行くか。
 * 描き方を助言する側 (fence-mcp) が見る。絵の座標は持たない (崩れの検査は `scenesOfBreadboard`)。
 */
export type BoardPin = { readonly name: string; readonly hole: string | null; readonly strip: StripId };

export type BoardPart = {
  readonly id: string;
  readonly type: string;
  readonly kind: PartKind;
  readonly pins: readonly BoardPin[];
};

/** 線の端。`hole` は穴の番地 (レールは `+t5` の形)。基板の外の機器のピンなら null で、`pin` に `V1.+` が入る。 */
export type BoardWireEnd = {
  readonly kind: 'hole' | 'rail' | 'device';
  readonly hole: string | null;
  readonly pin: string | null;
  readonly strip: StripId;
};

export type BoardWire = {
  readonly line: number;
  readonly from: BoardWireEnd;
  readonly to: BoardWireEnd;
  /** 書かれた色の名前。書かなければ null。 */
  readonly color: string | null;
};

export type BoardWiring = {
  readonly parts: readonly BoardPart[];
  readonly wires: readonly BoardWire[];
  readonly nets: readonly { readonly name: string; readonly strips: readonly StripId[]; readonly refs: readonly string[] }[];
  /** レールのある基板か。 */
  readonly rails: boolean;
};

/** 部品の穴は**書いた番地のまま** (線と取り合って寄せた後の穴ではない)。 */
export const boardPart = ({ id, type, kind, pins }: PlacedPart): BoardPart => ({
  id,
  type,
  kind,
  pins: pins.map(({ name, address }) => ({
    name,
    hole: address === null ? null : formatAddress(address),
    strip: address === null ? devicePinStrip(id, name) : stripOf(address),
  })),
});

type End =
  | { readonly kind: 'hole'; readonly address: Address }
  | { readonly kind: 'device'; readonly partId: string; readonly pin: string };

export const boardWireEnd = (end: End): BoardWireEnd => (end.kind === 'device'
  ? { kind: 'device', hole: null, pin: `${end.partId}.${end.pin}`, strip: devicePinStrip(end.partId, end.pin) }
  : { kind: end.address.kind === 'rail' ? 'rail' : 'hole', hole: formatAddress(end.address), pin: null, strip: stripOf(end.address) });
