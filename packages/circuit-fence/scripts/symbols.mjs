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
import { DOT, DOT_COLOR, WIRE, absolute, dotCentres, elementsOf, glyphText, lookOf, moved, round, textAt } from './svgShapes.mjs';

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

async function capture(key, standard) {
  const [type, laid] = key.split('|');
  const source = `parts:\n  X1: ${type} 1,1 3,1 QQ\nstyle:\n  stamp: off\n  standard: ${standard}\n`;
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
const OUTER_SEP = WIRE / 2;
const VOLTAGE_SEP = 2;

async function captureVoltage(type) {
  const compiled = core.compileCircuit(`parts:\n  X1: ${type} 1,1 3,1 v=VV\nstyle:\n  stamp: off\n`);
  if (compiled.tex === null) return null;
  const elements = elementsOf(await tex2svg(compiled.tex));
  const lead = absolute(elements.find((element) => element.kind === 'path').look.d);
  const [, fromX, axis] = lead[0];
  const cx = fromX + SPAN / 2;
  const glyphOf = (text) => elements.find((element) => element.kind === 'text' && element.look.fill !== '#fe00fe'
    && glyphText(element.look['font-family'], element.text) === text);
  const plus = glyphOf('+');
  const minus = glyphOf('−');
  const marks = elements.filter((element) => element.kind === 'text' && element.look.fill === '#fe00fe');
  const label = marks[compiled.notes.findIndex((note) => note.text === 'VV')];
  if (plus === undefined || minus === undefined || label === undefined) return null;
  const symbol = await capture(type, 'american');
  const flat = (end, body) => end + Math.sign(body - end) * ARROW_LENGTH + DISTANCE_FROM_NODE * (body - end - Math.sign(body - end) * ARROW_LENGTH);
  const centreOf = (glyph) => textAt(glyph).x + SIGN_WIDTH / 2;
  // 線に沿った置き場が式どおりの種類だけ控える。
  if (Math.abs(centreOf(plus) - flat(fromX, cx + symbol.leadIn)) > 0.05) return null;
  if (Math.abs(centreOf(minus) - flat(fromX + SPAN, cx + symbol.leadOut)) > 0.05) return null;
  const sign = axis - textAt(plus).y - SIGN_DEPTH - OUTER_SEP;
  return { sign: round(sign), label: round(axis - textAt(label).y - VOLTAGE_SEP - OUTER_SEP) };
}

const voltages = [];
for (const type of process.argv.slice(2).length > 0 ? [] : ['resistor', 'capacitor', ...TYPES]) {
  const voltage = await captureVoltage(type);
  console.log(`american ${type} の電圧: ${voltage === null ? '控えない (TeX に任せる)' : `± ${voltage.sign}・値 ${voltage.label}`}`);
  if (voltage !== null) voltages.push(`  ${JSON.stringify(type)}: ${JSON.stringify(voltage)},`);
}

// 記号の流儀 (standard:) ごとに取り出す。american と同じ形の種類は控えない (表を太らせない)。
// 抵抗とコンデンサは american だけ手で式にしてあるので、ほかの流儀の分はここで取り出す。
const STANDARDS = ['american', 'european', 'jis'];
const blocks = [];
const american = new Map();
for (const standard of STANDARDS) {
  const lines = [];
  for (const type of standard === 'american' ? KEYS : ['resistor', 'capacitor', ...KEYS]) {
    const symbol = await capture(type, standard);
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
 * 載っていない種類の電圧は TeX に任せる。
 */
export const VOLTAGES: Readonly<Record<string, { readonly sign: number; readonly label: number }>> = {
${voltages.join('\n')}
};
`);
console.log(`${KEYS.length} 種類を ${OUT.pathname} に書いた`);
