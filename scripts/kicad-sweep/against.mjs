// 記号 1 つの図を、KiCad 自身が描いた SVG と突き合わせる (`npm run kicad:compare` の中身)。
//
// 自分の読み手で読んだ物を自分の読み手で確かめても、読み違いは見つからない。ここの正解は KiCad の `kicad-cli sym export svg`。
// わざと変えている所 — 縮めた名前を刷らない・オペアンプの `−` の字・部品カードの名前 — は、同じ物に直してから比べる。
//
// 記号の中の、上か下に寄せた字は、回すと KiCad とわざと違う (known-kicad.json の `place` の 5 個)。KiCad は `r90` `r180` で
// 上下の寄せを裏返さないので、字が基準点の反対側へ移る (左右の寄せと `r180 mirror` では裏返す)。こちらは字を元の側に付けたまま回す。
import { kicadPlainName, readKicadSymbol, withCards } from '../../packages/fence-kit/src/index.ts';
import { kicadUnitOf } from '../../packages/circuit-fence/src/core/kicadPart.ts';
import { cardsOf, drawUnit, idOf, LETTERS, TURNS } from './checks.mjs';
import { linesOf, offsetsOf, strayPoints, textsOf } from './svgShapes.mjs';

export const AGAINST = {
  missing: 'KiCad の図が無い (書き出しが断った)',
  lost: 'KiCad にある線が、こちらの図に無い',
  extra: 'KiCad に無い線が、こちらの図にある',
  text: '字の過不足 (番号・名前・記号の中の字)',
  place: '字の置き場が違う (別のピンに付いて見える)',
};

/** 図の 1 mm (pt)。既定の間隔では 2.54 mm = 0.5 cm。 */
const PT_PER_MM = ((0.5 / 2.54) * 72.27) / 2.54;
/** 線のずれを許す幅 (mm)。座標の丸めと、弧を折れ線にした誤差のぶん。 */
const SLACK = 0.08;
/** 字の真ん中のずれを許す幅 (mm)。ピンは 2.54 mm おきなので、隣のピンの字とは取り違えない。 */
const NEAR = 1.27;
/** 図の置き場 (`5,5`) の座標 (mm)。 */
const ORIGIN = ((5 - 1) * 2 * 2.54) / 0.5;
/** これより小さい字の名前は刷らない (`kicadPart.ts` と同じ決め)。 */
const SMALLEST_NAME = 0.8;
/** 字の大きさ → 大文字の高さ。KiCad の `font-size` は字の高さの 4/3 倍。 */
const [ownCap, kicadCap] = [(size) => size * 0.7, (size) => size * 0.75];
/** KiCad が線で描く括弧の届く所: 束ねた番号 1 つあたりの幅 (mm)。番号を縦に積むので、数が多いほど遠くまで届く。 */
const BRACKET = 2;

/** 長さの無い線 (点)。紛れた物で、どちらの図でも見えない。 */
const isDrawn = (line) => line.some(([x, y]) => x !== line[0][0] || y !== line[0][1]);
const scaled = (lines) => lines.map((line) => line.map(([x, y]) => [x / PT_PER_MM, y / PT_PER_MM]));
const shifted = (lines, [dx, dy]) => lines.map((line) => line.map(([x, y]) => [x + dx, y + dy]));
const places = (points) => `${points.length} 点。${points[0].map((value) => value.toFixed(2)).join(',')} mm など`;

/** 同じ字の組を、近い順に取る。残った物が過不足。 */
export function pairTexts(own, theirs) {
  const pairs = own.flatMap((one, index) => theirs.flatMap((other, at) => (one.text === other.text ? [{ index, at, far: Math.hypot(one.x - other.x, one.y - other.y) }] : [])))
    .sort((a, b) => a.far - b.far);
  const [usedOwn, usedTheirs, matched] = [new Set(), new Set(), []];
  for (const { index, at } of pairs) {
    if (usedOwn.has(index) || usedTheirs.has(at)) continue;
    usedOwn.add(index);
    usedTheirs.add(at);
    matched.push([own[index], theirs[at]]);
  }
  return { matched, extra: own.filter((_one, index) => !usedOwn.has(index)), lost: theirs.filter((_one, index) => !usedTheirs.has(index)) };
}

/** 字の流れに直角な向きのずれ。流れの向きは字の大きさの違いで変わるので、寄せ (`anchor`) が同じ字だけ、合わせる点で見る。 */
export const apartOf = (own, other, isNudged = false) => {
  const [across, along] = own.isUpright ? [own.x - other.x, own.y - other.y] : [own.y - other.y, own.x - other.x];
  return own.anchor === other.anchor && !isNudged ? Math.hypot(across, along) : Math.abs(across);
};

const isStacked = (number) => number.startsWith('[');

function* candidates(theirs, own) {
  yield* offsetsOf(theirs, own, 16);
  yield* offsetsOf(theirs, own, 4, 800);
}

/** 線の過不足。重ね方の候補のうち、いちばん合う物で比べる。 */
function againstLines(own, theirs, unit, known) {
  // 束ねた番号の括弧を、KiCad は線で描く (こちらは字)。その近くだけは、こちらに無くてもよい。
  const stacked = unit.pins.filter(({ pin }) => !pin.hidden && isStacked(pin.number)).map(({ pin }) => {
    const radians = (pin.angle * Math.PI) / 180;
    return [ORIGIN + pin.x + (Math.cos(radians) * pin.length) / 2, ORIGIN - pin.y - (Math.sin(radians) * pin.length) / 2, BRACKET * (pin.number.split(',').length + 2)];
  });
  const isBracket = ([x, y]) => stacked.some(([a, b, reach]) => Math.hypot(x - a, y - b) < reach);
  const tried = [];
  // 角の多い記号 (長いコネクター) は、始めの 80 個では決まらないことがあるので、合わなければ広げて探し直す。
  for (const offset of known === null ? candidates(theirs, own) : [known]) {
    const moved = shifted(theirs, offset);
    const [lost, extra] = [strayPoints(moved, own, SLACK).filter((point) => !isBracket(point)), strayPoints(own, moved, SLACK)];
    tried.push({ offset, lost, extra });
    if (lost.length + extra.length === 0) break;
  }
  return tried.reduce((best, one) => (one.lost.length + one.extra.length < best.lost.length + best.extra.length ? one : best));
}

/** こちらの図の字を、KiCad の書き方に直す: まとめた番号を分け、部品カードの名前を KiCad の名前に戻す。 */
function asKicad(texts, unit) {
  const names = new Map(unit.pins.filter(({ fromCard, label }) => fromCard && label !== '').map(({ label, pin }) => [label, kicadPlainName(pin.name)]));
  const numbers = new Set(unit.pins.map(({ pin }) => pin.number));
  return texts.filter(({ text }) => !isStacked(text)).flatMap((one) => {
    const pieces = one.text.split(',');
    if (pieces.length > 1 && !numbers.has(one.text) && pieces.every((piece) => numbers.has(piece))) return pieces.map((text) => ({ ...one, text }));
    return [{ ...one, text: one.text === '−' ? '-' : names.get(one.text) ?? one.text }];
  });
}

/** 組にならなかった KiCad の字のうち、こちらがわざと刷らない物を除く: 名札と属性・縮めた名前・束ねた番号・重ねて刷った同じ字。 */
function withoutMeant(lost, matched, unit) {
  const { Reference: reference = '', ...properties } = unit.symbol.properties;
  const drop = Object.values(properties).map(kicadPlainName);
  for (const { pin } of unit.pins) {
    if (unit.symbol.showPinNames && pin.nameSize < SMALLEST_NAME) drop.push(kicadPlainName(pin.name));
    if (isStacked(pin.number)) drop.push(...pin.number.slice(1, -1).split(',').map((piece) => piece.trim()));
  }
  const printed = matched.map(([, theirs]) => theirs);
  return lost.filter((one) => {
    const at = drop.indexOf(one.text);
    if (at >= 0) drop.splice(at, 1);
    const isTwice = printed.some((other) => other.text === one.text && Math.hypot(other.x - one.x, other.y - one.y) < SLACK);
    // 名札は `U?`・`U?A`・`Q?NMOS` (ユニットに名前のある記号)。
    return at < 0 && !isTwice && !one.text.startsWith(`${reference}?`);
  });
}

/** KiCad の SVG を、線と字に開く。 */
export const drawnOf = (svg) => ({
  lines: linesOf(svg).filter(isDrawn),
  texts: textsOf(svg, kicadCap).map((one) => ({ ...one, text: kicadPlainName(one.text).trim() })),
});

/**
 * ユニット 1 つの図 (`svg`) と、KiCad の図 (`theirs` = `drawnOf` の答え)。
 * `centre` は KiCad の図で記号の原点が来る所。分かっていれば重ね方を探さず、そこで重ねる (置き場ごとずれていても見つかる)。
 */
export function againstUnit({ ref, unit, svg, theirs, centre = null }) {
  const own = scaled(linesOf(svg).filter(isDrawn));
  const known = centre === null ? null : [ORIGIN - centre[0], ORIGIN - centre[1]];
  const { offset: [dx, dy], lost: lostLines, extra: extraLines } = againstLines(own, theirs.lines, unit, known);
  const findings = [];
  const add = (check, count, detail) => { if (count > 0) findings.push({ check, count, detail: detail() }); };
  add('lost', lostLines.length, () => places(lostLines));
  add('extra', extraLines.length, () => places(extraLines));

  // 最後に置くのは名札と型番 (汎用の記号は名札だけ)。
  const captions = ref.startsWith('Device/') ? 1 : 2;
  const ownTexts = asKicad(textsOf(svg, ownCap).slice(0, -captions).map((one) => ({ ...one, x: one.x / PT_PER_MM, y: one.y / PT_PER_MM })), unit);
  const theirTexts = theirs.texts.map((one) => ({ ...one, x: one.x + dx, y: one.y + dy }));
  const { matched, extra: more, lost } = pairTexts(ownTexts, theirTexts);
  const less = withoutMeant(lost, matched, unit);
  add('text', more.length + less.length, () => [...more.map(({ text }) => `+${text}`), ...less.map(({ text }) => `-${text}`)].slice(0, 6).join(' '));
  // 名前を線の上に置く記号で、縮めた名前を刷らないピンは、空いた線の上に番号を置く (KiCad は線の下)。
  const lifted = new Set(unit.symbol.pinNameOffset === 0 ? unit.pins.filter(({ pin }) => pin.nameSize < SMALLEST_NAME).map(({ pin }) => pin.number) : []);
  // クロックの三角に重ねて刷る KiCad と違い、名前を三角の先へ寄せる。
  const nudged = new Set(unit.pins.filter(({ pin }) => pin.shape.includes('clock')).map(({ pin }) => kicadPlainName(pin.name).trim()));
  const far = matched.map(([one, other]) => ({ text: one.text, apart: apartOf(one, other, nudged.has(one.text)) }))
    .filter(({ text, apart }) => apart > NEAR && !lifted.has(text));
  add('place', far.length, () => `${far[0].text} が ${far[0].apart.toFixed(2)} mm ずれる`);
  return findings;
}

/**
 * 記号 1 つ。`theirsOf(記号, ユニット, 向き)` は KiCad の図 (`drawnOf` の答えと `centre`)。無ければ null。
 * `turns` は比べる向き (`checks.mjs` の `TURNS` の形)。
 */
export function against(ref, symbols, theirsOf, turns = TURNS.slice(0, 1)) {
  const [library, name] = ref.split('/');
  const read = readKicadSymbol(name, (wanted) => symbols.get(wanted) ?? null);
  if (!read.ok) return { ref, units: 0, figures: 0, findings: [] };
  const cards = cardsOf(library, name, symbols);
  const units = Math.min(read.value.units, LETTERS);
  const all = Array.from({ length: units }, (_, index) => {
    const id = idOf(read.value, index);
    return turns.flatMap((turn) => {
      const at = { id, words: turn.words };
      const theirs = theirsOf(name, index + 1, turn);
      if (theirs === null) return [{ check: 'missing', count: 1, detail: `ユニット ${index + 1}`, at }];
      const unit = withCards(cards, () => kicadUnitOf(id, ref, turn));
      const { svg, why } = drawUnit(id, turn.words, ref, cards);
      if (svg === null) return [{ check: 'extra', count: 1, detail: why, at }];
      return againstUnit({ ref, unit, svg, theirs: theirs.drawn, centre: theirs.centre }).map((one) => ({ ...one, at }));
    });
  }).flat();
  const findings = Object.keys(AGAINST).flatMap((check) => {
    const some = all.filter((one) => one.check === check);
    return some.length === 0 ? [] : [{ ...some[0], count: some.reduce((sum, one) => sum + one.count, 0) }];
  });
  return { ref, units, figures: units * turns.length, findings };
}
