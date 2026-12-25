// 部品 1 つの回路を ngspice で回して、数が合うかを見る (kicad:circuits の段 2)。
//
// 突き合わせる相手は 2 つ: 型に書いた手計算の値と、**同じ回路を今までの記号 (resistor・npn …) で描いた図**。
// モデルの無い部品は、黙って違う数を出さずに断るのが正しい。断ったかを見て、計算した数には入れない。
import { pinCellsOf } from '../../packages/circuit-fence/src/core/index.ts';
import { simulate } from '../../packages/fence-sim/src/simulate.ts';
import { CELLS_PER_MM, placeTwo, placeUnit, shelve, sourceOf, titleOf } from './layout.mjs';

export const COMPUTE_CHECKS = {
  run: '回路を回せない',
  hand: '計算した数が、手計算と合わない',
  twin: '計算した数が、同じ回路を今までの記号で描いた図と違う',
  refuse: 'モデルの無い部品を、断らずに計算した',
};

/** 双子の図と比べるときに許す差 (割合)。同じ式を解くので、刻みを決めながら進む時間波形のほかは、丸めの分だけ。 */
const SAME = { op: 1e-6, ac: 1e-6, tran: 1e-3 };
/** これより小さい数どうしは、比べない (直流の道を作る抵抗の分の揺れ)。 */
const TINY = 1e-9;

/** 今までの記号のピン → 役割。 */
const NATIVE_PINS = {
  npn: { C: 'C', B: 'B', E: 'E' }, pnp: { C: 'C', B: 'B', E: 'E' },
  nmos: { D: 'D', G: 'G', S: 'S' }, pmos: { D: 'D', G: 'G', S: 'S' },
  regulator: { IN: 'IN', GND: 'GND', OUT: 'OUT' },
  spdt: { in: 'COM', 1: 'NO', 2: 'NC' },
};
const ANGLE_OF = { left: 0, right: 180, top: 270, bottom: 90 };
const PLACE = 9;

/** 今までの多端子の記号を 1 つ置いた塊。ピンの場所は、描き手に聞く。 */
function placeNative(id, type, value, netOf) {
  const [cells] = pinCellsOf(`parts:\n  ${id}: ${type} ${PLACE},${PLACE} ${value}\n`);
  const pins = cells.pins.map(({ name, at, side }) => {
    const [col, row] = at.split(',').map(Number);
    return { write: name, x: (col - PLACE) / CELLS_PER_MM, y: (PLACE - row) / CELLS_PER_MM, angle: ANGLE_OF[side], net: netOf(name) };
  });
  return placeUnit({ id, type, ref: value, pins });
}

/** 部品を今までの記号に置き換えた塊と、その `spice:` の欄。 */
function twinOf({ kind, native, model = '' }, { ends }, spice) {
  // テストポイントは印なので、双子の図には何も置かない。
  if (native === 'none') return { blocks: [], spice: [] };
  if (kind === 'opamp') {
    const count = Object.keys(ends).filter((role) => /OUT/.test(role)).length;
    const nets = (index) => ({ '+': 'IN', '-': `FB${index + 1}`, out: `OUT${index + 1}` });
    const ids = Array.from({ length: count }, (_, index) => `U${index + 1}`);
    return { blocks: ids.map((id, index) => placeNative(id, native, model, (pin) => nets(index)[pin])), spice: ids.map((id) => `${id}: vp=12 vn=-12`) };
  }
  if (kind === 'comparator') {
    const outs = Object.entries(ends).filter(([role]) => /OUT/.test(role)).map(([role, net]) => [role.replace('OUT', ''), net]);
    return {
      blocks: outs.map(([mark, net], index) => placeNative(`U${index + 1}`, native, model, (pin) => (pin === 'out' ? net : ends[`${mark}IN${pin}`]))),
      spice: outs.map((_, index) => `U${index + 1}: vp=12 vn=0`),
    };
  }
  const lines = spice === '' ? [] : [`U1: ${spice}`];
  if (kind === 'timer') return { blocks: [placeNative('U1', 'ic', 'NE555', (pin) => ends[pin])], spice: lines };
  if (native in NATIVE_PINS) return { blocks: [placeNative('U1', native, model, (pin) => ends[NATIVE_PINS[native][pin]] ?? ends.ADJ)], spice: lines };
  // 残りは 2 端子。可変抵抗のつまみだけ、線を 1 本足す。
  const order = ends.A !== undefined && ends.K !== undefined ? [ends.A, ends.K] : kind === 'pot' ? [ends.END1, ends.END2] : Object.values(ends);
  const block = placeTwo({ id: 'U1', type: native, value: model, nets: order });
  const wiper = [{ kind: 'wire', from: { id: 'U1', write: 'wiper' }, spots: [[1, 1]] }, { kind: 'mark', net: ends.WIPER, angle: 180, spots: [[1, 1]] }];
  return { blocks: [kind === 'pot' ? [...block, ...wiper] : block], spice: lines };
}

const spiceOf = (parts) => parts.filter(({ spice }) => spice !== undefined).map(({ id, spice }) => `${id}: ${spice}`);
const linesOf = ({ operating, measured }) => new Map([...operating, ...measured].map(({ key, value }) => [key, value]));
const differs = (a, b, share) => (a === null || b === null ? a !== b : Math.abs(a - b) > Math.max(TINY, Math.abs(b) * share));

/** 解析 1 つを、KiCad の図と双子の図で回して比べる。 */
async function runOne(figure, part, { analysis, spice, with: values, see }, engine) {
  const more = spiceOf(figure.parts);
  const request = { analysis, ...(values === undefined ? {} : { values }) };
  const own = { ...request, cards: figure.cards, source: sourceOf(figure.items, { title: titleOf(figure.ref), spice: [...(spice === '' ? [] : [`U1: ${spice}`]), ...more] }) };
  const twin = twinOf(part, figure.circuit, spice);
  const other = { ...request, source: sourceOf(shelve([...twin.blocks, ...figure.parts.map(placeTwo)]), { title: titleOf(figure.ref), spice: [...twin.spice, ...more] }) };
  const name = `${analysis}${spice === '' ? '' : ` ${spice}`}${values === undefined ? '' : ` ${JSON.stringify(values)}`}`;
  const [mine, theirs] = [await simulate(own, engine), await simulate(other, engine)];
  const broken = [['', mine], ['(今までの記号の図) ', theirs]].filter(([, { ok }]) => !ok).map(([which, { problems }]) => `${name}: ${which}${problems.join(' / ')}`);
  if (broken.length > 0) return { run: broken, hand: [], twin: [], sources: [own.source, other.source], numbers: 0 };
  const [seen, right] = [linesOf(mine), linesOf(theirs)];
  const share = SAME[analysis.split(' ')[0]];
  const both = [...seen].filter(([key]) => right.has(key));
  return {
    run: [],
    hand: see.filter(([key, value, near]) => !(Math.abs((seen.get(key) ?? NaN) - value) <= near)).map(([key, value, near]) => `${name}: ${key} は ${seen.get(key) ?? '無い'} (手計算 ${value} ± ${near})`),
    twin: both.filter(([key, value]) => differs(value, right.get(key), share)).map(([key, value]) => `${name}: ${key} は ${value} (今までの記号では ${right.get(key)})`),
    sources: [own.source, other.source],
    numbers: both.length,
  };
}

/** モデルの無い部品。断れば良い。 */
async function mustRefuse(figure, engine) {
  const { ok, problems, deck } = await simulate({ analysis: 'op', cards: figure.cards, source: sourceOf(figure.items, { title: titleOf(figure.ref), spice: spiceOf(figure.parts) }) }, engine);
  const said = problems.some((line) => /モデルがありません/.test(line));
  return !ok && said && deck === null ? [] : [problems.length > 0 ? `断る理由が違う: ${problems[0]}` : '断らずに計算した'];
}

/** 部品 1 つを回して調べる。`isComputed` は、数を比べたか。`numbers` は双子と比べた数の個数。 */
export async function compute(figure, part, engine) {
  const isComputed = part.native !== undefined && figure.circuit.sim.length > 0;
  const outcomes = [];
  if (isComputed) for (const one of figure.circuit.sim) outcomes.push(await runOne(figure, part, one, engine));
  const troubles = { ...Object.fromEntries(['run', 'hand', 'twin'].map((key) => [key, outcomes.flatMap((one) => one[key])])), refuse: isComputed ? [] : await mustRefuse(figure, engine) };
  return {
    isComputed,
    numbers: outcomes.reduce((sum, { numbers }) => sum + numbers, 0),
    sources: outcomes.map(({ sources }) => sources),
    findings: Object.entries(troubles).filter(([, all]) => all.length > 0).map(([check, all]) => ({ check, count: all.length, detail: all[0], all })),
  };
}
