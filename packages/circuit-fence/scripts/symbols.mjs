#!/usr/bin/env node
// 2 端子の記号の形を、TeX (circuitikz) に描かせた図から取り出して表にする (52 の docs/185 の区切り 2b)。
//
//   npm run build --workspace=circuit-fence
//   node packages/circuit-fence/scripts/symbols.mjs
//
// 書き出す物は 1 つ。**生成物**で、手では直さない。
//
// - src/core/draw/symbols.generated.ts — 種類ごとの、線の端・字を掛ける縁までの距離・形 (パス)
//
// なぜ機械で取り出すか: 記号は 40 種類を越え、形は circuitikz の中に式で書いてある。手で写すと数を写し違える。
// 正は TeX の図なので、TeX に横向きで 1 つずつ描かせ、出てきた SVG のパスを記号の真ん中を原点にして控える。
// 自前の描き手 (src/core/draw/) は、それを部品の向きに回して置くだけ。
//
// 取り出し方: 種類ごとに「X1: <種類> 1,1 3,1 <値>」を描く。
//   1 本目のパス    … 両端の線 (リード)。切れ目から、線が記号の体に届く所を読む
//   字より前のパス  … 記号の形。部品と一緒に回る
//   字より後のパス  … こちらが描き足した中身 (丸い電源の波)。回さずに置く
//   字              … 名札と値の基線から、字を掛ける縁までの距離を逆算する。記号の中の字 (計器の V) は置き場を控える
//
// **線の太さは既定 (0.8 pt) で取り出す。** 太さで形が変わる記号があるので、既定でない図は自前で描かない (描き手の側で断る)。

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { CHECK_WIRES, DOT, DOT_COLOR, THICK_WIRE, WIRE, absolute, dotCentres, elementsOf, glyphText, lookOf, moved, round, sameShape, textAt, thickOf, widthsAt } from './svgShapes.mjs';

const require = createRequire(import.meta.url);
const core = require('../dist/core.cjs');
const tikz = require('node-tikzjax');
const tex2svg = typeof tikz.default === 'function' ? tikz.default : tikz.default.default;

const OUT = new URL('../src/core/draw/symbols.generated.ts', import.meta.url);

/** 取り出す種類。値は図に書く値 (単位の付く種類は数、型番の種類は字)。 */
const TYPES = process.argv.slice(2).length > 0 ? process.argv.slice(2) : [
  'ecap', 'varicap', 'inductor', 'photoresistor', 'thermistor', 'varistor', 'crystal',
  'diode', 'zener', 'schottky', 'diac', 'isource', 'battery',
  'switch', 'switch-nc', 'button', 'button-nc', 'reed', 'fuse', 'ferrite-bead', 'lamp', 'speaker', 'mic', 'tline',
  'buzzer', 'earphone', 'motor', 'ammeter', 'voltmeter', 'ohmmeter', 'wattmeter', 'galvanometer', 'detector',
  'vsource', 'sine', 'square', 'triangle', 'led', 'photodiode',
  'potentiometer', 'thyristor', 'triac', 'solar',
];

/**
 * 3 本目のピンを持つ 2 端子の記号と、そのアンカー (線が \`P1.w\` を指す先)。赤い点を打って座標を読む (multipoles.mjs と同じ)。
 */
const ANCHORS = { potentiometer: ['wiper'], thyristor: ['gate'], triac: ['gate'] };

/**
 * 可変の矢のある記号。矢を右上へ向けるため、置いた向き (laid) で \`mirror\` \`invert\` が付く (parts.ts の \`tunableOptions\`)。
 * 向きごとに \`種類|向き\` の鍵で控える。描かせるのはどれも横向きで、その向きで付くオプションに差し替える
 * (オプションは部品と一緒に回る記号の中の変換なので、横向きで描かせて回しても同じ形になる)。
 */
const TUNABLE = ['resistor-var', 'capacitor-var'];
/** 置いた向きと、その向きになる番地 (y は下へ増える)。 */
const LAID = { right: '1,1 3,1', left: '3,1 1,1', up: '1,3 1,1', down: '1,1 1,3' };
const KEYS = [...TYPES, ...(process.argv.slice(2).length > 0 ? [] : TUNABLE.flatMap((type) => Object.keys(LAID).map((laid) => `${type}|${laid}`)))];

/** その向きに置いたときの、記号名の後ろのオプション (\`, mirror, invert\`)。 */
function laidOptions(type, laid, standard) {
  const compiled = core.compileCircuit(`parts:\n  X1: ${type} ${LAID[laid]} QQ\nstyle:\n  stamp: off\n  standard: ${standard}\n`);
  return /to\[[^,\]]+((?:, (?:mirror|invert))*)/.exec(compiled.tex ?? '')?.[1] ?? '';
}

/** 1 cm の pt と、描かせる部品の長さ (番地 2 つぶん = 4 cm)。 */
const PT_PER_CM = 72.27 / 2.54;
const SPAN = 4 * PT_PER_CM;
/** 字の置き場の決まり (draw/labelPlace.ts と同じ数)。 */
const LABEL_SPACE = 3.229;
const BELOW_DROP = LABEL_SPACE / 2 + 8.4;


/** エンジン (TeX → SVG) の外枠のずれ (pt)。draw/canvas.ts と同じ数。 */
const ENGINE_SHIFT = 0.27;

/** to[...] の中の、名札と値のオプション (\`, l_={…}\` \`, a^={…}\`) を消す。中の括弧は釣り合わせて読む。 */
function withoutLabels(tex) {
  let out = tex;
  for (;;) {
    const start = out.search(/, (?:l_|a\^)=\{/);
    if (start === -1) return out;
    let depth = 0;
    let end = out.indexOf('{', start);
    for (; end < out.length; end += 1) {
      if (out[end] === '{') depth += 1;
      else if (out[end] === '}' && --depth === 0) break;
    }
    out = out.slice(0, start) + out.slice(end + 1);
  }
}

async function capture(key, standard, wire = WIRE) {
  const [type, laid] = key.split('|');
  const thickness = wire === WIRE ? '' : `  wire-width: ${wire}\n`;
  const source = `parts:\n  X1: ${type} 1,1 3,1 QQ\nstyle:\n  stamp: off\n  standard: ${standard}\n${thickness}`;
  const compiled = core.compileCircuit(source);
  if (compiled.tex === null) throw new Error(`${type}: 組めなかった (${compiled.errors.map((error) => error.message).join(' / ')})`);
  // 向きの鍵なら、横向きに付いたオプションを、その向きで付くオプションに差し替える。
  const tex = laid === undefined
    ? compiled.tex
    : compiled.tex.replace(/(to\[[^,\]]+)((?:, (?:mirror|invert))*)/, (_all, head) => `${head}${laidOptions(type, laid, standard)}`);
  // ピンのアンカーに赤い点を打つ。点は形から外して、座標だけ読む。
  const anchors = ANCHORS[type] ?? [];
  const dotted = tex.replace('\\end{circuitikz}', `${anchors.map((anchor) => `\\fill[${DOT_COLOR}] (part-X1.${anchor}) circle (${DOT}pt);`).join('\n')}\n\\end{circuitikz}`);
  const drawn = elementsOf(await tex2svg(dotted));
  const dots = drawn.filter((element) => element.kind === 'path' && element.look.fill === DOT_COLOR);
  const elements = drawn.filter((element) => !dots.includes(element));
  const points = dotCentres(dots);
  if (points.length !== anchors.length) throw new Error(`${type}: 点の数が合わない (${points.length}・${anchors.length})`);
  const paths = elements.filter((element) => element.kind === 'path');
  // 目印の字 (こちらが差し込む字の場所) と、circuitikz が記号の中に自分で描く字 (バリスタの U) を分ける。
  const isMark = (element) => element.look.fill === '#fe00fe';
  const texts = elements.filter((element) => element.kind === 'text' && isMark(element));
  const glyphs = elements.filter((element) => element.kind === 'text' && !isMark(element));
  if (texts.length !== compiled.notes.length) throw new Error(`${type}: 字の数が合わない`);

  // 1 本目のパスが両端の線。始まりが from、切れ目の両側が記号の体の端。
  const lead = absolute(paths[0].look.d);
  const [, fromX, fromY] = lead[0];
  const xs = lead.filter(([name]) => name !== 'Z').map(([, x]) => x);
  if (Math.abs(Math.max(...xs) - fromX - SPAN) > 0.01 || lead.some(([name, , y]) => name !== 'Z' && Math.abs(y - fromY) > 0.01)) {
    throw new Error(`${type}: 1 本目のパスが両端の線ではない`);
  }
  const cx = fromX + SPAN / 2;
  // 線の切れ目 (M で飛ぶ所) のうち、いちばん広い物が記号の体。
  const gaps = lead.flatMap((command, index) => (command[0] === 'M' && index > 0 ? [[lead[index - 1][1], command[1]]] : []))
    .filter(([a, b]) => b - a > 1);
  const [leadIn, leadOut] = gaps.length === 0 ? [0, 0] : gaps.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0].map((x) => round(x - cx));

  const firstText = elements.findIndex((element) => element.kind === 'text');
  const symbol = [];
  // 両端の線のパスに、体の中の線が一緒に入っている記号がある (ヒューズを貫く線、電池の極板までの短い線)。
  // 切れ目の内側にある線は、記号の形として控える。
  const inside = [];
  lead.forEach((command, index) => {
    const next = lead[index + 1];
    if (next === undefined || next[0] !== 'L') return;
    const [a, b] = [command[1] - cx, next[1] - cx].sort((p, q) => p - q);
    if (a >= leadIn - 0.01 && b <= leadOut + 0.01 && b - a > 0.01) inside.push(['M', command[1], command[2]], ['L', next[1], next[2]]);
  });
  if (inside.length > 0) symbol.push({ width: 1, fill: 'none', d: moved(inside, cx, fromY) });
  const upright = [];
  elements.forEach((element, index) => {
    if (element.kind !== 'path' || element === paths[0]) return;
    (index < firstText ? symbol : upright).push({ ...lookOf(element), d: moved(absolute(element.look.d), cx, fromY) });
  });

  // 字: 名札 (下) と値 (上) の基線から、字を掛ける縁までの距離を逆算する。ほかの字は記号の中の字。
  const noted = texts.map((text, index) => ({ ...textAt(text), text: compiled.notes[index].text }));
  const below = noted.find((one) => one.text === 'X1');
  const above = noted.find((one) => one.text === 'QQ');
  if (below === undefined || above === undefined) throw new Error(`${type}: 名札か値が出ていない`);
  // 記号の中の字。目印の字は箱の真ん中に置かれ、circuitikz が描く字は左端から始まる。
  const inner = [
    ...noted.filter((one) => one !== below && one !== above).map((one) => ({ ...one, anchor: 'middle' })),
    ...glyphs.map((glyph) => ({ ...textAt(glyph), text: glyphText(glyph.look['font-family'], glyph.text), anchor: 'start', turns: true })),
  ].map((one) => ({
    text: one.text, x: round(one.x - cx), y: round(one.y - fromY), size: one.size, anchor: one.anchor,
    ...(one.turns === true ? { turns: true } : {}),
  }));

  // 記号の上下の外枠 (y は下向き。軸からの距離)。名札と値と、記号の横に置く字のノードを抜いた図から読む —
  // TeX は記号の線の太さを外枠に足したり足さなかったりする (光の矢じりは足し、サーミスタの斜めの線の端は足さない) ので、式にせず控える。
  const bare = await tex2svg(withoutLabels(tex).split('\n').filter((line) => !/^\\node\[/.test(line)).join('\n'));
  const [, top, , height] = (/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(bare) ?? []).slice(1).map(Number);
  // 図の原点は外枠で変わるので、軸の高さはこの図の両端の線から読み直す。
  const bareLead = absolute(elementsOf(bare).find((element) => element.kind === 'path').look.d);
  const axis = bareLead[0][2];
  const extent = { top: round(top - ENGINE_SHIFT - axis), bottom: round(top + height - ENGINE_SHIFT - axis) };

  return {
    leadIn, leadOut,
    extent,
    north: round(fromY - above.y - LABEL_SPACE),
    south: round(below.y - fromY - BELOW_DROP),
    paths: symbol,
    ...(anchors.length === 0 ? {} : {
      anchors: Object.fromEntries(anchors.map((anchor, index) => [anchor, [round(points[index][0] - cx), round(points[index][1] - fromY)]])),
    }),
    ...(upright.length === 0 ? {} : { upright }),
    ...(inner.length === 0 ? {} : { inner }),
  };
}

/**
 * american の電圧 (\`v=\`) の ± と値の置き場。circuitikz の \`\\pgf@circ@drawvoltagegeneric\` は、± を線に沿って
 * 「始点から矢の長さ (記号の長さの 1/16) 進んだ点」と「記号の体の端」の 0.7 (フェンスの \`distance from node\`) の所に、
 * 線から \`sign\` だけ離して置き、値はその真ん中からさらに持ち上げた所 (\`label\`) に置く。線からの距離は種類ごとの
 * 高さや微調整で変わるので、横向きに描かせた図から測る。線に沿った置き場が式と合わない種類 (電源) は控えない。
 */
const ARROW_LENGTH = (1.2 * PT_PER_CM) / 16;
const DISTANCE_FROM_NODE = 0.7;
/** cmr10 の + の幅・深さ、ノードの外側の余白 (線の太さの半分)、値のノードの余白 (\`inner sep=2pt\`)。 */
const SIGN_WIDTH = 7.7778;
const SIGN_DEPTH = 0.8333;
const SIGN_HEIGHT = 5.8333;
const OUTER_SEP = WIRE / 2;
const VOLTAGE_SEP = 2;

async function glyphsAt(type, cells) {
  const compiled = core.compileCircuit(`parts:\n  X1: ${type} 1,1 ${1 + cells},1 v=VV\nstyle:\n  stamp: off\n`);
  if (compiled.tex === null) return null;
  const elements = elementsOf(await tex2svg(compiled.tex));
  const lead = absolute(elements.find((element) => element.kind === 'path').look.d);
  const [, fromX, axis] = lead[0];
  const glyphOf = (text) => elements.find((element) => element.kind === 'text' && element.look.fill !== '#fe00fe'
    && glyphText(element.look['font-family'], element.text) === text);
  const plus = glyphOf('+');
  const minus = glyphOf('−');
  const marks = elements.filter((element) => element.kind === 'text' && element.look.fill === '#fe00fe');
  const label = marks[compiled.notes.findIndex((note) => note.text === 'VV')];
  if (plus === undefined || minus === undefined || label === undefined) return null;
  const centreOf = (glyph) => textAt(glyph).x + SIGN_WIDTH / 2;
  return { fromX, axis, cx: fromX + (cells * SPAN) / 4, span: (cells * SPAN) / 2, plusX: centreOf(plus), minusX: centreOf(minus), plusY: textAt(plus).y, labelY: textAt(label).y };
}

/** 電圧の置き場を測るときの、記号の体の端。素の線 (\`short\`) は体が無いので、両端とも真ん中。 */
const bodyOf = (type, standard) => (type === 'short' ? { leadIn: 0, leadOut: 0 } : capture(type, standard));

async function captureVoltage(type) {
  const short = await glyphsAt(type, 2);
  if (short === null) return null;
  const symbol = await bodyOf(type, 'american');
  const { fromX, axis, cx } = short;
  const sign = round(axis - short.plusY - SIGN_DEPTH - OUTER_SEP);
  const label = round(axis - short.labelY - VOLTAGE_SEP - OUTER_SEP);
  const flat = (end, body) => end + Math.sign(body - end) * ARROW_LENGTH + DISTANCE_FROM_NODE * (body - end - Math.sign(body - end) * ARROW_LENGTH);
  // 線に沿った置き場が式どおりなら、線からの距離だけを控える。
  if (Math.abs(short.plusX - flat(fromX, cx + symbol.leadIn)) <= 0.05 && Math.abs(short.minusX - flat(fromX + SPAN, cx + symbol.leadOut)) <= 0.05) {
    return { sign, label };
  }
  // 式と違う種類 (\`distance from node\` が種類で違う。フェライトビーズは 0.4) は、端からの距離 = k + t × 体までの距離を
  // 長さの違う 2 枚から解き、出口の側でも合うかを確かめる。電源の類 (± が記号の真ん中から決まり、t が 1 になる) は、置き方が違うので電源の表に回す。
  const long = await glyphsAt(type, 3);
  if (long === null) return null;
  const reachOf = (g) => ({ d: g.plusX - g.fromX, body: g.cx + symbol.leadIn - g.fromX, back: g.fromX + g.span - g.minusX, bodyBack: g.fromX + g.span - (g.cx + symbol.leadOut) });
  const [one, two] = [reachOf(short), reachOf(long)];
  const t = (two.d - one.d) / (two.body - one.body);
  const k = one.d - t * one.body;
  const fits = (reach) => Math.abs(k + t * reach.bodyBack - reach.back) < 0.05;
  if (!fits(one) || !fits(two) || t < 0.05 || t > 0.99) return null;
  return { sign, label, k: round(k), t: round(t) };
}

/**
 * european と jis の電圧の矢 (52 の docs/185)。circuitikz 1.0 の \`pgfcircvoltage.tex\` は、矢の両端を 2 通りに決める:
 *
 * - **ふつうの部品** (\`flat\`): 端から矢の長さ進んだ点と記号の体の端の 0.7 の所を、線から \`shift\` だけ離す (american の ± と同じ)。
 *   弓 (european) の制御点は記号の真ん中から決まる (\`bump b\`)。jis はまっすぐな線で、制御点が無い
 * - **電源の類** (\`fixed\`): 端も記号の真ん中から決まる (\`bump a\`)。線の長さで動かない
 *
 * 電圧の無い図との差のパスを矢の線と見なし、長さの違う 2 枚 (番地 2 つ・3 つ) を比べて見分ける。座標は記号の真ん中を原点に、
 * 線の進む向きを x、その左を y (y は上向き)。値の置き場は描き手が決める (制御点の真ん中。線なら両端の真ん中)。
 */
const subpathsOf = (d) => {
  const out = [];
  for (const command of absolute(d)) {
    if (command[0] === 'M') out.push([command]);
    else out.at(-1)?.push(command);
  }
  return out;
};

async function arcOf(type, standard, cells) {
  const at = `1,1 ${1 + cells},1`;
  const base = core.compileCircuit(`parts:\n  X1: ${type} ${at}\nstyle:\n  stamp: off\n  standard: ${standard}\n`);
  const withVoltage = core.compileCircuit(`parts:\n  X1: ${type} ${at} v=VV\nstyle:\n  stamp: off\n  standard: ${standard}\n`);
  if (base.tex === null || withVoltage.tex === null) return null;
  const pathsOf = async (tex) => elementsOf(await tex2svg(tex)).filter((element) => element.kind === 'path');
  const [before, after] = [await pathsOf(base.tex), await pathsOf(withVoltage.tex)];
  // 描くたびに外枠で原点が動くので、線の始点からの相対で比べる。丸めで 0.01 pt ずれることがあるので、0.05 pt まで同じと見なす。
  const relativeOf = (paths) => {
    const [, x, y] = absolute(paths[0].look.d)[0];
    // 弧 (A) は半径・傾き・旗を持つので、終点の 2 つだけをずらす。
    const shiftOf = (name, index) => (name === 'A' ? (index === 5 ? x : index === 6 ? y : 0) : index % 2 === 0 ? x : y);
    return (sub) => sub.map(([name, ...v]) => [name, ...v.map((value, index) => value - shiftOf(name, index))]);
  };
  const near = (one, other) => one.length === other.length && one.every(([name, ...v], index) => {
    const [otherName, ...w] = other[index];
    return name === otherName && v.length === w.length && v.every((value, k) => Math.abs(value - w[k]) < 0.05);
  });
  const seen = before.flatMap((path) => subpathsOf(path.look.d).map(relativeOf(before)));
  const fresh = after.filter((path) => (path.look.fill ?? '') === 'none')
    .flatMap((path) => subpathsOf(path.look.d).filter((sub) => !seen.some((old) => near(old, relativeOf(after)(sub)))));
  if (fresh.length !== 1) return null;
  const [[, x0, y0], last] = fresh[0];
  if (fresh[0].length !== 2 || (last[0] !== 'C' && last[0] !== 'L')) return null;
  const lead = absolute(after[0].look.d);
  const [, fromX, axis] = lead[0];
  const cx = fromX + (cells * SPAN) / 4;
  const rel = (x, y) => [round(x - cx), round(axis - y)];
  let points = last[0] === 'C'
    ? [rel(x0, y0), rel(last[1], last[2]), rel(last[3], last[4]), rel(last[5], last[6])]
    : [rel(x0, y0), rel(last[1], last[2])];
  if (points[0][0] > points.at(-1)[0]) points = points.reverse();
  return { points, fromX, cx };
}

async function captureArc(type, standard) {
  const [short, long] = [await arcOf(type, standard, 2), await arcOf(type, standard, 3)];
  if (short === null || long === null || short.points.length !== long.points.length) return null;
  const curve = short.points.length === 4 ? { c1: short.points[1], c2: short.points[2] } : {};
  const same = (one, other) => Math.abs(one[0] - other[0]) < 0.02 && Math.abs(one[1] - other[1]) < 0.02;
  // 制御点は記号の真ん中から決まるので、長さで動かない。
  if (short.points.length === 4 && !(same(short.points[1], long.points[1]) && same(short.points[2], long.points[2]))) return null;
  const [from, to] = [short.points[0], short.points.at(-1)];
  if (same(from, long.points[0]) && same(to, long.points.at(-1))) return { kind: 'fixed', from, to, ...curve };
  // 端が長さで動くなら、端からの距離 = k + t × (端から記号の体までの距離)。種類ごとに設定 (distance from node) が違うので、
  // 2 つの長さから k と t を解き、出口の側でも同じ式になるかを確かめる。
  const symbol = await bodyOf(type, standard);
  const reachOf = ({ points, fromX, cx }) => ({ d: points[0][0] + cx - fromX, body: cx + symbol.leadIn - fromX,
    back: cx + (cx - fromX) - (points.at(-1)[0] + cx), bodyBack: (cx - fromX) - symbol.leadOut });
  const [one, two] = [reachOf(short), reachOf(long)];
  const t = (two.d - one.d) / (two.body - one.body);
  const k = one.d - t * one.body;
  const fits = (reach) => Math.abs(k + t * reach.bodyBack - reach.back) < 0.05;
  if (!fits(one) || !fits(two) || Math.abs(from[1] - to[1]) > 0.02) return null;
  return { kind: 'flat', shift: from[1], k: round(k), t: round(t), ...curve };
}

const arcs = [];
for (const standard of process.argv.slice(2).length > 0 ? [] : ['european', 'jis']) {
  const lines = [];
  // 素の線 (\`short\`) の european の矢は、置く向きで弓なりになったりまっすぐになったりする (右向きと斜めはまっすぐ、左向きと縦は曲がる)。
  // 右向きの図から測った形では合わないので控えず、TeX に任せる。
  for (const type of ['resistor', 'capacitor', ...(standard === 'jis' ? ['short'] : []), ...TYPES, ...TUNABLE]) {
    const arc = await captureArc(type, standard);
    console.log(`${standard} ${type} の電圧の矢: ${arc === null ? '控えない (TeX に任せる)' : arc.kind}`);
    if (arc !== null) lines.push(`    ${JSON.stringify(type)}: ${JSON.stringify(arc)},`);
  }
  arcs.push(`  ${standard}: {\n${lines.join('\n')}\n  },`);
}

/**
 * 電源の類の american の ± (circuitikz 1.0 の \`\\pgf@circ@drawvoltagegenerator\`)。± は記号の真ん中から決まる所
 * (\`bump a\`) に、ノードの真ん中を合わせて置く。線の長さで動かないことを、長さの違う 2 枚で確かめる。
 * 座標は記号の真ん中を原点に、線の進む向きを x、その左を y (y は上向き)。± の箱の真ん中。
 */
async function signsOf(type, cells) {
  const compiled = core.compileCircuit(`parts:\n  X1: ${type} 1,1 ${1 + cells},1 v=VV\nstyle:\n  stamp: off\n`);
  if (compiled.tex === null) return null;
  const elements = elementsOf(await tex2svg(compiled.tex));
  const [, fromX, axis] = absolute(elements.find((element) => element.kind === 'path').look.d)[0];
  const cx = fromX + (cells * SPAN) / 4;
  const centreOf = (text) => {
    const glyph = elements.find((element) => element.kind === 'text' && element.look.fill !== '#fe00fe'
      && glyphText(element.look['font-family'], element.text) === text);
    if (glyph === undefined) return null;
    const at = textAt(glyph);
    return [round(at.x + SIGN_WIDTH / 2 - cx), round(axis - (at.y - (SIGN_HEIGHT - SIGN_DEPTH) / 2))];
  };
  const [plus, minus] = [centreOf('+'), centreOf('−')];
  return plus === null || minus === null ? null : { plus, minus };
}

async function captureSourceSigns(type) {
  const [short, long] = [await signsOf(type, 2), await signsOf(type, 3)];
  if (short === null || long === null) return null;
  const same = (one, other) => Math.abs(one[0] - other[0]) < 0.02 && Math.abs(one[1] - other[1]) < 0.02;
  return same(short.plus, long.plus) && same(short.minus, long.minus) ? short : null;
}

const voltages = [];
const sourceSigns = [];
for (const type of process.argv.slice(2).length > 0 ? [] : ['resistor', 'capacitor', 'short', ...TYPES, ...TUNABLE]) {
  const voltage = await captureVoltage(type);
  console.log(`american ${type} の電圧: ${voltage === null ? '控えない (TeX に任せる)' : `± ${voltage.sign}・値 ${voltage.label}`}`);
  if (voltage !== null) {
    voltages.push(`  ${JSON.stringify(type)}: ${JSON.stringify(voltage)},`);
    continue;
  }
  const signs = await captureSourceSigns(type);
  console.log(`american ${type} の電源の ±: ${signs === null ? '控えない (TeX に任せる)' : `+ ${signs.plus.join(',')}・− ${signs.minus.join(',')}`}`);
  if (signs !== null) sourceSigns.push(`  ${JSON.stringify(type)}: ${JSON.stringify(signs)},`);
}

/** 線の幅を図の線の太さとの比に直した形。 */
const atWire = (symbol, wire) => ({
  ...symbol, paths: widthsAt(symbol.paths, wire), ...(symbol.upright === undefined ? {} : { upright: widthsAt(symbol.upright, wire) }),
});

/** 太さで形の変わる記号。点が太さに比例して動くなら、THICK_WIRE の形の違う欄を `thick` に控える (描き手が按分する)。 */
async function boundSymbol(taken, thick, captureAt) {
  const checks = [];
  for (const wire of CHECK_WIRES) checks.push([wire, atWire(await captureAt(wire), wire)]);
  const extra = thickOf(taken, atWire(thick, THICK_WIRE), checks);
  return extra === null ? { ...taken, widthBound: true } : { ...taken, widthBound: true, thick: extra };
}

// 記号の流儀 (standard:) ごとに取り出す。american と同じ形の種類は控えない (表を太らせない)。
// 抵抗とコンデンサは american だけ手で式にしてあるので、ほかの流儀の分はここで取り出す。
const STANDARDS = ['american', 'european', 'jis'];
const blocks = [];
const american = new Map();
for (const standard of STANDARDS) {
  const lines = [];
  for (const type of standard === 'american' ? KEYS : ['resistor', 'capacitor', ...KEYS]) {
    const taken = await capture(type, standard);
    // 線の太さを変えると形の変わる記号 (矢じりは線の太さで大きくなる) は、ほかの太さの図で使えない。
    const thick = await capture(type, standard, THICK_WIRE);
    const free = sameShape(taken.paths, widthsAt(thick.paths, THICK_WIRE)) && sameShape(taken.upright, widthsAt(thick.upright, THICK_WIRE)) && sameShape(taken.inner, thick.inner);
    const symbol = free ? taken : await boundSymbol(taken, thick, (wire) => capture(type, standard, wire));
    const spelled = JSON.stringify(symbol);
    if (standard === 'american') american.set(type, spelled);
    else if (american.get(type) === spelled) continue;
    lines.push(`    ${JSON.stringify(type)}: ${spelled},`);
    console.log(`${standard} ${type}: パス ${symbol.paths.length} 本${symbol.upright ? `・回さないパス ${symbol.upright.length} 本` : ''}${symbol.inner ? `・中の字 ${symbol.inner.map((one) => one.text).join('')}` : ''}`
      + `、体 ${symbol.leadIn}〜${symbol.leadOut}、縁 上 ${symbol.north}・下 ${symbol.south}`);
  }
  blocks.push(`  ${standard}: {\n${lines.join('\n')}\n  },`);
}

writeFileSync(OUT, `// 生成物。手で直さない — node packages/circuit-fence/scripts/symbols.mjs で作り直す。
// circuitikz 1.0 (フェンスの TeX) に横向きで描かせた記号を、真ん中を原点にして控えた物。座標は pt で **y は下向き** (SVG の向き)。

/** パスの命令。どれも絶対座標 (M・L は点、C は制御点 2 つと点、A は弧、Z は閉じる)。 */
export type PathCommand = readonly [string, ...number[]];

export type SymbolPath = {
  /** 線の太さ (図の線の太さとの比。0 は線なし)。 */
  readonly width: number;
  readonly fill: 'none' | 'ink' | 'paper';
  readonly join?: string;
  readonly cap?: string;
  /** 点線の模様 (SVG の \`stroke-dasharray\`)。 */
  readonly dash?: string;
  readonly d: readonly PathCommand[];
};

export type CapturedSymbol = {
  /** 両端の線が記号の体に届く所 (真ん中からの距離。入り側は負)。 */
  readonly leadIn: number;
  readonly leadOut: number;
  /** 字を掛ける縁までの距離 (進む向きの左が north、右が south)。 */
  readonly north: number;
  readonly south: number;
  /** 記号の上下の外枠 (y は下向き。軸からの距離。名札と値を抜いた TeX の図から読んだ物)。 */
  readonly extent: { readonly top: number; readonly bottom: number };
  /** 記号の形。部品と一緒に回る。 */
  readonly paths: readonly SymbolPath[];
  /** 3 本目のピンのアンカー (ポテンショメータの \`wiper\`、サイリスタの \`gate\`)。部品と一緒に回る。 */
  readonly anchors?: Readonly<Record<string, readonly [number, number]>>;
  /** 回さずに置く形 (丸い電源の中の波)。 */
  readonly upright?: readonly SymbolPath[];
  /** 線の太さを変えると形の変わる記号 (矢じりのある記号など)。\`thick\` が無ければ線の太さ 0.8 pt の図でだけ使う。 */
  readonly widthBound?: true;
  /** 線の太さ 1.6 pt の形のうち 0.8 pt の形と違う欄。点が太さに比例して動く記号にだけあり、描き手が太さで按分する。 */
  readonly thick?: Partial<Omit<CapturedSymbol, 'widthBound' | 'thick'>>;
  /** 記号の中の字。計器の V は回さずに置き、バリスタの U は記号と一緒に回る (turns)。x は寄せ (anchor) の点、y は基線。 */
  readonly inner?: readonly { readonly text: string; readonly x: number; readonly y: number; readonly size: number; readonly anchor: string; readonly turns?: boolean }[];
};

/**
 * 記号の流儀 (\`standard:\`) ごとの表。european と jis には、american と形の違う種類だけが載る
 * (載っていない種類は american の形で描く)。
 */
export const CAPTURED: Readonly<Record<'american' | 'european' | 'jis', Readonly<Record<string, CapturedSymbol>>>> = {
${blocks.join('\n')}
};

/**
 * american の電圧 (\`v=\`) の、線から ± のノードを掛ける点までの距離 (\`sign\`) と、値のノードを掛ける点までの距離 (\`label\`)。pt。
 * \`k\` \`t\` のある種類は、± の線に沿った置き場が「端から k + t × 体までの距離」(無ければ矢の長さと 0.7 の式)。
 * 載っていない種類の電圧は TeX に任せる。
 */
export const VOLTAGES: Readonly<Record<string, { readonly sign: number; readonly label: number; readonly k?: number; readonly t?: number }>> = {
${voltages.join('\n')}
};

/** 電源の類の american の ± の箱の真ん中 (記号の真ん中から、線の向きを x、左を y。y は上向き)。値は 2 つの真ん中に掛ける。 */
export const SOURCE_SIGNS: Readonly<Record<string, { readonly plus: readonly [number, number]; readonly minus: readonly [number, number] }>> = {
${sourceSigns.join('\n')}
};

/** european と jis の電圧の矢 (\`flat\` は端が線の長さで動く — 端からの距離が \`k + t ×\` 端から記号の体までの距離、\`fixed\` は記号の真ん中から決まる)。座標は真ん中から、線の向きを x、左を y (上向き)。 */
export type VoltageArc =
  | { readonly kind: 'flat'; readonly shift: number; readonly k: number; readonly t: number; readonly c1?: readonly [number, number]; readonly c2?: readonly [number, number] }
  | { readonly kind: 'fixed'; readonly from: readonly [number, number]; readonly to: readonly [number, number];
      readonly c1?: readonly [number, number]; readonly c2?: readonly [number, number] };

export const VOLTAGE_ARCS: Readonly<Record<'european' | 'jis', Readonly<Record<string, VoltageArc>>>> = {
${arcs.join('\n')}
};
`);
console.log(`${KEYS.length} 種類を ${OUT.pathname} に書いた`);
