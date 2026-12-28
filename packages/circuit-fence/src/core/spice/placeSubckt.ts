import { safeToken } from '../errors.ts';
import { KICAD, kicadUnitOf } from '../kicadPart.ts';
import { lookupPin, partTypeOf, pinRefName } from '../parts.ts';
import type { PartType } from '../parts.ts';
import type { MultiTerminalPart, PartSpec } from '../types.ts';
import type { GivenSubckt } from './givenSubckt.ts';
import type { PinNode } from './placeIc.ts';
import type { SpiceSetting } from './spec.ts';

/**
 * 渡された `.subckt` を、図の部品につなぐ。
 *
 * **足の並びを推測しない** — 入れ違えるとエラーにならずに違う数が出る。`spice:` の `nodes=` に書かれた順で結ぶ。
 * 書いていなければ、`.subckt` の足の名前が図のピンの名前と全部合うときだけ、名前で結ぶ。
 * 番号だけの足 (`1 2 3`) は、図のピンの番号と同じとは限らない (モデルの中の節点の番号のことが多い) ので、合っていても結ばない。
 */
export type SubcktDeck = {
  readonly conducts: (readonly [string, string])[];
  refuse(part: PartSpec, message: string): void;
  assume(message: string, line?: number | null): void;
  add(letter: string, part: string, rest: string, listed?: boolean): string;
  subcktName(subckt: GivenSubckt): string;
};

/** 部品の型番: `model=` → 値 → KiCad の記号の名前。 */
export const partNumberOf = (part: PartSpec, setting: SpiceSetting): string | null => {
  if (setting.model !== undefined) return setting.model;
  if (part.kind !== 'multi-terminal' || part.type !== KICAD) return part.kind === 'one-terminal' ? null : part.value;
  return part.kicadValue ?? part.value?.split('/')[1] ?? null;
};

const SHOWN_PINS = 24;
/** 図のピンの呼び名 (`nodes=` に書ける物)。 */
function pinWords(type: PartType, anchors: readonly string[]): string {
  const names = [...new Set(anchors.map((anchor) => pinRefName(type, anchor)))];
  return `${names.slice(0, SHOWN_PINS).join(' / ')}${names.length > SHOWN_PINS ? ' など' : ''}`;
}

export function placeSubckt(deck: SubcktDeck, part: MultiTerminalPart, subckt: GivenSubckt, setting: SpiceSetting, pinNode: PinNode): void {
  const name = safeToken(subckt.name);
  const type = partTypeOf(part);
  if (type === null) return deck.refuse(part, `渡された ${name} の .subckt をつなぐピンが分かりません`);
  if (part.type === KICAD && (kicadUnitOf(part.id, part.value)?.symbol.units ?? 1) > 1) {
    return deck.refuse(part, `ユニットに分かれた記号には、渡された .subckt を当てられません (${name})`);
  }
  const anchors = [...new Set(Object.values(type.pins ?? {}))];
  const words = pinWords(type, anchors);
  const order = subckt.pins.map(safeToken).join(' / ');
  const example = `spice: に ${part.id}: nodes=… と書き、.subckt の足の順 (${order}) に、つながる図のピンの名前をコンマで並べます (図のピン: ${words})`;
  const written = setting.nodes;
  if (written !== undefined && written.length !== subckt.pins.length) {
    return deck.refuse(part, `nodes= は ${written.length} 本ですが、${name} の .subckt の足は ${subckt.pins.length} 本です。${example}`);
  }
  const chosen = (written ?? subckt.pins).map((pin) => (written === undefined && /^\d+$/.test(pin) ? null : lookupPin(type, pin)));
  const missing = (written ?? subckt.pins).filter((_, index) => chosen[index] === null);
  if (missing.length > 0) {
    return deck.refuse(part, `${written === undefined ? `${name} の .subckt の足が、図のどのピンか決まりません` : `nodes= の ${missing.map(safeToken).join(' / ')} というピンが図にありません`}。${example}`);
  }
  const ends = chosen as readonly string[];
  if (new Set(ends).size < ends.length) return deck.refuse(part, `同じピンが 2 度出てきます。${example}`);
  const nodes = ends.map((anchor) => pinNode(part.id, anchor));
  const label = (anchor: string): string => safeToken(pinRefName(type, anchor));
  const loose = ends.filter((_, index) => nodes[index] === null);
  if (loose.length > 0) return deck.refuse(part, `つながっていないピンがあります: ${loose.map(label).join(' / ')}`);
  const stray = anchors.filter((anchor) => {
    const node = ends.includes(anchor) ? null : pinNode(part.id, anchor);
    return node !== null && !nodes.includes(node);
  });
  if (stray.length > 0) return deck.refuse(part, `${name} の .subckt に無いピンに線がつながっています: ${stray.map(label).join(' / ')}`);

  deck.add('X', part.id, `${nodes.join(' ')} ${deck.subcktName(subckt)}`);
  const at = (index: number): string => (index < 0 ? '0' : nodes[index] ?? '0');
  for (const [a, b] of subckt.conducts) deck.conducts.push([at(a), at(b)]);
  const pairs = subckt.pins.map((pin, index) => `${safeToken(pin)}=${label(ends[index] ?? '')}`).join('・');
  const dropped = subckt.dropped.length === 0 ? '' : `。計算に使わない鍵は落としました: ${subckt.dropped.map(safeToken).join(' / ')}`;
  deck.assume(`${part.id} は、渡された ${name} の .subckt で回します (.subckt の足=図のピン: ${pairs}${written === undefined ? '。名前が同じなので、それで結びました' : ''}。モデルの利用条件は、渡した人が確かめます${dropped})`, part.line);
}
