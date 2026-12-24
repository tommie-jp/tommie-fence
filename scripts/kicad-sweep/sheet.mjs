// 記号を、いろいろな向きで 1 枚の KiCad の回路図 (.kicad_sch) に並べる。KiCad に回した図を描かせるため。
//
// `kicad-cli sym export svg` は回さない図しか書き出さない。回路図に向きを付けて置けば、KiCad の回し方で描く。
// 記号ごとに離して置き、描き上がった SVG を座標で切り分ける (どこに置いたかが分かるので、重ね方を探さずに比べられる)。
import { kicadPlainName } from '../../packages/fence-kit/src/index.ts';

/** 記号のまわりに空ける幅 (mm)。字のはみ出しと、隣の記号との取り違えを防ぐ。 */
const MARGIN = 10;
/** 1 段の幅 (mm)。越えたら次の段へ。KiCad の座標は 32 ビットなので、紙の外へも広く置ける。 */
const SHELF = 4000;
/** KiCad が座標を丸める刻み (1.27 mm) にそろえる。 */
const GRID = 1.27;
/** 字 1 つの幅 (字の大きさの何倍か)。広めに見る。 */
const WIDE = 1.2;

/**
 * こちらの向き (反転してから時計回り) → KiCad の書き方。KiCad の角度は反時計回りで、反転は回したあとに掛かる。
 * 555 の番号の並ぶ所を KiCad 10 に描かせて確かめた (12 通りのうち、当たるのはこの 1 つずつだけ)。
 */
export const placedAs = ({ rotate, mirror }) => (mirror ? { angle: rotate, mirror: '(mirror y)' } : { angle: (360 - rotate) % 360, mirror: '' });

/** 原点から、記号の線と字の届く所まで (mm)。向きに依らないよう、縦横の大きいほう。 */
export function reachOf(symbol) {
  const text = (words, size) => Math.max(...words.split('\n').map((line) => [...kicadPlainName(line)].length)) * size * WIDE;
  const pins = symbol.pins.map((pin) => Math.max(Math.abs(pin.x), Math.abs(pin.y)) + pin.length + Math.max(text(pin.name, pin.nameSize), text(pin.number, GRID)));
  const graphics = symbol.graphics.map((graphic) => {
    if (graphic.kind === 'circle') return Math.max(...graphic.centre.map(Math.abs)) + graphic.radius;
    if (graphic.kind === 'text') return Math.max(...graphic.at.map(Math.abs)) + text(graphic.text, graphic.size);
    const points = graphic.points ?? (graphic.kind === 'arc' ? [graphic.start, graphic.mid, graphic.end] : [graphic.from, graphic.to]);
    return points.reduce((most, [x, y]) => Math.max(most, Math.abs(x), Math.abs(y)), 0) * (graphic.kind === 'arc' ? 2 : 1);
  });
  return [...pins, ...graphics].reduce((most, one) => Math.max(most, one), 0) + MARGIN;
}

/** `{ reach, … }` の列を段に並べ、置き場 (`centre`) と升 (`left` `right` `top` `bottom`) を付ける。 */
export function shelve(items) {
  const cells = [];
  let [x, y, tall] = [0, 0, 0];
  for (const item of items) {
    const half = Math.ceil(item.reach / GRID) * GRID;
    if (x > 0 && x + 2 * half > SHELF) [x, y, tall] = [0, y + tall, 0];
    cells.push({ ...item, centre: [x + half, y + half], left: x, right: x + 2 * half, top: y, bottom: y + 2 * half });
    x += 2 * half;
    tall = Math.max(tall, 2 * half);
  }
  return cells;
}

const uuidOf = (index) => `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
const escaped = (text) => text.replaceAll('\\', '\\\\').replaceAll('"', '\\"');

/** 回路図に埋める記号の字。`(symbol "名前" …)` を、`冊:名前` に替えて取り出す。 */
function embedded(library, name, text) {
  const head = `(symbol "${escaped(name)}"`;
  const start = text.indexOf(head);
  if (start < 0) throw new Error(`${library}/${name} の字が見つかりません`);
  return `(symbol "${library}:${escaped(name)}"${text.slice(start + head.length, text.trimEnd().lastIndexOf(')'))}`;
}

/** 升 (`name` `unit` `turn` `centre`) を並べた回路図の字。名札と型番は隠す。 */
export function sheetOf(library, cells, symbols) {
  const hidden = '(effects (font (size 1.27 1.27)) (hide yes))';
  const placed = cells.map(({ name, unit, turn, centre: [x, y] }, index) => {
    const { angle, mirror } = placedAs(turn);
    const at = `${x.toFixed(2)} ${y.toFixed(2)}`;
    return `(symbol (lib_id "${library}:${escaped(name)}") (at ${at} ${angle}) ${mirror} (unit ${unit}) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid "${uuidOf(index + 1)}")`
      + ` (property "Reference" "U${index + 1}" (at ${at} 0) ${hidden}) (property "Value" "V" (at ${at} 0) ${hidden}))`;
  });
  const library_ = [...new Set(cells.map(({ name }) => name))].map((name) => embedded(library, name, symbols.get(name)));
  return `(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0") (uuid "${uuidOf(0)}") (paper "A4")\n`
    + `(lib_symbols ${library_.join('\n')})\n${placed.join('\n')}\n(sheet_instances (path "/" (page "1"))))\n`;
}

/** 描き上がった線と字 (`drawnOf` の答え) を、升ごとに分ける。どの升にも入らない物があれば投げる (黙って捨てない)。 */
export function split(cells, { lines, texts }) {
  const shelves = [...Map.groupBy(cells, ({ top }) => top).entries()]
    .map(([top, row]) => ({ top, bottom: Math.max(...row.map(({ bottom }) => bottom)), row, parts: row.map(() => ({ lines: [], texts: [] })) }));
  const partAt = (x, y) => {
    const shelf = shelves.find(({ top, bottom }) => y >= top && y < bottom);
    const index = shelf?.row.findIndex(({ left, right }) => x >= left && x < right) ?? -1;
    if (index < 0) throw new Error(`どの記号の升にも入らない物があります (${x.toFixed(1)}, ${y.toFixed(1)} mm)`);
    return shelf.parts[index];
  };
  for (const line of lines) partAt(...line[0]).lines.push(line);
  for (const text of texts) partAt(text.x, text.y).texts.push(text);
  return shelves.flatMap(({ row, parts }) => row.map((cell, index) => ({ ...cell, drawn: parts[index] })));
}
