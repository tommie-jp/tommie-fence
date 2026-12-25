// KiCad の ERC の増えた指摘 (正解) と、`fence_check` の増えた指摘を突き合わせて点にする (純関数)。
import { newlySaid, saidOf } from '../bench-misses/judge.mjs';
import { HOWS } from './breakages.mjs';

/**
 * 正解に数える指摘。ほかは入れない:
 * - KiCad の都合 (ライブラリの不一致・フットプリント・格子)
 * - 線の端 (`WIRES`)。線を抜くと、書き手の引く線が変わるだけで増える
 * - `isolated_pin_label` (名札の先にピンが 1 本だけ)。フェンスの `port` は「ここから外へ出る」印で、先が 1 本なのは普通の図。誤りとは決められない
 */
export const TRUTH = new Set([
  'pin_not_connected', 'pin_not_driven', 'pin_to_pin', 'power_pin_not_driven', 'missing_unit', 'missing_input_pin', 'missing_power_pin', 'missing_bidi_pin',
  'label_dangling', 'different_unit_net',
]);
const WIRES = new Set(['unconnected_wire_endpoint', 'wire_dangling']);

/** `Symbol U1 Pin 3 [IN, Input, Line]` → `U1.3`、`Symbol U1 [LM358]` → `U1`、`Label 'IN'` → `'IN'`。 */
const placeOf = (item) => {
  const [, part, pin] = /^Symbol (\S+)(?: (?:Hidden p|P)in (\S+))? \[/.exec(item) ?? [];
  if (part !== undefined) return pin === undefined ? part : `${part}.${pin}`;
  return /'(.*)'/.exec(item)?.[0] ?? '';
};

/** (種類・部品・ピン) の組。同じ所の同じ指摘は 1 つに数える。 */
export const truthOf = (violations) => new Map(violations.filter(({ type }) => TRUTH.has(type))
  .map(({ type, items }) => ({ type, places: items.map(placeOf).filter((place) => place !== '').sort() })).map((one) => [`${one.type} ${one.places.join(' ')}`, one]));

/** 壊した後にだけある正解。 */
export const newTruth = (base, broken) => {
  const before = truthOf(base);
  return [...truthOf(broken)].filter(([key]) => !before.has(key)).map(([, one]) => one);
};

/** 回路の誤りの話ではないお知らせ: 記号の出どころと、当たらなくなった承知 (`expect:`)。どちらも、壊すと字が変わるだけで出る。 */
const isSource = (entry) => /KiCad の記号.*で描きました|^\w+: .*expect: .*出ていません/.test(entry);

/** 足した線が図の上でほかの線に重なる、という指摘は、壊し方の線の引き方のせいで、出力どうしの衝突に気づいたことにならない。 */
const isDrawn = (entry) => /同じ道に重なっています/.test(entry);

const word = (name) => new RegExp(`(?<![\\w.])${name.replaceAll(/[^\w]/g, '\\$&')}(?![\\w])`);
/** 言った文に名前が出るか。下に添えてある、元の行の写しは見ない。 */
export const mentions = (entry, names) => names.some((name) => word(name).test(entry.split('\n')[0]));

/** 正解の言う部品と名札を、フェンスの ID で言う。`idsOf`: KiCad の名前 → フェンスの ID (ユニットに分けた物は何個も)。 */
export const namesOf = (truth, idsOf) => [...new Set(truth.flatMap(({ places }) => places.flatMap((place) => {
  if (place.startsWith("'")) return [place.slice(1, -1)];
  const reference = place.split('.')[0];
  return [...(idsOf.get(reference) ?? []), reference];
})))];

/**
 * 壊した 1 枚の答え。KiCad の指摘が増えなければ `isTold: false` で、点に入れない。
 * - `isCaught`: 壊す前には言わなかったことを言ったか
 * - `isPlaced`: 言ったことに、KiCad の言う部品 (電源の印や線だけを言うときは、壊した部品 `marks`) が出てくるか
 */
export function judge({ how, marks, base, broken, erc, idsOf }) {
  const truth = newTruth(erc.base, erc.broken);
  const said = newlySaid(base, broken).filter((entry) => !isDrawn(entry) && !isSource(entry));
  // ユニットを消すと、つないでいた端子も余る。端子のことだけを言っても、描き忘れた場所を言ったことにはならない。
  const named = how === 'unit' ? truth.filter(({ type }) => type.startsWith('missing_')) : truth;
  const names = namesOf(named, idsOf).filter((name) => !name.startsWith('#'));
  const isCaught = said.length > 0;
  return { how, isTold: truth.length > 0, isCaught, isPlaced: isCaught && said.some((entry) => mentions(entry, names.length > 0 ? names : marks)), truth, said };
}

/** 相手の無い線の端の話。 */
const isWire = (entry) => /に、つなぐ相手がいません|は部品のピンを 1 つもつないでいません/.test(entry);

/** 壊す前の図への余計な文句: 言った部品のどれにも、KiCad が何も言っていない物。線の端の話は、KiCad が言う数までは余計にしない。 */
export function needlessOf(base, erc, idsOf) {
  const names = namesOf([...truthOf(erc).values()], idsOf);
  const rest = saidOf(base).filter((entry) => !isSource(entry) && !mentions(entry, names));
  const wires = erc.filter(({ type }) => WIRES.has(type)).length;
  return [...rest.filter((entry) => !isWire(entry)), ...rest.filter(isWire).slice(wires)];
}

/** 壊し方ごとの数。`only`: KiCad は何も言わないが、`fence_check` は言った数 (点に入れない)。 */
export const tallyOf = (results) => Object.fromEntries(Object.keys(HOWS).map((how) => {
  const own = results.filter((one) => one.how === how);
  const told = own.filter(({ isTold }) => isTold);
  const count = (key) => told.filter((one) => one[key]).length;
  return [how, { all: told.length, caught: count('isCaught'), placed: count('isPlaced'), silent: own.length - told.length, only: own.filter((one) => !one.isTold && one.isCaught).length }];
}));

export const FULL = { found: 60, quiet: 25, placed: 15 };
/** この数より少ない壊し方は、1 枚の当たり外れで点が動くので、点に入れない。 */
export const LEAST = 5;

/** 100 点満点。気づく (壊し方ごとの割合の平均) 60・黙っている 25・場所を言う (気づいた物のうち) 15。 */
export function scoreOf({ figures, needless, tally }) {
  const told = Object.values(tally).filter(({ all }) => all >= LEAST);
  if (figures === 0 || told.length === 0) return null;
  const caught = told.reduce((sum, one) => sum + one.caught, 0);
  const found = FULL.found * told.reduce((sum, one) => sum + one.caught / one.all, 0) / told.length;
  const quiet = FULL.quiet * (figures - needless) / figures;
  const placed = caught === 0 ? 0 : FULL.placed * told.reduce((sum, one) => sum + one.placed, 0) / caught;
  return { found, quiet, placed, total: found + quiet + placed };
}
