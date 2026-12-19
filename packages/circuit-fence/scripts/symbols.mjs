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
];

/** 1 cm の pt と、描かせる部品の長さ (番地 2 つぶん = 4 cm)。 */
const PT_PER_CM = 72.27 / 2.54;
const SPAN = 4 * PT_PER_CM;
/** 字の置き場の決まり (draw/labelPlace.ts と同じ数)。 */
const LABEL_SPACE = 3.229;
const BELOW_DROP = LABEL_SPACE / 2 + 8.4;
const WIRE = 0.8;

const round = (value) => Math.round(value * 1000) / 1000;

/** TeX の記号のフォントは、字を Unicode ではなくフォントの中の番号で持つ。出てくる物だけ字に直す。 */
const GLYPHS = { 'cmsy10:¡': '−', 'cmsy10:¸': '≥' };

/** パスの d を、絶対座標の命令の並びにする。 */
function absolute(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out = [];
  let at = 0;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let command = '';
  // 直前の 3 次曲線の 2 つめの制御点。`s` (なめらかにつなぐ曲線) は、これを今の点で折り返した点から始める。
  let handle = null;
  const number = () => Number(tokens[at++]);
  // 弧の 2 つの旗は 1 桁ずつ。「10」と詰めて書かれることがある。
  const flag = () => {
    const token = tokens[at];
    if (token.length > 1 && /^[01]/.test(token)) {
      tokens[at] = token.slice(1);
      return Number(token[0]);
    }
    at += 1;
    return Number(token);
  };
  while (at < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[at])) command = tokens[at++];
    const relative = command === command.toLowerCase();
    const bx = relative ? x : 0;
    const by = relative ? y : 0;
    switch (command.toLowerCase()) {
      case 'm':
        x = bx + number(); y = by + number(); startX = x; startY = y;
        out.push(['M', x, y]);
        command = relative ? 'l' : 'L';
        break;
      case 'l': x = bx + number(); y = by + number(); out.push(['L', x, y]); break;
      case 'h': x = bx + number(); out.push(['L', x, y]); break;
      case 'v': y = by + number(); out.push(['L', x, y]); break;
      case 'c': {
        const [x1, y1, x2, y2] = [bx + number(), by + number(), bx + number(), by + number()];
        x = bx + number(); y = by + number();
        out.push(['C', x1, y1, x2, y2, x, y]);
        handle = [x2, y2];
        continue;
      }
      case 's': {
        const [x1, y1] = handle === null ? [x, y] : [2 * x - handle[0], 2 * y - handle[1]];
        const [x2, y2] = [bx + number(), by + number()];
        x = bx + number(); y = by + number();
        out.push(['C', x1, y1, x2, y2, x, y]);
        handle = [x2, y2];
        continue;
      }
      case 'a': {
        const [rx, ry, turn] = [number(), number(), number()];
        const [large, sweep] = [flag(), flag()];
        x = bx + number(); y = by + number();
        out.push(['A', rx, ry, turn, large, sweep, x, y]);
        break;
      }
      case 'z': x = startX; y = startY; out.push(['Z']); break;
      default: throw new Error(`知らないパスの命令: ${command}`);
    }
    handle = null;
  }
  return out;
}

/** 命令の並びを、原点を (cx, cy) に移す。 */
const moved = (commands, cx, cy) => commands.map(([name, ...values]) => {
  if (name === 'Z') return [name];
  if (name === 'A') return [name, ...values.slice(0, 5), round(values[5] - cx), round(values[6] - cy)];
  return [name, ...values.map((value, index) => round(value - (index % 2 === 0 ? cx : cy)))];
});

/** SVG を、パスと字の並びにほどく。色と太さは器 (`<g>`) から受け継ぐ。 */
function elementsOf(svg) {
  const stack = [{}];
  const elements = [];
  const attributesOf = (text) => Object.fromEntries([...text.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
  for (const [, close, tag, body, self, inner] of svg.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>(?:([^<]*)(?=<\/text>))?/g)) {
    if (tag === 'svg') continue;
    if (close === '/') {
      if (tag === 'g') stack.pop();
      continue;
    }
    const look = { ...stack.at(-1), ...attributesOf(body) };
    if (tag === 'g') stack.push(look);
    else if (tag === 'path') elements.push({ kind: 'path', look });
    else if (tag === 'text') elements.push({ kind: 'text', look, text: inner ?? '' });
    void self;
  }
  return elements;
}

const textAt = ({ look }) => {
  const move = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(look.transform ?? '');
  return { x: Number(look.x) + Number(move?.[1] ?? 0), y: Number(look.y) + Number(move?.[2] ?? 0), size: Number(look['font-size']) };
};

/** パスの見た目。太さは図の線の太さとの比、塗りは 3 通り。 */
const lookOf = ({ look }) => ({
  width: look.stroke === 'none' ? 0 : round(Number(look['stroke-width'] ?? WIRE) / WIRE),
  fill: look.fill === 'none' ? 'none' : look.fill === '#fff' ? 'paper' : 'ink',
  ...(look['stroke-linejoin'] === undefined ? {} : { join: look['stroke-linejoin'] }),
  ...(look['stroke-linecap'] === undefined ? {} : { cap: look['stroke-linecap'] }),
});

async function capture(type, standard) {
  const source = `parts:\n  X1: ${type} 1,1 3,1 QQ\nstyle:\n  stamp: off\n  standard: ${standard}\n`;
  const compiled = core.compileCircuit(source);
  if (compiled.tex === null) throw new Error(`${type}: 組めなかった (${compiled.errors.map((error) => error.message).join(' / ')})`);
  const elements = elementsOf(await tex2svg(compiled.tex));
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
    ...glyphs.map((glyph) => ({ ...textAt(glyph), text: GLYPHS[`${glyph.look['font-family']}:${glyph.text}`] ?? glyph.text, anchor: 'start', turns: true })),
  ].map((one) => ({
    text: one.text, x: round(one.x - cx), y: round(one.y - fromY), size: one.size, anchor: one.anchor,
    ...(one.turns === true ? { turns: true } : {}),
  }));

  return {
    leadIn, leadOut,
    north: round(fromY - above.y - LABEL_SPACE),
    south: round(below.y - fromY - BELOW_DROP),
    paths: symbol,
    ...(upright.length === 0 ? {} : { upright }),
    ...(inner.length === 0 ? {} : { inner }),
  };
}

// 記号の流儀 (standard:) ごとに取り出す。american と同じ形の種類は控えない (表を太らせない)。
// 抵抗とコンデンサは american だけ手で式にしてあるので、ほかの流儀の分はここで取り出す。
const STANDARDS = ['american', 'european', 'jis'];
const blocks = [];
const american = new Map();
for (const standard of STANDARDS) {
  const lines = [];
  for (const type of standard === 'american' ? TYPES : ['resistor', 'capacitor', ...TYPES]) {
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
  readonly d: readonly PathCommand[];
};

export type CapturedSymbol = {
  /** 両端の線が記号の体に届く所 (真ん中からの距離。入り側は負)。 */
  readonly leadIn: number;
  readonly leadOut: number;
  /** 字を掛ける縁までの距離 (進む向きの左が north、右が south)。 */
  readonly north: number;
  readonly south: number;
  /** 記号の形。部品と一緒に回る。 */
  readonly paths: readonly SymbolPath[];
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
`);
console.log(`${TYPES.length} 種類を ${OUT.pathname} に書いた`);
