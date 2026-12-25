import { cutSpots, distinctWires, isOn, placedPins, powerNetOf } from './placed.ts';
import { spotKey } from './sheet.ts';
import type { LibPin, Mm, Sheet } from './sheet.ts';

/**
 * 図面のつながりを、**KiCad の決まりで**数える (52 の docs/215)。書き出した字を読み戻して、元の図と比べるのに使う。
 *
 * - 線の端どうし・ピンどうし・線の端とピンは、同じ場所にあればつながる
 * - 線の途中は、`cutSpots` の所だけがつながる (ピンが乗っているだけではつながらない)
 * - 名前が同じ名札と電源の印は、種類 (ローカル・グローバル・階層) が違ってもつながる
 * - 同じ番号のピン (`isJumper`) や、並べたピン (`jumpers`) が中でつながっていると書いてある記号では、そのピンどうしもつながる
 * - 種類が「つながない」(`no_connect`) のピンは、線が来ていてもどのネットにも入らない (呼ぶ側が端から外す)
 * - 記号の隠れた電源のピンは、線が来ていても、ピンの名前のネットにつながる
 */
export type SheetNets = {
  /** その場所のまとまり。何も無い所は、その場所だけのまとまり。 */
  readonly rootOf: (spot: Mm) => string;
  /** 名前のまとまり。その名前の物が無ければ、名前だけのまとまり。 */
  readonly rootOfName: (name: string) => string;
  /** 名札か電源の印に、その名前があるか。 */
  readonly hasName: (name: string) => boolean;
  /** 線・名札・電源の印・2 本目のピンが来ている所か。 */
  readonly isTouched: (spot: Mm) => boolean;
  /** ピンの結ぶ端のある場所。 */
  readonly pinSpots: ReadonlySet<string>;
};

const named = (name: string): string => `name ${name}`;

/** `hasHidden: false` なら、隠れた電源のピンが名前でつながる分を数えない。 */
export function sheetNets(sheet: Sheet, options: { readonly hasHidden?: boolean } = {}): SheetNets {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    for (let next = parent.get(root); next !== undefined && next !== root; next = parent.get(root)) root = next;
    parent.set(key, root);
    return root;
  };
  const union = (one: string, other: string): void => { parent.set(find(one), find(other)); };

  const wires = distinctWires(sheet);
  for (const [from, to] of wires) union(spotKey(from), spotKey(to));
  const cuts = new Map(cutSpots(sheet).map((at) => [spotKey(at), at]));
  for (const [key, at] of cuts) for (const wire of wires) if (isOn(wire, at)) union(key, spotKey(wire[0]));

  const [names, touched] = [new Set<string>(), new Set([...sheet.wires.flat().map(spotKey), ...cuts.keys()])];
  const name = (at: Mm, text: string): void => {
    names.add(text);
    touched.add(spotKey(at));
    union(spotKey(at), named(text));
  };
  for (const { text, at } of sheet.labels) name(at, text);
  const pinCounts = new Map<string, number>();
  for (const symbol of sheet.symbols) {
    const found = sheet.library.get(symbol.shape);
    if (found === undefined) continue;
    const pins = placedPins(found, symbol);
    // 仮の番号は、図面では番号の無いピン。KiCad は、番号の無いピンどうしを同じ番号と見る。
    const numberOf = ({ number }: LibPin): string => (found.madeNumbers.includes(number) ? '' : number);
    for (const { at } of pins) pinCounts.set(spotKey(at), (pinCounts.get(spotKey(at)) ?? 0) + 1);
    if (found.isJumper) {
      const twins = new Map<string, Mm>();
      for (const { pin, at } of pins) {
        union(spotKey(at), spotKey(twins.get(numberOf(pin)) ?? at));
        twins.set(numberOf(pin), at);
      }
    }
    for (const group of found.jumpers) {
      const [head, ...others] = pins.filter(({ pin }) => group.includes(numberOf(pin)));
      if (head !== undefined) for (const { at } of others) union(spotKey(head.at), spotKey(at));
    }
    const [first] = pins;
    if (found.isPower) {
      const net = powerNetOf(sheet, found, symbol);
      if (net !== null && first !== undefined) name(first.at, net);
    } else if (options.hasHidden !== false) {
      for (const { pin, at } of pins) if (pin.hiddenNet !== null) union(spotKey(at), named(pin.hiddenNet));
    }
  }
  return {
    rootOf: (at) => find(spotKey(at)), rootOfName: (name) => find(named(name)), hasName: (name) => names.has(name),
    isTouched: (at) => touched.has(spotKey(at)) || (pinCounts.get(spotKey(at)) ?? 0) > 1, pinSpots: new Set(pinCounts.keys()),
  };
}
