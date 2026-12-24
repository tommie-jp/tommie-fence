// 回路 (ネットの表) を circuit フェンスに置く。**線は交わらせない**。
//
// 置き方は 1 通り: 部品を置き、線を引くピンを外へ出して 1 段ずつ離し、その先に電源・GND・名前の付いた端子を付ける。
// 相手が 1 つだけのネットは、端子を挟まずに相手の部品へ直につなぐ。残りの部品は横に並べ、同じ名前の端子どうしでつなぐ
// (同じ名前の端子と電源記号は、離れていても 1 つのネットになる)。
import { voltsOf } from './kinds.mjs';

/** KiCad の 1 mm は番地でいくつか (2.54 mm = 0.25)。 */
export const CELLS_PER_MM = 0.25 / 2.54;
/** 外へ出した線の間隔と、曲げる所の刻み。 */
const ROW = 1;
const LANE = 0.25;
/** 2 端子の部品の長さと、図の右端 (これを越えたら次の段へ)。 */
const LENGTH = 2;
const RIGHT = 30;
const GAP = 2;
/** 字 1 つの幅の見積り (番地の目盛り)。部品の型番と、端子の名前。 */
const VALUE_CHAR = 0.085;
const PORT_CHAR = 0.13;

/** 図の題の長さの上限 (フェンスの決まり)。 */
const MAX_TITLE = 60;
/** 参照から付ける図の題。長い名前のコネクタは切る。 */
export const titleOf = (ref) => [...ref].slice(0, MAX_TITLE).join('');

const tidy = (value) => Number(value.toFixed(3));
const at = ([x, y]) => `${tidy(x)},${tidy(y)}`;
/** 番地で書ける所か (小数は 2 桁まで)。1.27 mm 刻みのピンの列は書けない。 */
const isWritable = (spot) => spot.every((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6);

/** ピンの出ている辺ごとの、外向き・並ぶ向きの向き。記号のピンの角度 (結ぶ端から胴へ) から決まる。 */
const SIDES = {
  0: { point: (out, along) => [-out, along] },
  180: { point: (out, along) => [out, along] },
  270: { point: (out, along) => [along, -out] },
  90: { point: (out, along) => [along, out] },
};

/** ネットの印 (電源・GND・端子) を 1 つ置く。`angle` は線が出てきた辺。上から GND へ、下から電源へ付けるときは 1 段横へ逃がす。 */
export function mark(net, spot, angle, nth) {
  const volts = voltsOf(net);
  const [x, y] = spot;
  const aside = (net === 'GND' && angle === 270) || (volts !== null && volts > 0 && angle === 90) || (volts !== null && volts < 0 && angle === 270);
  const end = aside ? [x + 0.5, y] : spot;
  const line = net === 'GND' ? `G${nth}: ground ${at(end)}` : volts === null ? `${net}: port ${at(end)}` : `${net}: ${volts > 0 ? 'vcc' : 'vee'} ${at(end)} ${Math.abs(volts)}V`;
  return { text: line, wires: aside ? [[spot, end]] : [] };
}

/** 線を引くピンの行き先の段と、曲げる列。上へ寄せる線は下のピンほど外、下へ寄せる線は上のピンほど外で曲げると交わらない。 */
export function fan(alongs) {
  const middle = alongs.reduce((sum, one) => sum + one, 0) / Math.max(1, alongs.length);
  const rows = alongs.map((along, index) => (alongs.length === 1 ? Math.round(along / 0.25) * 0.25 : Math.round((middle + (index - (alongs.length - 1) / 2) * ROW) / 0.25) * 0.25));
  const ups = alongs.flatMap((along, index) => (rows[index] < along ? [index] : []));
  const downs = alongs.flatMap((along, index) => (rows[index] > along ? [index] : []));
  const lanes = alongs.map((_along, index) => {
    if (ups.includes(index)) return ups.indexOf(index) + 1;
    return downs.includes(index) ? downs.length - downs.indexOf(index) : 0;
  });
  return { rows, lanes, width: Math.max(0, ...lanes) };
}

/** 記号の中ほどから外を向き、線の行く手に向かい合うピンがあるピン (2 連の可変抵抗) の、相手までの間 (mm)。無ければ null。 */
function gapOf(pin, body) {
  const way = pin.angle === 180 ? 1 : pin.angle === 0 ? -1 : 0;
  const gaps = body.filter((other) => way !== 0 && other.y === pin.y && Math.abs(other.angle - pin.angle) === 180).map((other) => (other.x - pin.x) * way).filter((gap) => gap > 0);
  return gaps.length === 0 ? null : Math.min(...gaps);
}

/** 向かい合うピンの線は、間の 4 割の所で上へ折る。 */
function dropped(id, pin, gap) {
  const from = [pin.x * CELLS_PER_MM, -pin.y * CELLS_PER_MM];
  const x = Number((from[0] + (pin.angle === 180 ? 0.4 : -0.4) * gap * CELLS_PER_MM).toFixed(2));
  const end = [x, from[1] - (pin.angle === 180 ? 2 : 4)];
  return [{ kind: 'wire', from: { id, write: pin.write, name: pin.name, spot: from, elbow: '-|' }, spots: [[x, from[1]], end] }, { kind: 'mark', net: pin.net, angle: 270, spots: [end] }];
}

/**
 * 部品 1 つ (ユニット 1 つ) を原点に置いた塊。`pins` は `{ write, name, x, y, angle, net, direct }` (mm、y は上向き。`write` は番号)。
 * `body` は、線を引かない物も入れたユニットの全部のピン (隣の塊を、そこへ重ねないため)。
 * 返す `items` は `{ kind, … }` の列で、番地は塊の原点から。
 */
export function placeUnit({ id, ref, type = 'kicad', pins, body = [] }) {
  const { inner = [], outer = [] } = Object.groupBy(pins, (pin) => (gapOf(pin, body) === null ? 'outer' : 'inner'));
  const items = [{ kind: 'part', id, ref, type, spots: [[0, 0]], body: body.map(({ x, y }) => [x * CELLS_PER_MM, -y * CELLS_PER_MM]) }];
  const sides = Object.keys(SIDES).map(Number).map((angle) => {
    const isAcross = angle === 0 || angle === 180;
    const some = outer.filter((pin) => pin.angle === angle)
      .map((pin) => ({ ...pin, out: (isAcross ? Math.abs(pin.x) : Math.abs(pin.y)) * CELLS_PER_MM, along: (isAcross ? -pin.y : pin.x) * CELLS_PER_MM }))
      .sort((a, b) => a.along - b.along);
    return { angle, isAcross, some, ...fan(some.map(({ along }) => along)) };
  });
  const sideRows = sides.filter(({ isAcross }) => isAcross).flatMap(({ rows }) => rows);
  for (const { angle, isAcross, some, rows, lanes, width } of sides) {
    if (some.length === 0) continue;
    const { point } = SIDES[angle];
    const quarter = (value) => Math.ceil(value / LANE - 1e-9) * LANE;
    // 左右の線は部品の型番の外で、上下の線は左右の段より外で曲げる。
    const reach = isAcross ? (width === 0 ? 0 : ref.split('/').at(-1).length * VALUE_CHAR) : Math.max(0, ...sideRows.map((row) => (angle === 90 ? row : -row)));
    const pinEnd = Math.max(...some.map(({ out }) => out));
    const base = quarter(isAcross ? pinEnd + reach : Math.max(pinEnd, reach));
    const names = Math.max(0, ...some.filter(({ net }) => net !== 'GND' && voltsOf(net) === null).map(({ net }) => net.length));
    const start = base + (width + 1) * LANE + quarter(Math.max(LANE, isAcross ? names * PORT_CHAR : 0));
    some.forEach((pin, index) => {
      const [row, lane] = [rows[index], base + lanes[index] * LANE];
      const first = point(start, row);
      const bends = row === pin.along ? [] : [point(lane, pin.along), point(lane, row)];
      items.push({ kind: 'wire', from: { id, write: pin.write, name: pin.name, spot: point(pin.out, pin.along), elbow: isAcross ? '-|' : '|-' }, spots: [...bends, first] });
      if (pin.direct === undefined) items.push({ kind: 'mark', net: pin.net, angle, spots: [first] });
      else {
        const last = point(start + LENGTH, row);
        const { part, isTurned, far } = pin.direct;
        items.push({ kind: 'two', part, spots: isTurned ? [last, first] : [first, last] }, { kind: 'mark', net: far, angle, spots: [last] });
      }
    });
  }
  return [...items, ...inner.flatMap((pin) => dropped(id, pin, gapOf(pin, body)))];
}

/** 縦に置いた 2 端子の部品 1 つの塊。GND と − の電源を下にする。 */
export function placeTwo(part) {
  const [first, second] = part.nets;
  const isLow = (net) => net === 'GND' || (voltsOf(net) ?? 0) < 0;
  const isTurned = isLow(first) && !isLow(second);
  const [top, bottom] = [[0, 0], [0, LENGTH]];
  const [start, end] = [[0, -0.5], [0, LENGTH + 0.5]];
  return [
    { kind: 'two', part, spots: isTurned ? [bottom, top] : [top, bottom] },
    { kind: 'wire', spots: [top, start] }, { kind: 'wire', spots: [bottom, end] },
    { kind: 'mark', net: isTurned ? second : first, angle: 270, spots: [start] },
    { kind: 'mark', net: isTurned ? first : second, angle: 90, spots: [end] },
  ];
}

/** 塊を左から並べ、右端を越えたら次の段へ送る。 */
export function shelve(blocks) {
  let [x, y, tall] = [1, 1, 0];
  return blocks.flatMap((items) => {
    const spots = items.flatMap((item) => [...item.spots, ...(item.kind === 'part' ? [[-1.5, -1.5], [1.5, 1.5], ...item.body] : [])]);
    const [left, right] = [Math.min(...spots.map(([a]) => a)), Math.max(...spots.map(([a]) => a))];
    const [top, bottom] = [Math.min(...spots.map(([, b]) => b)), Math.max(...spots.map(([, b]) => b))];
    if (x > 1 && x + right - left > RIGHT) [x, y, tall] = [1, y + tall + GAP, 0];
    const quarter = (value) => Math.ceil(value * 4 - 1e-9) / 4;
    const [dx, dy] = [quarter(x - left), quarter(y - top)];
    x += quarter(right - left) + GAP;
    tall = Math.max(tall, quarter(bottom - top));
    const move = ([a, b]) => [a + dx, b + dy];
    return items.map((item) => ({ ...item, spots: item.spots.map(move), ...(item.from?.spot === undefined ? {} : { from: { ...item.from, spot: move(item.from.spot) } }) }));
  });
}

/**
 * 並べた塊をフェンスの字にする。ピンの書き方は番号と名前を 1 本おきに替える (どちらで書いても同じネットになるはず)。
 * 同じ名前のピンが何本もあるときは、番号で書く (`name` が無い)。番地で書いた線はピンにつながらない。
 */
export function sourceOf(items, { title, spice = [] }) {
  const [parts, wires] = [[], []];
  let [count, marks] = [0, 0];
  for (const item of items) {
    if (item.kind === 'part') parts.push(`${item.id}: ${item.type} ${at(item.spots[0])} ${item.ref}`.trimEnd());
    else if (item.kind === 'two') parts.push(`${item.part.id}: ${item.part.type} ${item.spots.map(at).join(' ')}${item.part.value === '' ? '' : ` ${item.part.value}`}`);
    else if (item.kind === 'mark') {
      const { text, wires: more } = mark(item.net, item.spots[0], item.angle, marks += 1);
      parts.push(text);
      wires.push(...more.map((spots) => spots.map(at).join(' -- ')));
    } else {
      const { from } = item;
      count += from === undefined ? 0 : 1;
      const head = from === undefined ? [] : [`${from.id}.${count % 2 === 0 && from.name !== undefined ? from.name : from.write}`];
      // 長さ 0 の区間は書かない (同じ番地の間の線は、エラーになる)。
      const spots = item.spots.map(at).filter((spot, index, all) => spot !== all[index - 1]);
      // 最初の曲がり角が番地で書けなければ、角を書かずに折れる線 (`-|`) で次の点へつなぐ。
      const isBent = from !== undefined && spots.length > 1 && !isWritable(item.spots[0]);
      if (isBent) wires.push(`${head[0]} ${from.elbow} ${spots.slice(1).join(' -- ')}`);
      else if (head.length + spots.length > 1) wires.push([...head, ...spots].join(' -- '));
    }
  }
  return [`title: ${title}`, 'parts:', ...parts.map((line) => `  ${line}`), 'wires:', ...wires.map((line) => `  - ${line}`),
    ...(spice.length === 0 ? [] : ['spice:', ...spice.map((line) => `  ${line}`)]), ''].join('\n');
}
