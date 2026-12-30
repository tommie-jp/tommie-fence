// 部品カードの全部を、書ける姿の全部で各フェンスに描かせ、**カードのピンの名前がネットリストに出るか**を見る (npm run pin-names)。
//
// 名前を付ける条件はフェンスごとに書いてあるので、1 つを直しても、ほかの姿・ほかのフェンスに同じ漏れが残る。
// 表の側から全数で当てれば、部品や姿を足した日に漏れが出る。
import { BUNDLED_CARDS } from '../../packages/fence-kit/src/parts/cards/bundled.gen.ts';
import { smdTable } from '../../packages/fence-kit/src/index.ts';
import { renderBreadboard } from '../../packages/breadboard-fence/src/core/index.ts';
import { variantsOf as breadLooks } from '../../packages/breadboard-fence/src/core/parts/variants.ts';
import { compileCircuit } from '../../packages/circuit-fence/src/core/index.ts';
import { renderCopper } from '../../packages/copper-fence/src/core/index.ts';
import { multiLooks } from '../../packages/copper-fence/src/core/parts/catalog.ts';
import { variantTable } from '../../packages/perfboard-fence/src/core/parts/types.ts';
import { renderPerfboard } from '../../packages/perfboard-fence/src/core/index.ts';

const ID = 'X1';
/** 直付けの SOT の姿 (`sot23` `sot346`)。銅張り基板は SOT-89 も直付けできる。 */
const SOT_LOOKS = smdTable().filter(([, spec]) => spec.kind === 'sot').map(([key]) => key);

const PERF_LOOKS = new Map(variantTable());

const joined = (type, look) => (look === null ? type : `${type}/${look}`);
const isTriangle = (look) => look !== null && SOT_LOOKS.includes(look);

const PERF = {
  read: renderPerfboard,
  looks: (type) => [null, ...(PERF_LOOKS.get(type) ?? [])],
  head: 'board: 60x30\nparts:\n',
  place: ({ kind }, look) => (kind === 'discrete' ? (isTriangle(look) ? 'd5 d6 c6' : 'd5 d6 d7') : 'c3'),
};
const BREAD = {
  read: renderBreadboard,
  looks: (type) => [null, ...breadLooks(type)],
  head: 'board: full\nparts:\n',
  place: ({ kind, type }, look) => {
    if (kind === 'discrete') return 'c5 c6 c7';
    if (type.startsWith('sip')) return 'c3';
    if (kind === 'board') return 'b3';
    return look === 'wide' ? 'd3' : 'e3';
  },
};
const COPPER = {
  read: renderCopper,
  looks: (type) => [...SOT_LOOKS, ...multiLooks(type)],
  head: 'board: 60x40mm\ncopper:\n  G0: pad 5,5 2x2mm\nparts:\n',
  place: (_, look) => (isTriangle(look) ? '20,20' : '20,10 20,20 20,30'),
};
/** 回路図は記号の種類でピンの名前が決まる。**箱で描く IC とボードだけが型番の表を引く**ので、それだけを見る。 */
const CIRCUIT = { read: compileCircuit, looks: () => [null], head: 'parts:\n', place: () => '10,10' };

export const FENCES = { breadboard: BREAD, perfboard: PERF, copper: COPPER, circuit: CIRCUIT };

/** そのカードを書けるフェンスと、書く種類の名前。機器 (`module`) は書き手がピンの名前を並べるので見ない。 */
function targetsOf(card) {
  if (card.kind === 'discrete') return ['breadboard', 'perfboard', 'copper'].map((fence) => ({ fence, type: card.type }));
  if (card.kind === 'chip') {
    const type = card.package.split('/')[0];
    const boards = ['breadboard', 'perfboard'].map((fence) => ({ fence, type }));
    return type.startsWith('dip') ? [...boards, { fence: 'circuit', type }, ...(card.ic === undefined ? [] : [{ fence: 'circuit', type: 'ic' }])] : boards;
  }
  if (card.kind === 'board') return ['breadboard', 'perfboard', 'circuit'].map((fence) => ({ fence, type: card.models[0] }));
  return [];
}

/** 部品カードから、描かせる組を全部作る。型番の別名は姿なしの 1 回だけ当てる (表の引き方は姿で変わらない)。 */
export function casesOf(cards = BUNDLED_CARDS) {
  return cards.flatMap((card) => targetsOf(card).flatMap(({ fence, type }) => {
    const looks = FENCES[fence].looks(type);
    return looks.flatMap((look, at) => (at === 0 && card.kind !== 'board' ? card.models : card.models.slice(0, 1)).map((model) => ({
      fence, kind: card.kind, type, look, model, pkg: card.case ?? card.package, pins: card.pins,
    })));
  }));
}

export const writtenAs = (one) => {
  const { place } = FENCES[one.fence];
  return `${joined(one.type, one.look)} ${place(one, one.look)}${one.kind === 'board' ? '' : ` ${one.model}`}`;
};

/** ネットリストで呼ぶはずの名前。2 本以上に刷られた名前 (`NC`) は、どのピンか決まらないので番号。 */
export const expectedNames = (pins) => pins.map((name, index) => (pins.indexOf(name) === pins.lastIndexOf(name) ? name : `${index + 1}`));

const same = (a, b) => a.length === b.length && a.every((name, index) => name === b[index]);
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const messagesOf = ({ errors, notices = [], erc = [] }) => [...errors, ...notices, ...erc].map(({ message }) => message);

/** `nets:` に書いて「ありません」と断られるピン。 */
function refusedPins(one, source, pins) {
  const { read } = FENCES[one.fence];
  const said = messagesOf(read(`${source}nets:\n  N: [${pins.map((pin) => `"${ID}.${pin}"`).join(', ')}]\n`));
  return said.flatMap((message) => [.../ピン (\S+) はありません/g[Symbol.matchAll](message)].map(([, pin]) => pin));
}

/**
 * 1 組を描いて判定する。`status` は次のどれか。
 * - `ok`      カードの名前で呼ぶ
 * - `number`  カードに名前があるのに番号で呼ぶ
 * - `other`   カードと違う名前か、違う並びで呼ぶ
 * - `unnumbered` 名前では呼ぶが、番号では指せない
 * - `refused` 描けないか、名前で指せない
 */
export function judge(one) {
  const source = `${FENCES[one.fence].head}  ${ID}: ${writtenAs(one)}\n`;
  const { svg, netlist, errors } = FENCES[one.fence].read(source);
  if (!svg || errors.length > 0) return { status: 'refused', detail: errors.map(({ message }) => message).join(' / ') || '図が出ない' };

  const wanted = expectedNames(one.pins);
  const numbers = one.pins.map((_, index) => `${index + 1}`);
  // 回路図はつながっていないピンをネットリストに出さないので、名前で指せるかだけを見る。
  if (one.fence !== 'circuit') {
    const all = netlist.flatMap(({ refs }) => refs).map((ref) => ref.slice(ID.length + 1));
    // ボードは、列のピンのほかに基板の上の端子 (スピーカーなど) も出る。カードの並びは先頭の列のぶん。
    const got = one.kind === 'board' ? all.slice(0, wanted.length) : all;
    // 銅張り基板の足のある姿は、書き手が端を名前の順に渡す。並びは型番と関係ないので、名前の組だけを比べる。
    const isLeaded = one.fence === 'copper' && !isTriangle(one.look);
    const matches = isLeaded ? same([...got].sort(byText), [...wanted].sort(byText)) : same(got, wanted);
    if (!matches) return { status: same(got, numbers) ? 'number' : 'other', detail: got.join(' ') };
  }
  const refused = refusedPins(one, source, wanted);
  if (refused.length > 0) return { status: 'refused', detail: `nets: で指せない: ${refused.join(' ')}` };
  return refusedPins(one, source, numbers).length > 0 ? { status: 'unnumbered', detail: '' } : { status: 'ok', detail: '' };
}
