// KiCad の記号 1 つを描いて調べる (kicad-sweep の中身)。
//
// **見るのは「決まりに反していないか」だけ。** 形が KiCad の図と同じかは見ない (正解が要る)。
// わざとそうしている物 — 別の姿 (De Morgan) を読まない・縮めた名前を刷らない — は数えない。
import { EMPTY_CARD_TABLE, inKicadUnit, kicadParentOf, kicadPlainName, parseSexpr, readKicadSymbol, withCards } from '../../packages/fence-kit/src/index.ts';
import { compileCircuit } from '../../packages/circuit-fence/src/core/index.ts';
import { kicadChipOf, kicadNotices, kicadUnitOf } from '../../packages/circuit-fence/src/core/kicadPart.ts';
import { turnKicadGraphic, turnKicadPin } from '../../packages/circuit-fence/src/core/kicadTurn.ts';
import { lookupPin, pinRefName } from '../../packages/circuit-fence/src/core/parts.ts';
import { svgTextRows } from '../../packages/circuit-fence/src/core/testing/svgText.ts';
import { overlaps } from '../../packages/circuit-fence/src/core/testing/textBoxes.ts';
import { NOTED_OVERLAPS } from './noted.mjs';

/** 検査の名前と、1 件が何を言うか。 */
export const CHECKS = {
  refused: '記号を読めずに断った',
  unit: 'ID の末尾の大文字 (A〜Z) で選べないユニット',
  unread: '読み手が黙って読み飛ばす物 (図形・線の種類・ピンの形)',
  draw: '描けない (エラー・例外・NaN)',
  'pin-number': '番号で指せないピン・同じ番号が離れて 2 つあるのに言わない',
  'pin-name': '呼び名かネットリストの名前が、別のピンを指す・指せない',
  'pin-tip': '結ぶ端からピンの線が出ていない',
  text: '図に無い番号・名前',
  overlap: '字の重なり',
  turn: '4 回回す・2 回反転すると元に戻らない',
};

/** 描いた図を見る検査。known.json の数は 8 通りの向きの合計なので、`--no-turns` の数とは比べ切れない。 */
export const TURNED_CHECKS = ['draw', 'pin-tip', 'text', 'overlap'];

export const TURNS = [0, 90, 180, 270].flatMap((rotate) => [false, true].map((mirror) => ({
  rotate, mirror, words: [rotate === 0 ? '' : `r${rotate}`, mirror ? 'mirror' : ''].filter((word) => word !== '').join(' '),
})));

export const LETTERS = 26;
/** 図の置き場 (`5,5`) と、KiCad の 1 mm (pt)。**描き手の関数を借りずに**、結ぶ端の来る所を数える。 */
const PT_PER_CM = 72.27 / 2.54;
const ORIGIN = (5 - 1) * 2 * PT_PER_CM;
const PT_PER_MM = (0.5 / 2.54) * PT_PER_CM;
/** 座標は 0.001 に丸めて書かれる。 */
const SLACK = 0.01;

/** 束ねた番号 (`[1,3-5]`。KiCad 10) を 1 つずつに開く。開けない書き方は書かれたまま。 */
export function expandNumber(number) {
  const stacked = /^\[(.+)\]$/.exec(number)?.[1];
  if (stacked === undefined) return [number];
  return stacked.split(',').map((one) => one.trim()).flatMap((one) => {
    const [, head, from, tail, to] = /^([A-Za-z]*)(\d+)-([A-Za-z]*)(\d+)$/.exec(one) ?? [];
    if (from === undefined || head !== tail || Number(to) < Number(from)) return [one];
    return Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => `${head}${Number(from) + index}`);
  });
}

/** 記号と `extends` の親の字。描き手に渡す手元の写しの形 (`ライブラリ/記号` → 字)。 */
export function cardsOf(library, name, symbols) {
  const kicad = {};
  for (let wanted = name; wanted !== undefined && symbols.has(wanted) && !Object.hasOwn(kicad, `${library}/${wanted}`);) {
    const text = symbols.get(wanted);
    kicad[`${library}/${wanted}`] = { text };
    wanted = kicadParentOf(text);
  }
  return { ...EMPTY_CARD_TABLE, kicad };
}

const lists = (node) => node.items.filter((item) => typeof item === 'object');
const heads = (node, head) => lists(node).filter((item) => item.items[0] === head);

const GRAPHICS = new Set(['rectangle', 'polyline', 'circle', 'arc', 'bezier', 'text', 'text_box', 'pin', 'unit_name']);
const STROKES = new Set(['default', 'solid', 'dash', 'dot', 'dash_dot', 'dash_dot_dot']);
const FILLS = new Set(['none', 'outline', 'background']);
const PIN_SHAPES = new Set(['line', 'inverted', 'clock', 'inverted_clock', 'input_low', 'output_low', 'clock_low', 'non_logic']);

/** 読み手が何も言わずに落とす・線だけにする物。**字から直に数える** (読み手の結果からは、落ちた物が見えない)。 */
function unreadIn(name, symbols) {
  const unread = [];
  const seen = new Set();
  for (let wanted = name; wanted !== undefined && symbols.has(wanted) && !seen.has(wanted);) {
    seen.add(wanted);
    const text = symbols.get(wanted);
    const tree = parseSexpr(text);
    if (!tree.ok) return unread;
    const node = heads(tree.value, 'symbol').find((one) => one.items[1] === wanted);
    if (node === undefined) return unread;
    const parent = heads(node, 'extends')[0]?.items[1];
    for (const sub of heads(node, 'symbol')) {
      const style = /_\d+_(\d+)$/.exec(String(sub.items[1]))?.[1];
      if (parent !== undefined) unread.push('派生の記号が持つ図形');
      else if (style === undefined) unread.push('ユニットの番号の無い節');
      else if (Number(style) <= 1) {
        for (const item of lists(sub)) {
          const head = String(item.items[0]);
          if (!GRAPHICS.has(head)) unread.push(head);
          if (head === 'pin' && !PIN_SHAPES.has(String(item.items[2]))) unread.push(`ピンの形 ${item.items[2]}`);
          const typeIn = (part) => heads(item, part).flatMap((one) => heads(one, 'type')).map((one) => String(one.items[1]));
          unread.push(...typeIn('stroke').filter((type) => !STROKES.has(type)).map((type) => `線の種類 ${type}`));
          unread.push(...typeIn('fill').filter((type) => !FILLS.has(type)).map((type) => `塗り ${type}`));
        }
      }
    }
    wanted = parent;
  }
  return unread;
}

/** 回して元に戻らない所。字の向きと寄せは、まず 0 度の向きに通してそろえる。 */
function turnTroubles(symbol) {
  const times = (item, turn, steps, count) => Array.from({ length: count }).reduce((one) => turn(one, steps), item);
  const [none, quarter, flip] = [{ rotate: 0, mirror: false }, { rotate: 90, mirror: false }, { rotate: 0, mirror: true }];
  const check = (items, turn) => items.filter((item) => {
    const start = turn(item, none);
    const same = (other) => JSON.stringify(other) === JSON.stringify(start);
    return !same(times(start, turn, quarter, 4)) || !same(times(start, turn, flip, 2));
  });
  return [...check(symbol.pins, turnKicadPin).map((pin) => `ピン ${pin.number}`), ...check(symbol.graphics, turnKicadGraphic).map((graphic) => graphic.kind)];
}

/** ピンの指し方。番号は 1 つずつ、名前は呼び名で引いて、そのピンに当たるか。 */
function pinTroubles(id, ref) {
  const unit = kicadUnitOf(id, ref);
  const type = kicadChipOf(id, ref);
  const said = kicadNotices([{ id, value: ref }]).map(({ message }) => message).join('');
  const [first, bearers] = [new Map(), new Map()];
  for (const { pin, anchor } of unit.pins) {
    for (const number of expandNumber(pin.number)) bearers.set(number, [...(bearers.get(number) ?? []), anchor]);
  }
  const numbersShared = (pin) => expandNumber(pin.number).every((number) => bearers.get(number).length > 1);
  const [numbers, names] = [[], []];
  for (const { pin, anchor, id: name } of unit.pins) {
    const same = first.get(pin.number);
    if (same === undefined || same.hidden) first.set(pin.number, pin);
    else if (!pin.hidden && (same.x !== pin.x || same.y !== pin.y) && !said.includes(`${pin.number} 番のピンが離れて`)) numbers.push(`${pin.number} (離れて 2 つ)`);
    // 同じ番号のピンが 2 つある記号では、番号はそのどちらかを指せばよい (もう一方は、下の呼び名で指せるのを見る)。
    numbers.push(...expandNumber(pin.number).filter((number) => !bearers.get(number).includes(lookupPin(type, number))));
    // 番号を見えているピンに譲った、隠れたピン (NC)。図に出ないので、指せなくてよい。
    if (pin.hidden && numbersShared(pin)) continue;
    // 呼び名と、ネットリストに出る名前 (`U1.A1`)。どちらも、そのまま書いて同じピンに戻る。
    names.push(...[...new Set([name, pinRefName(type, anchor)])].filter((one) => lookupPin(type, one) !== anchor).map((one) => `${pin.number} の ${one}`));
  }
  return { numbers, names };
}

/** 刷るはずの字のうち、図に無い物 (同じ字は数も見る)。 */
function missingTexts(unit, svg) {
  const left = new Map();
  // 同じ場所に重ねたピンの番号は `2,3` と 1 つにまとめて刷る (名前も 1 度)。
  const rows = svgTextRows(svg).flatMap((row) => (/^[^[\],]+(,[^[\],]+)+$/.test(row) ? [row, ...row.split(',')] : [row]));
  for (const row of rows) left.set(row, (left.get(row) ?? 0) + 1);
  const stacked = new Set();
  const isFirst = ({ pin, label }) => {
    const key = JSON.stringify([pin.x, pin.y, pin.angle, label]);
    return !stacked.has(key) && stacked.add(key) !== null;
  };
  const wanted = unit.pins.filter(({ pin }) => !pin.hidden).flatMap(({ pin, label, fromCard }) => [
    ...(unit.symbol.showPinNumbers ? [pin.number] : []),
    ...(unit.symbol.showPinNames && isFirst({ pin, label }) ? [fromCard ? label : kicadPlainName(label)] : []),
  ]).filter((text) => text !== '');
  return wanted.filter((text) => {
    const count = left.get(text) ?? 0;
    left.set(text, count - 1);
    return count <= 0;
  });
}

/** ピンの線が、KiCad の座標から数えた結ぶ端で始まっているか。 */
function lostTips(pins, turn, svg) {
  const starts = [...svg.matchAll(/ d="M(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
  const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn.rotate / 90];
  return pins.filter((pin) => !pin.hidden).filter((pin) => {
    const flipped = turn.mirror ? -pin.x : pin.x;
    // 時計回り。SVG の y は下向き。
    const x = ORIGIN + (flipped * cos + pin.y * sin) * PT_PER_MM;
    const y = ORIGIN - (pin.y * cos - flipped * sin) * PT_PER_MM;
    return !starts.some(([a, b]) => Math.abs(a - x) < SLACK && Math.abs(b - y) < SLACK);
  }).map((pin) => `ピン ${pin.number}`);
}

/** ユニットを 1 枚描く。断られたら理由、描けたら SVG。 */
export function drawUnit(id, words, ref, cards) {
  try {
    const { svg, errors } = compileCircuit(`parts:\n  ${id}: kicad 5,5 ${words === '' ? '' : `${words} `}${ref}\n`, { cards });
    if (errors.length > 0 || svg === null) return { svg: null, why: errors[0]?.message ?? '図がありません' };
    return /NaN|Infinity|undefined/.test(svg.replace(/<text\b[\s\S]*?<\/text>/g, '')) ? { svg: null, why: '座標が数でない' } : { svg, why: null };
  } catch (error) {
    return { svg: null, why: `例外: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export const idOf = (symbol, unit) => (symbol.units === 1 ? 'U1' : `U1${String.fromCharCode(65 + unit)}`);

/**
 * 記号 1 つを調べる。`symbols` は同じライブラリの記号の名前 → 字 (親を引くため)。
 * 見つけた物は検査ごとに 1 件にまとめる (`count` は全ユニット・全部の向きの合計、`detail` と `at` は最初の 1 つ)。
 */
export function inspect(ref, symbols, { turns = true, noted = NOTED_OVERLAPS } = {}) {
  const [library, name] = ref.split('/');
  const findings = new Map();
  const add = (check, troubles, at = null) => {
    if (troubles.length === 0) return;
    const known = findings.get(check);
    findings.set(check, known === undefined ? { check, count: troubles.length, detail: troubles[0], at } : { ...known, count: known.count + troubles.length });
  };
  const done = (units, figures) => ({ ref, units, figures, findings: [...findings.values()] });

  add('unread', unreadIn(name, symbols));
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) {
    add('refused', [read.error]);
    return done(0, 0);
  }
  const symbol = read.value;
  add('turn', turnTroubles(symbol));
  add('unit', Array.from({ length: Math.max(0, symbol.units - LETTERS) }, (_, index) => `${LETTERS + index + 1} 個目`));

  const cards = cardsOf(library, name, symbols);
  const used = turns ? TURNS : TURNS.slice(0, 1);
  const units = Math.min(symbol.units, LETTERS);
  const [meant, met] = [new Set(noted[ref]?.pairs), new Set()];
  for (let index = 0; index < units; index += 1) {
    const id = idOf(symbol, index);
    const unit = withCards(cards, () => kicadUnitOf(id, ref));
    if (unit === null) {
      add('draw', ['ユニットを引けない'], { id, words: '' });
      continue;
    }
    const { numbers, names } = withCards(cards, () => pinTroubles(id, ref));
    add('pin-number', numbers, { id, words: '' });
    add('pin-name', names, { id, words: '' });
    const pins = inKicadUnit(symbol.pins, index + 1);
    for (const turn of used) {
      const at = { id, words: turn.words };
      const { svg, why } = drawUnit(id, turn.words, ref, cards);
      if (svg === null) {
        add('draw', [why], at);
        continue;
      }
      const pairs = overlaps(svg);
      pairs.filter((pair) => meant.has(pair)).forEach((pair) => met.add(pair));
      add('overlap', pairs.filter((pair) => !meant.has(pair)), at);
      add('text', missingTexts(unit, svg), at);
      add('pin-tip', lostTips(pins, turn, svg), at);
    }
  }
  // 重ならない向きもあるので、全部の向きを描いたときだけ言う。
  if (turns) add('overlap', [...meant].filter((pair) => !met.has(pair)).map((pair) => `noted.mjs に控えた重なりが無い (直ったら消す): ${pair}`));
  return done(symbol.units, units * used.length);
}

/** 一覧に載せる 1 枚。`at` が無ければ最初のユニットをそのままの向きで。 */
export function pictureOf(ref, symbols, at = null) {
  const [library, name] = ref.split('/');
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) return { svg: null, why: read.error };
  const { id, words } = at ?? { id: idOf(read.value, 0), words: '' };
  return drawUnit(id, words, ref, cardsOf(library, name, symbols));
}
