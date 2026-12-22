import { devicePinStrip, stripOf } from './board.ts';
import type { NetMember } from './nets.ts';
import type { PlacedPart, StripId } from '../types.ts';

/* 部品からネットリストの材料を作る (ピンの属する導通グループと、部品の中のつながり)。 */

/** ピンとパッドを、属する導通グループと組にする。 */
export function netMembers(parts: readonly PlacedPart[]): NetMember[] {
  return parts.flatMap((part) =>
    [...part.pins, ...(part.pads ?? [])].map((pin) => ({
      ref: `${part.id}.${pin.name}`,
      strip: pin.address ? stripOf(pin.address) : devicePinStrip(part.id, pin.name),
    })),
  );
}

/**
 * 部品の中で常につながっているピン (タクトスイッチの同じ側どうしなど) を、
 * 配線と同じ結び目としてネットに効かせる。ここを黙っていると、
 * **押していないのにつながっている穴**が別のネットに見えてしまう。
 */
export function internalLinks(parts: readonly PlacedPart[]): (readonly [StripId, StripId])[] {
  return parts.flatMap((part) => {
    const stripOfPin = (name: string): StripId | null => {
      const pin = part.pins.find((candidate) => candidate.name === name);
      if (!pin) return null;
      return pin.address ? stripOf(pin.address) : devicePinStrip(part.id, pin.name);
    };

    return part.bridges.flatMap(([from, to]) => {
      const a = stripOfPin(from);
      const b = stripOfPin(to);
      return a && b ? [[a, b] as const] : [];
    });
  });
}
