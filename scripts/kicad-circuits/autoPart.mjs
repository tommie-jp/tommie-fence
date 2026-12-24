// どの記号にも自動で回路を付ける (kicad:every)。**ピンの役割は KiCad の記号から取る**ので、資料との突き合わせにはならない。
// 見るのは、全部のピンが回路の中で正しくつながるか。資料と突き合わせた部品は `parts.mjs` にある。
import { plain } from './roles.mjs';

/** 1 枚の図でつなぐピン (重なったピンは 1 つに数える) の上限。大きい部品は、何枚かに分けて全部のピンをつなぐ。 */
export const FIGURE_PINS = 60;

const IS_GROUND = /GND|VSS|VEE|GROUND|^V-$|^VCC-$|^-|EPAD|^EP$|^PAD$|^COM$/i;

/** 同じ番号のピンと、同じ場所に重なったピンを 1 つの組にする (KiCad ではつながっている)。組は `{ unit, pins }`。 */
function groupsOf(pins) {
  const parent = pins.map((_, index) => index);
  const rootOf = (index) => (parent[index] === index ? index : rootOf(parent[index]));
  // ユニット 0 のピンは、どのユニットの図にも出る。
  const isStacked = (a, b) => a.x === b.x && a.y === b.y && (a.unit === b.unit || a.unit === 0 || b.unit === 0);
  for (const same of [Map.groupBy(pins.keys(), (index) => pins[index].number), Map.groupBy(pins.keys(), (index) => `${pins[index].x},${pins[index].y}`)]) {
    for (const some of same.values()) {
      some.forEach((index, nth) => some.slice(0, nth).filter((other) => pins[other].number === pins[index].number || isStacked(pins[other], pins[index])).forEach((other) => {
        parent[rootOf(index)] = rootOf(other);
      }));
    }
  }
  return [...Map.groupBy(pins.keys(), rootOf).values()].map((some) => ({ unit: Math.max(...some.map((index) => pins[index].unit)), pins: some.map((index) => pins[index]) }));
}

/** 組の役割。電源の入力は電源か GND へ、残りは 1 つずつ別の端子へ。 */
function roleOf({ pins }, nth) {
  if (pins.every(({ electrical }) => electrical === 'no_connect')) return 'NC';
  const power = pins.find(({ electrical }) => electrical === 'power_in');
  if (power === undefined || pins.some(({ electrical }) => electrical === 'power_out')) return `P${nth + 1}`;
  return IS_GROUND.test(plain(power.name)) ? 'GND' : 'VCC';
}

/** 記号 1 つ分の部品の表の行。大きければ複数。つなぐピンが無ければ空。 */
export function autoPartsOf(symbol, limit = FIGURE_PINS) {
  const groups = groupsOf(symbol.pins).map((group, nth) => ({ ...group, role: roleOf(group, nth) })).filter(({ role }) => role !== 'NC').sort((a, b) => a.unit - b.unit);
  const isPair = groups.length === 2 && groups.every(({ role }) => role.startsWith('P'));
  const count = Math.ceil(groups.length / limit);
  return Array.from({ length: count }, (_, index) => groups.slice(index * limit, (index + 1) * limit)).map((some) => ({
    kind: isPair ? 'through' : 'box', isPartial: true, source: null,
    pins: some.flatMap(({ role, pins }) => [...new Set(pins.map(({ number }) => number))].map((number) => `${number}:${role}`)).join(' '),
  }));
}
