// 同じ回路を KiCad に渡し、KiCad が出したネットリストと検査 (ERC) を見る (kicad:circuits の段 3。Docker が要る)。
//
// 渡すのは図そのもの: 部品の置き場と線の座標を、番地から mm に直して .kicad_sch に書く。**線の端が KiCad のピンの場所に
// 届いていなければ、KiCad のネットリストでは切れる** — こちらのピンの場所が正しいことまで確かめられる。
// 回路は 1 枚に縦に並べ、大きくなりすぎない所で次の図面に分ける。名前は回路ごとに番号を付けて分ける。
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inKicadUnit, kicadParentOf, kicadPinNumbers, kicadUnitId } from '../../packages/fence-kit/src/index.ts';
import { kicadCli } from '../kicad-sweep/container.mjs';
import { voltsOf } from './kinds.mjs';
import { CELLS_PER_MM, mark } from './layout.mjs';

export const KICAD_CHECKS = {
  netlist: 'KiCad のネットリストで、つながりが違う',
  erc: 'KiCad の検査 (ERC) が誤りと言う',
};

/** 表と比べる検査。KiCad に渡さなかったときは KiCad の分を外す (外さないと、控えた指摘が「減った」になる)。 */
export const withKicad = (checks, isAsked) => (isAsked ? { ...checks, ...KICAD_CHECKS } : checks);

const MM = 1 / CELLS_PER_MM;
/** 回路と回路の間 (番地の目盛り)。 */
const GAP = 6;
/** 周りの 2 端子の部品に使う記号。結線だけを見るので、どれも同じ物でよい。中心から 3.81 mm の所にピンがある。 */
const BODY = 'Device/R';
const PIN_OUT = 3.81;
/** 名前を付けた端子 (port) に置く記号。外へつながる所なので、入力ピンだけのネットを「何も来ていない」と言わせない。 */
const PORT = 'Connector/TestPoint';
const FLAG = 'power/PWR_FLAG';
/** 図面に必ず埋める、周りの記号。 */
export const AROUND = [BODY, PORT, FLAG];

const uuidOf = (index) => `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
const escaped = (text) => text.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
const HIDDEN = '(effects (font (size 1.27 1.27)) (hide yes))';

/** 図面に埋める記号の字。派生の記号は、親の字を子の名前にして埋める (ピンは親と同じ)。 */
function embedded(ref, symbols) {
  const [library, name] = ref.split('/');
  let [root, text] = [name, symbols.get(name)];
  for (let parent = kicadParentOf(text); parent !== undefined; parent = kicadParentOf(text)) [root, text] = [parent, symbols.get(parent)];
  const head = `(symbol "${escaped(root)}"`;
  const start = text.indexOf(head);
  if (start < 0) throw new Error(`${ref} の字が見つかりません`);
  const body = text.slice(start + head.length, text.trimEnd().lastIndexOf(')')).replaceAll(`(symbol "${escaped(root)}_`, `(symbol "${escaped(name)}_`);
  return `(symbol "${library}:${escaped(name)}"${body}`;
}

/** 回路の中の名前 (`U1` `U1A` `R12`) → 図面で 1 つだけの名前。 */
const refOf = (id, nth) => {
  const [, letters, digits] = /^([A-Z]+)(\d+)/.exec(id);
  return `${letters}${nth * 100 + Number(digits)}`;
};
const netOf = (net, nth) => `N${nth}_${net}`;

/** 図面の字を貯める入れ物を作る。 */
function sheet() {
  const [rows, root] = [[], uuidOf(0)];
  let count = 0;
  const next = () => uuidOf(count += 1);
  const at = ([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`;
  return {
    rows,
    // 値にも図面で 1 つだけの名前を書く。電源の記号は**値がネットの名前**で、同じ値だと隣の回路とつながる。
    symbol: (ref, name, spot, { unit = 1, angle = 0 } = {}) => rows.push(
      `(symbol (lib_id "${ref.replace('/', ':')}") (at ${at(spot)} ${angle}) (unit ${unit}) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid "${next()}")`
      + ` (property "Reference" "${name}" (at ${at(spot)} 0) ${HIDDEN}) (property "Value" "${name}" (at ${at(spot)} 0) ${HIDDEN})`
      + ` (instances (project "circuits" (path "/${root}" (reference "${name}") (unit ${unit})))))`),
    wire: (from, to) => at(from) !== at(to) && rows.push(`(wire (pts (xy ${at(from)}) (xy ${at(to)})) (stroke (width 0) (type default)) (uuid "${next()}"))`),
    label: (net, spot) => rows.push(`(global_label "${net}" (shape passive) (at ${at(spot)} 0) (effects (font (size 1.27 1.27))) (uuid "${next()}"))`),
    open: (spot) => rows.push(`(no_connect (at ${at(spot)}) (uuid "${next()}"))`),
  };
}

/** 回路 1 つを図面に足す。`down` は上からの置き場 (番地の目盛り)。 */
function draw(page, { items, symbol, circuit }, nth, down) {
  const mm = ([x, y]) => [x * MM, (y + down) * MM];
  const kindsOn = Map.groupBy(symbol.pins, (pin) => circuit.nets.get(pin.number));
  const isOn = (net, kinds) => (kindsOn.get(net) ?? []).some(({ electrical }) => kinds.includes(electrical));
  const isRail = (net) => net === 'GND' || voltsOf(net) !== null;
  // 電源のピンがある (か、電源の) ネットで、電気を出すピンが無ければ、外から電気が来る印を 1 つ付ける。
  const fed = new Set([...kindsOn.keys()].filter((net) => net != null && (isOn(net, ['power_in']) || (isRail(net) && isOn(net, ['input']))) && !isOn(net, ['power_out', 'output'])));
  const ports = new Set();
  for (const [index, item] of items.entries()) {
    const spots = item.spots.map(mm);
    if (item.kind === 'part') {
      const unit = symbol.units === 1 ? 1 : kicadUnitId(item.id).unit;
      page.symbol(item.ref, refOf(item.id, nth), spots[0], { unit });
      // つながないピンには、つながない印を付ける (ERC に「忘れた」と言わせない)。
      const open = inKicadUnit(symbol.pins, unit).filter((pin) => (circuit.nets.get(pin.number) ?? null) === null);
      for (const spot of new Set(open.map((pin) => `${spots[0][0] + pin.x} ${spots[0][1] - pin.y}`))) page.open(spot.split(' ').map(Number));
    } else if (item.kind === 'two') {
      const [[x1, y1], [x2, y2]] = spots;
      const length = Math.hypot(x2 - x1, y2 - y1);
      const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
      const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
      // 1 番のピンは、回さなければ上。KiCad の角度は反時計回り。
      page.symbol(BODY, refOf(item.part.id, nth), [cx, cy], { angle: uy > 0.5 ? 0 : uy < -0.5 ? 180 : ux > 0 ? 90 : 270 });
      page.wire(spots[0], [cx - ux * PIN_OUT, cy - uy * PIN_OUT]);
      page.wire([cx + ux * PIN_OUT, cy + uy * PIN_OUT], spots[1]);
    } else if (item.kind === 'mark') {
      const { wires } = mark(item.net, item.spots[0], item.angle, index);
      const ends = wires.map((wire) => wire.map(mm));
      for (const [from, to] of ends) page.wire(from, to);
      const end = ends[0]?.[1] ?? spots[0];
      page.label(netOf(item.net, nth), end);
      if (fed.delete(item.net)) page.symbol(FLAG, `#FLG${nth * 100 + fed.size}`, end);
      else if (!isRail(item.net) && !ports.has(item.net)) page.symbol(PORT, `TP${nth * 100 + ports.size}`, end);
      ports.add(item.net);
    } else {
      const all = item.from === undefined ? spots : [mm(item.from.spot), ...spots];
      for (const [step, spot] of all.slice(1).entries()) page.wire(all[step], spot);
    }
  }
}

/** 回路を縦に並べた図面の字。`symbolsOf` は冊の名前 → 記号の字の表。 */
export function sheetOf(figures, symbolsOf) {
  const page = sheet();
  let down = 0;
  figures.forEach((figure, index) => {
    draw(page, figure, index + 1, down);
    down += Math.ceil(Math.max(...figure.items.flatMap(({ spots, body = [] }) => [...spots, ...body.map(([, y]) => [0, spots[0][1] + y])].map(([, y]) => y)))) + GAP;
  });
  const used = [...new Set([...AROUND, ...figures.map(({ ref }) => ref)])];
  return `(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0") (uuid "${uuidOf(0)}") (paper "A0")\n`
    + `(lib_symbols ${used.map((ref) => embedded(ref, symbolsOf(ref.split('/')[0]))).join('\n')})\n${page.rows.join('\n')}\n(sheet_instances (path "/" (page "1"))))\n`;
}

/** KiCad のネットリスト (S 式) → ネットごとの `部品.番号` の並び。つながない印のピンだけのネットと、端子の印 (`TP`) は除く。 */
export function netsOf(text) {
  return text.slice(text.indexOf('(nets')).split(/\(net\s/).slice(1)
    .filter((net) => !/\(name "unconnected-/.test(net))
    .map((net) => [...net.matchAll(/\(node\s+\(ref "([^"]+)"\)\s+\(pin "([^"]+)"\)/g)].filter(([, ref]) => !ref.startsWith('TP')).map(([, ref, pin]) => `${ref}.${pin}`).sort().join(' '))
    .filter((net) => net !== '');
}

/** あるべきネット。部品の番号で書く。 */
export function wantedOf({ circuit, parts }, nth) {
  const nets = new Map();
  const add = (net, one) => nets.set(net, [...(nets.get(net) ?? []), one]);
  for (const [number, net] of circuit.nets) {
    // 束ねた番号 (`[1,6,10]`) を、KiCad は 1 つずつに開いて書く。
    if (net !== null) kicadPinNumbers(number).forEach((one) => add(net, `${refOf('U1', nth)}.${one}`));
  }
  for (const { id, nets: ends } of parts) ends.forEach((net, index) => add(net, `${refOf(id, nth)}.${index + 1}`));
  return [...nets.values()].map((some) => some.sort().join(' '));
}

/** 名前 (`U301` `#FLG302`) → 何番めの回路か。 */
const nthOf = (name) => Math.floor(Number(/(\d+)$/.exec(name)?.[1] ?? 0) / 100);

/** 回路 1 つの食い違い。`nets` は KiCad の、`wanted` はあるべきネット。 */
export function netlistTroubles(nets, wanted) {
  return [...wanted.filter((one) => !nets.includes(one)).map((one) => `無いネット: ${one}`), ...nets.filter((one) => !wanted.includes(one)).map((one) => `余計なネット: ${one}`)];
}

/** ユニットの一部だけを描いた図 (大きい部品を分けた物) に、KiCad が言うこと。 */
const MISSING_UNITS = ['missing_unit', 'missing_power_pin', 'missing_input_pin', 'missing_bidi_pin'];

/** ERC の誤り 1 件 → 何番めの回路か。どの部品の話でもなければ 0。 */
const ownerOf = ({ items }) => Math.max(0, ...items.map(({ description }) => nthOf(/^Symbol (\S+)/.exec(description)?.[1] ?? '')));

/** 図面 1 枚に載せるピンの数の目安。KiCad は、1 枚が大きくなるほど 1 個あたりの時間が延びる。 */
const SHEET_PINS = 2000;

/** 回路を、ピンの数が `limit` を越えない組に分ける。1 つで越える回路は、それだけで 1 組にする。 */
export function sheetsOf(figures, limit = SHEET_PINS) {
  const sizeOf = ({ circuit, parts }) => circuit.nets.size + parts.length * 2;
  const { sheets } = figures.reduce(({ sheets, room }, figure) => {
    const size = sizeOf(figure);
    return size > room
      ? { sheets: [...sheets, [figure]], room: limit - size }
      : { sheets: [...sheets.slice(0, -1), [...sheets.at(-1), figure]], room: room - size };
  }, { sheets: [], room: 0 });
  return sheets;
}

/** 全部の回路を KiCad に調べさせ、回路ごとに見つけた物を返す。 */
export const askKicad = (figures, symbolsOf) => sheetsOf(figures).flatMap((some) => askSheet(some, symbolsOf));

/** 図面 1 枚の分。 */
function askSheet(figures, symbolsOf) {
  const out = mkdtempSync(join(tmpdir(), 'kicad-circuits-'));
  try {
    writeFileSync(join(out, 'circuits.kicad_sch'), sheetOf(figures, symbolsOf));
    kicadCli({ out }, ['sch', 'export', 'netlist', '--format', 'kicadsexpr', '-o', '/out/circuits.net', '/out/circuits.kicad_sch']);
    kicadCli({ out }, ['sch', 'erc', '--format', 'json', '--severity-error', '-o', '/out/erc.json', '/out/circuits.kicad_sch']);
    const nets = Map.groupBy(netsOf(readFileSync(join(out, 'circuits.net'), 'utf8')), (net) => nthOf(net.split('.')[0]));
    const said = JSON.parse(readFileSync(join(out, 'erc.json'), 'utf8')).sheets.flatMap(({ violations }) => violations);
    const erc = Map.groupBy(said, ownerOf);
    // どの部品の話でもない誤りは、捨てずに投げる。
    const lost = erc.get(0) ?? [];
    if (lost.length > 0) throw new Error(`どの回路の物か分からない ERC の誤りがあります: ${JSON.stringify(lost[0]).slice(0, 300)}`);
    return figures.map((figure, index) => {
      const troubles = {
        netlist: netlistTroubles(nets.get(index + 1) ?? [], wantedOf(figure, index + 1)),
        erc: (erc.get(index + 1) ?? []).filter(({ type }) => !figure.isPartial || !MISSING_UNITS.includes(type)).map(({ type, items }) => `${type}: ${items.map(({ description }) => description).join(' / ')}`),
      };
      return Object.entries(troubles).filter(([, all]) => all.length > 0).map(([check, all]) => ({ check, count: all.length, detail: all[0], all }));
    });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
