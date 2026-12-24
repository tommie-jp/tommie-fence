// 記号 1 つの全部のピンに線を引き、ネットリストと図の線の端を確かめる (kicad:nets の中身)。
//
// ピン 1 本ごとに相手の抵抗を 1 本置き、`U1.番号 -- 抵抗の端` と書く。正解は記号の字から直に数える:
// - つながるのは、その番号のピンと、**同じ場所に重なったピン**だけ (KiCad のネットリストと同じ。離れたピンとは混ざらない)
// - 図の線は、その番号のピンの結ぶ端から出る (向きを回しても)
import { inKicadUnit, readKicadSymbol, withCards } from '../../packages/fence-kit/src/index.ts';
import { compileCircuit } from '../../packages/circuit-fence/src/core/index.ts';
import { kicadChipOf, kicadUnitOf } from '../../packages/circuit-fence/src/core/kicadPart.ts';
import { cardsOf, expandNumber, idOf, LETTERS, TURNS } from './checks.mjs';
import { linesOf } from './svgShapes.mjs';

export const WIRING = {
  error: '線を引いた図が読めない (エラー・例外)',
  net: 'ネットリストが違う (つながらない・別のピンと混ざる・違うピンの名前で出る)',
  end: '図の線が、そのピンの結ぶ端から出ていない',
};

/** 図 1 枚に引く線の数。部品の上限 (200 個) に、記号と相手の抵抗が収まる数。 */
const WIRES = 190;
/** 相手の抵抗を 1 段に並べる数 (番地の列は 99 まで。1 本に 2 列)。 */
const PER_ROW = 49;
/** 記号を置く番地。相手の抵抗 (1〜7 の行) から離す。 */
const CENTRE = 50;
/** 番地の 1 (既定の間隔 = 2 cm) と KiCad の 1 mm を pt で。 */
const CELL = 2 * (72.27 / 2.54);
const PT_PER_MM = CELL / 4 / 2.54;
/** 線の端のずれを許す幅 (pt)。座標の丸めのぶん。 */
const SLACK = 0.05;

/** 記号の上の点 (mm、y は上) が来る、図の上の点 (pt、y は下)。**描き手の関数を借りずに**数える。 */
export function spotOf(x, y, { rotate, mirror }) {
  let [right, up] = [mirror ? -x : x, y];
  for (let turned = 0; turned < rotate; turned += 90) [right, up] = [up, -right];
  return [(CENTRE - 1) * CELL + right * PT_PER_MM, (CENTRE - 1) * CELL - up * PT_PER_MM];
}

const isNear = ([x, y], [a, b]) => Math.hypot(x - a, y - b) <= SLACK;
const same = (one, other) => one.length === other.length && one.every((value) => other.includes(value));

/** 線を引いた図の原稿。`pins` は `{ write }` (ピンの書き方) の列で、相手は並びの順に R1・R2…。 */
export function sourceOf(id, ref, words, pins) {
  const ends = pins.map((_pin, index) => [1 + (index % PER_ROW) * 2, 1 + Math.floor(index / PER_ROW) * 2]);
  const text = ['parts:', `  ${id}: kicad ${CENTRE},${CENTRE} ${words === '' ? '' : `${words} `}${ref}`,
    ...ends.map(([col, row], index) => `  R${index + 1}: resistor ${col},${row} ${col + 1},${row}`),
    'wires:', ...pins.map(({ write }, index) => `  - ${id}.${write} -- ${ends[index].join()}`), ''].join('\n');
  return { text, ends: ends.map(([col, row]) => [(col - 1) * CELL, (row - 1) * CELL]) };
}

/** ネットリストの食い違い。`pins` の `spot` が同じ物だけが、同じネットに入るはず。 */
export function netTroubles(id, pins, netlist) {
  const netOf = new Map(netlist.flatMap(({ refs }) => refs.map((one) => [one, refs])));
  return pins.flatMap(({ write, spot }, index) => {
    const refs = netOf.get(`R${index + 1}.1`);
    if (refs === undefined) return [`${write} の線がネットに無い`];
    const mates = pins.flatMap((pin, at) => (pin.spot === spot ? [{ ...pin, at }] : []));
    const wanted = [...mates.map(({ at }) => `R${at + 1}.1`), ...new Set(mates.map(({ name }) => `${id}.${name}`))];
    return same(refs, wanted) ? [] : [`${write} は ${wanted.join(' ')} のはずが ${refs.join(' ')}`];
  });
}

/** 図の線の端の食い違い。相手の抵抗の端から出る線の、もう一方の端がピンの結ぶ端に来るはず。 */
export function endTroubles(pins, ends, turn, svg) {
  const lines = linesOf(svg).map((line) => [line[0], line.at(-1)]);
  return pins.flatMap(({ write, pin }, index) => {
    const tip = spotOf(pin.x, pin.y, turn);
    return lines.some(([a, b]) => (isNear(a, ends[index]) && isNear(b, tip)) || (isNear(b, ends[index]) && isNear(a, tip))) ? [] : [`${write}`];
  });
}

/**
 * ユニットのピンを、線を引く順に。番号で書く (番号を別のピンに譲ったピンは名前で)。
 * `name` はネットリストに出るはずの呼び名、`isBack` はその呼び名を線に書けば同じピンに戻るか。
 */
function pinsOf(id, ref, symbol, index) {
  const { pins } = kicadUnitOf(id, ref);
  const chip = kicadChipOf(id, ref);
  const taken = new Map();
  const sorted = inKicadUnit(symbol.pins, index + 1).map((pin, at) => ({ pin, placed: pins[at], spot: `${pin.x},${pin.y}` }));
  // 同じ番号が離れて 2 本あれば、番号は見えているほうの物 (01-syntax.md の決め)。
  for (const { pin, spot } of [...sorted].sort((a, b) => Number(a.pin.hidden) - Number(b.pin.hidden))) {
    for (const number of expandNumber(pin.number)) if (!taken.has(number)) taken.set(number, spot);
  }
  return sorted.flatMap(({ pin, placed, spot }) => {
    const number = expandNumber(pin.number).find((one) => taken.get(one) === spot);
    if (number === undefined && !placed.isNamed) return [];
    const name = chip.pinNames[placed.anchor];
    return [{ write: number ?? placed.id, pin, spot, name, isBack: chip.pins[name] === placed.anchor }];
  });
}

/** 記号 1 つ。向きは 8 通りを順に使う (ネットは向きに依らないので、線の端を見るために 1 枚ごとに替える)。 */
export function wireUp(ref, symbols) {
  const [library, name] = ref.split('/');
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) return { ref, figures: 0, wires: 0, left: 0, findings: [] };
  const cards = cardsOf(library, name, symbols);
  const found = new Map();
  const add = (check, troubles, at) => {
    if (troubles.length === 0) return;
    const was = found.get(check);
    found.set(check, was === undefined ? { check, count: troubles.length, detail: troubles[0], at } : { ...was, count: was.count + troubles.length });
  };
  let [figures, wires, left] = [0, 0, 0];
  /** 最初の向き。1 枚だけの記号も 8 通りに散るよう、名前から決める。 */
  const first = [...ref].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  for (let index = 0; index < Math.min(read.value.units, LETTERS); index += 1) {
    const id = idOf(read.value, index);
    const all = withCards(cards, () => pinsOf(id, ref, read.value, index));
    left += inKicadUnit(read.value.pins, index + 1).length - all.length;
    add('net', all.filter(({ isBack }) => !isBack).map(({ write, name }) => `${write} の呼び名 ${name} を書いても、そのピンに戻らない`), { id, words: '' });
    // 見せるピンと隠れたピンが離れて並ぶので、重なったピンを隣どうしにしてから切る。
    const sorted = [...Map.groupBy(all, ({ spot }) => spot).values()].flat();
    for (let start = 0; start < sorted.length; start += WIRES) {
      const pins = sorted.slice(start, start + WIRES);
      const turn = TURNS[(first + figures) % TURNS.length];
      const at = { id, words: turn.words };
      figures += 1;
      wires += pins.length;
      const { text, ends } = sourceOf(id, ref, turn.words, pins);
      let result;
      try {
        result = compileCircuit(text, { cards });
      } catch (error) {
        add('error', [`例外: ${error instanceof Error ? error.message : String(error)}`], at);
        continue;
      }
      if (result.errors.length > 0 || result.svg === null) {
        add('error', [result.errors[0]?.message ?? '図がありません'], at);
        continue;
      }
      add('net', netTroubles(id, pins, result.netlist), at);
      add('end', endTroubles(pins, ends, turn, result.svg), at);
    }
  }
  return { ref, figures, wires, left, findings: [...found.values()] };
}
