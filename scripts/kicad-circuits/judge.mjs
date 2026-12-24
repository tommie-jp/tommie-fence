// 部品 1 つを型の回路に入れて描き、正しくつながったかを見る (kicad:circuits の段 1)。
//
// 正解のネットは型とピンの役割から書く。図に描く側のピンの番号は同じ表から来るので、**役割と記号の名前が合うか**を先に見る。
import { inKicadUnit, readKicadSymbol, withCards } from '../../packages/fence-kit/src/index.ts';
import { compileCircuit, scenesOfCircuit } from '../../packages/circuit-fence/src/core/index.ts';
import { kicadChipOf, kicadUnitOf } from '../../packages/circuit-fence/src/core/kicadPart.ts';
import { checkScene } from '../../packages/fence-check/src/core/index.ts';
import { cardsOf, idOf } from '../kicad-sweep/checks.mjs';
import { circuitOf, voltsOf } from './kinds.mjs';
import { placeTwo, placeUnit, shelve, sourceOf, titleOf } from './layout.mjs';
import { roleTroubles, rolesOf } from './roles.mjs';

export const CIRCUIT_CHECKS = {
  role: 'ピンの役割が、資料と KiCad の記号で違う',
  error: '回路を読めない (エラー・例外)',
  net: 'つながりが違う',
  notice: 'KiCad の記号で描いたこと以外のお知らせが出た',
  look: '図が崩れている (fence-check)',
};


/** 名前の付いた端子を必ず出すネット。計算で見る所。 */
const isWatched = (net, sim) => net === 'OUT' || sim.some(({ see }) => see.some(([key]) => key === `v.${net}`));

/** 型の回路を、記号のピンに当てて塊にする。`isPartial` なら、線を引くピンの無いユニットは描かない。 */
function blocksOf(ref, symbol, { nets, around, sim }, isPartial) {
  const parts = around.map(([id, type, value, ...ends]) => ({ id, type, value, nets: ends.slice(0, 2), spice: ends[2] }));
  const wanted = new Map();
  const add = (net, one) => wanted.set(net, [...(wanted.get(net) ?? []), one]);
  const units = Array.from({ length: symbol.units }, (_, index) => {
    const id = idOf(symbol, index);
    const chip = kicadChipOf(id, ref);
    if (chip === null) return { id, ref, pins: [], body: [] };
    const placed = kicadUnitOf(id, ref).pins;
    const shown = Object.values(chip.pinNames);
    const taken = new Set();
    const pins = inKicadUnit(symbol.pins, index + 1).flatMap((pin, at) => {
      const net = nets.get(pin.number) ?? null;
      const spot = `${pin.x},${pin.y}`;
      // 同じ場所に重なったピンは、つながっている。線は 1 本だけ引く。
      if (net === null || taken.has(spot)) return [];
      const name = chip.pinNames[placed[at].anchor];
      const isOnly = shown.filter((one) => one === name).length === 1;
      // 同じ番号で離れた 2 本目のピンは、番号では指せない。名前でも指せなければ線を引かない (1 本目がつながっている)。
      const isSecond = placed[at].numbers.length === 0;
      if (isSecond && (!isOnly || name.includes('#'))) return [];
      taken.add(spot);
      add(net, `${id}.${name}`);
      return [{ write: isSecond ? name : pin.number, ...(isOnly ? { name } : {}), x: pin.x, y: pin.y, angle: pin.angle, net }];
    });
    return { id, ref, pins, body: inKicadUnit(symbol.pins, index + 1) };
  });
  for (const { id, nets: ends } of parts) ends.forEach((net, index) => add(net, `${id}.${index + 1}`));
  // 自動で付けた回路 (kicad:every) では直につながない。下を向いたピンの先の抵抗の値が、型番の字に重なる。
  const isPlain = (net) => !isPartial && net !== 'GND' && voltsOf(net) === null && !isWatched(net, sim) && wanted.get(net).length === 2;
  const used = new Set();
  const drawn = units.filter(({ pins }) => !isPartial || pins.length > 0).map((unit) => placeUnit({
    ...unit,
    pins: unit.pins.map((pin) => {
      const part = isPlain(pin.net) ? parts.find((one) => one.nets.includes(pin.net) && !used.has(one.id)) : undefined;
      if (part === undefined) return pin;
      used.add(part.id);
      const isTurned = part.nets[1] === pin.net;
      return { ...pin, direct: { part, isTurned, far: part.nets[isTurned ? 0 : 1] } };
    }),
  }));
  return { blocks: [...drawn, ...parts.filter(({ id }) => !used.has(id)).map(placeTwo)], wanted, parts };
}

const sorted = (list) => [...list].sort().join(' ');

/** 描いた図のネットの食い違い。電源や端子の印 (点の無い名前) は数えない。 */
export function netTroubles(wanted, netlist) {
  const seen = netlist.map(({ refs }) => sorted(refs.filter((one) => one.includes('.')))).filter((one) => one !== '');
  const right = [...wanted.values()].map(sorted);
  return [
    ...right.filter((one) => !seen.includes(one)).map((one) => `無いネット: ${one}`),
    ...seen.filter((one) => !right.includes(one)).map((one) => `余計なネット: ${one}`),
  ];
}

/** 部品 1 つの図の原稿と、正しいネット。`change` は番号 → ネットの表を書き替える (わざと間違えた回路を作る試験のため)。 */
export function figureOf(ref, part, symbols, { change = (nets) => nets } = {}) {
  const [library, name] = ref.split('/');
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) throw new Error(`${ref} の記号を読めません: ${read.error}`);
  const { roles, source: from } = rolesOf(ref, part);
  const cards = cardsOf(library, name, symbols);
  const circuit = circuitOf(part, roles);
  return withCards(cards, () => {
    const { wanted } = blocksOf(ref, read.value, circuit, part.isPartial);
    const { blocks, parts } = blocksOf(ref, read.value, { ...circuit, nets: change(circuit.nets) }, part.isPartial);
    const items = shelve(blocks);
    return { ref, isPartial: part.isPartial === true, symbol: read.value, roles, from, cards, circuit, parts, wanted, items, source: sourceOf(items, { title: titleOf(ref) }) };
  });
}

/** 部品 1 つを調べる。 */
export function judge(ref, part, symbols, options) {
  const figure = figureOf(ref, part, symbols, options);
  const findings = [];
  const add = (check, troubles) => troubles.length > 0 && findings.push({ check, count: troubles.length, detail: troubles[0], all: troubles });
  if (part.isPartial !== true) add('role', roleTroubles(figure.roles, figure.symbol, part));
  const { errors, notices, netlist, svg } = compileCircuit(figure.source, { cards: figure.cards });
  add('error', errors.map(({ message }) => message));
  add('net', netTroubles(figure.wanted, netlist));
  add('notice', notices.map(({ message }) => message).filter((message) => !/KiCad の記号/.test(message)));
  add('look', scenesOfCircuit(figure.source, figure.cards).flatMap((scene) => checkScene(scene)).map(({ kind, a, b }) => `${kind} ${a} ${b}`));
  return { ...figure, svg, findings, isConfirmed: figure.from !== null };
}
