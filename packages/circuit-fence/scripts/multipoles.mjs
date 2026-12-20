#!/usr/bin/env node
// 多端子の記号 (トランジスタ・FET・SMA) の形とアンカーを、TeX (circuitikz) に描かせた図から取り出して表にする
// (52 の docs/185 の区切り 2c)。
//
//   npm run build --workspace=circuit-fence
//   node packages/circuit-fence/scripts/multipoles.mjs
//
// 書き出す物は 1 つ。**生成物**で、手では直さない。
//
// - src/core/draw/multipoles.generated.ts — 種類ごとの、形 (パス)・アンカーの座標・外枠
//
// 2 端子 (symbols.mjs) と違い、多端子の記号は字の置き場もピンを指す線も **アンカー** (`Q1.base` `Q1.north`) で決まる。
// アンカーの座標は circuitikz の中に式で書いてあるので、TeX に点を打たせて読む:
//
//   1. 部品を 1 つだけ置いた図を組み、名札のノードを消す (形だけが残る)
//   2. 置いた番地と、アンカーごとに小さな丸を打つ (`\fill (part-X1.base) circle (...)`)
//   3. 丸より前のパスが記号の形、丸の真ん中がアンカー、図の外枠が記号の外枠
//
// 座標は置いた番地を原点にした pt で、**y は下向き** (SVG の向き)。回していない横向きの形。
// **線の太さは既定 (0.8 pt) で取り出す** (2 端子と同じ。既定でない図は自前で描かない)。

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { CHECK_WIRES, DOT, DOT_COLOR, THICK_WIRE, WIRE, absolute, dotCentres, elementsOf, glyphText, lookOf, moved, round, sameShape, textAt, thickOf, widthsAt } from './svgShapes.mjs';

const require = createRequire(import.meta.url);
// 部品の型は TS のまま読む (node の型の取り去り)。表の作りが描き手と同じになる。
const parts = await import('../src/core/parts.ts');
const core = require('../dist/core.cjs');
const tikz = require('node-tikzjax');
const tex2svg = typeof tikz.default === 'function' ? tikz.default : tikz.default.default;

const OUT = new URL('../src/core/draw/multipoles.generated.ts', import.meta.url);

/** 四方の辺のアンカー。字の置き場が使う。 */
const EDGES = ['north', 'south', 'east', 'west'];
const BJT = ['base', 'collector', 'emitter'];
const FET = ['gate', 'drain', 'source'];

const AMP = ['+', '-', 'out'];
const GATE2 = ['in 1', 'in 2', 'out'];
const GATE1 = ['in', 'out'];
const TRANSFORMER = ['A1', 'A2', 'B1', 'B2'];
const SPDT = ['in', 'out 1', 'out 2'];
const BOX3 = ['pin 1', 'pin 2', 'pin 3', 'bpin 1', 'bpin 2', 'bpin 3'];

/** 部品の型から、ピンのアンカー (重なりは 1 つ) と、ピンの名前を置く縁 (\`bpin K\`)。 */
function anchorsOf(type) {
  const part = parts.lookupPartType(type);
  if (part === null) throw new Error(`${type}: 種類が無い`);
  const pins = [...new Set(Object.values(part.pins ?? {}))];
  const edges = (part.pinLabels ?? []).map((_label, index) => `bpin ${index + 1}`).filter((edge) => !pins.includes(edge));
  // 箱の中の字を置く所 (立てた箱はノードの中の字、回した箱は別のノード)。
  const inner = [...new Set(['center', part.turnedValueAnchor ?? 'center'])];
  return [...pins, ...edges, ...inner];
}

/**
 * 取り出す種類と、その記号のピンのアンカー。鍵は種類で、± の向き (\`+up\` \`+down\`) で形が変わる記号は
 * \`種類|向き\` の鍵で別に控える (描き手は \`multipoleKey\` で同じ鍵を組む)。反転で形が変わる記号は
 * \`種類|mirror\` の鍵に、反転して描かせた形をそのまま控える (描き手は反転を済んだ物として回すだけ)。
 */
const TYPES = {
  sma: ['pin 1', 'pin 2'],
  npn: BJT, pnp: BJT,
  // フォトトランジスタは光の矢 (`photo`) が記号の形に入り、ベースの線は無い (`nobase`)。
  phototransistor: ['collector', 'emitter'],
  nmos: FET, pmos: FET, njfet: FET, pjfet: FET,
  'nmos-e': FET, 'pmos-e': FET, 'nmos-d': FET, 'pmos-d': FET,
  opamp: AMP, 'opamp|+up': AMP, 'opamp|+down': AMP,
  and: GATE2, or: GATE2, nand: GATE2, nor: GATE2, xor: GATE2, xnor: GATE2, not: GATE1, buffer: GATE1,
  // ピンの名前を刷る箱 (名前は描き手が `bpin` に置く)。ic3 はレギュレータと同じ形。
  regulator: BOX3, ic3: BOX3,
  // トランス (鉄芯の 2 本入り) と切り替えスイッチ。スライドスイッチは回路図では同じ記号。
  // **反転すると巻線を描き直す** (ふくらみが外を向く。鏡写しにならない) ので、反転した形も別に控える。
  transformer: TRANSFORMER, 'transformer|mirror': TRANSFORMER,
  spdt: SPDT, 'slide-switch': SPDT,
  // ここから下はアンカーを部品の型 (parts.ts) から引く: ピン (\`pins\` の行き先)・ピンの名前を置く縁 (\`bpin K\`)・箱の中の字の点。
  // 7 セグは型番の長さで箱の幅が変わるので取り出さない (機器と同じく寸法の関数から組む。draw/header.ts)。
  ...Object.fromEntries([
    'nigbt', 'pigbt', 'transformer-ct', 'transformer-ct2', 'nmos-dg', 'ceramic-filter',
    'sip2', 'sip3', 'sip4', 'sip5', 'sip6', 'sip8', 'sip10', 'sip20', 'sip40',
    'usb-a', 'usb-c', 'terminal2', 'terminal3', 'terminal4',
    'pico', 'pico-w', 'pico2', 'pico2-w', 'tang-nano-9k', 'tang-nano-20k',
    'relay', 'photocoupler', 'photocoupler6', 'dip-switch4', 'dip-switch8',
  ].map((type) => [type, anchorsOf(type)])),
};

// ピンを番地の刻みに乗せる箱 (ボードと SIP) は、図の pitch の刻みで縦の座標だけが比例して動く。
// 既定の刻みの形だけを控え、描き手が縦に伸び縮みさせる (draw/pitched.ts)。
// DIP (`dip8` など) は型番の名前で幅も変わるので、ここでは取り出さずに式で組む (draw/dip.ts)。

/** エンジン (TeX → SVG) の外枠のずれ (pt)。draw/canvas.ts と同じ数。 */
const ENGINE_SHIFT = 0.27;

async function capture(key, anchors, standard, wire = WIRE) {
  const [type, orientation] = key.split('|');
  const source = `parts:\n  X1: ${type} 2,2${orientation === undefined ? '' : ` ${orientation}`}\nstyle:\n  stamp: off\n  standard: ${standard}\n${wire === WIRE ? '' : `  wire-width: ${wire}\n`}`;
  const compiled = core.compileCircuit(source);
  if (compiled.tex === null) throw new Error(`${type}: 組めなかった (${compiled.errors.map((error) => error.message).join(' / ')})`);
  const lines = compiled.tex.split('\n');
  const shapeLine = lines.find((line) => /^\\node\[.*\(part-X1\) at \(/.test(line));
  if (shapeLine === undefined) throw new Error(`${type}: 記号のノードが見つからない`);
  const origin = /\(part-X1\) at \(([^)]+)\)/.exec(shapeLine)[1];
  // 記号のノードの中の字 (ボードの種類・箱の中の型番の目印) は描き手が置くので消す。形は字の大きさで変わらない。
  const blank = (line) => (line === shapeLine ? line.replace(/^(\\node\[.*\(part-X1\) at \([^)]+\) )\{.*\};/, '$1{};') : line);
  // 記号に掛けた字のノード (名札) と、描き手が自分で描き足す線 (オペアンプの ±) を消す。
  const kept = lines.filter((line) => !/^\\node\[[^\]]*\] at \(part-X1\./.test(line) && !/^\\draw \(\$.*part-X1\./.test(line)).map(blank);
  const dots = [origin, ...anchors.map((anchor) => `part-X1.${anchor}`)].map((at) => `\\fill[red] (${at}) circle (${DOT}pt);`);
  const end = kept.indexOf('\\end{circuitikz}');
  const tex = [...kept.slice(0, end), ...dots, ...kept.slice(end)].join('\n');

  const svg = await tex2svg(tex);
  const elements = elementsOf(svg);
  const paths = elements.filter((element) => element.kind === 'path');
  const isDot = (path) => path.look.fill === DOT_COLOR;
  const shape = paths.filter((path) => !isDot(path));
  const [[ox, oy], ...points] = dotCentres(paths.filter(isDot));
  if (points.length !== anchors.length) throw new Error(`${type}: 点の数が合わない (${points.length + 1}・${dots.length})`);

  // 外枠は点を打たない図から読む。形の外にあるアンカー (リレーの \`value\`) の点が外枠を広げる。
  const bare = await tex2svg([...kept.slice(0, end), ...dots.slice(0, 1), ...kept.slice(end)].join('\n'));
  const viewBox = (/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(bare) ?? []).slice(1).map(Number);
  const [left, top, width, height] = viewBox;
  // 記号の中の字 (IEC のゲートの `&` `≥1`)。TeX の 1 字ずつの左端と基線のまま控え、描き手が同じ所に刷る。
  const texts = elements.filter((element) => element.kind === 'text').map((element) => {
    const at = textAt(element);
    const raw = element.text.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    return { text: glyphText(element.look['font-family'] ?? '', raw), x: round(at.x - ox), y: round(at.y - oy), size: at.size };
  });
  return {
    paths: shape.map((path) => ({ ...lookOf(path), d: moved(absolute(path.look.d), ox, oy) })),
    ...(texts.length === 0 ? {} : { texts }),
    anchors: Object.fromEntries(anchors.map((anchor, index) => [anchor, [round(points[index][0] - ox), round(points[index][1] - oy)]])),
    // 外枠 (y は下向き。top が上の縁)。
    // エンジンの図は外枠が右下へ 0.27 pt ずれている (draw/canvas.ts の ENGINE_SHIFT)。ずれを除いた本当の外枠を控える。
    box: {
      left: round(left - ENGINE_SHIFT - ox), right: round(left + width - ENGINE_SHIFT - ox),
      top: round(top - ENGINE_SHIFT - oy), bottom: round(top + height - ENGINE_SHIFT - oy),
    },
  };
}

/** 線の幅を図の線の太さとの比に直した形。 */
const atWire = (symbol, wire) => ({ ...symbol, paths: widthsAt(symbol.paths, wire) });

/** 太さで形の変わる記号。点が太さに比例して動くなら、THICK_WIRE の形の違う欄を `thick` に控える (描き手が按分する)。 */
async function boundSymbol(taken, thick, captureAt) {
  const checks = [];
  for (const wire of CHECK_WIRES) checks.push([wire, atWire(await captureAt(wire), wire)]);
  const extra = thickOf(taken, atWire(thick, THICK_WIRE), checks);
  return extra === null ? { ...taken, widthBound: true } : { ...taken, widthBound: true, thick: extra };
}

// 記号の流儀 (standard:) ごとに取り出す。american と同じ形の種類は控えない (表を太らせない)。
const STANDARDS = ['american', 'european', 'jis'];
const blocks = [];
const american = new Map();
for (const standard of STANDARDS) {
  const lines = [];
  for (const [type, pins] of Object.entries(TYPES)) {
    const taken = await capture(type, [...EDGES, ...pins], standard);
    // 線の太さを変えると形の変わる記号 (トランジスタの矢じり・XOR の 2 本目の弧) は、ほかの太さの図で使えない。
    const thick = await capture(type, [...EDGES, ...pins], standard, THICK_WIRE);
    const free = sameShape(taken.paths, widthsAt(thick.paths, THICK_WIRE)) && sameShape(taken.texts, thick.texts) && sameShape(taken.anchors, thick.anchors);
    const symbol = free ? taken : await boundSymbol(taken, thick, (wire) => capture(type, [...EDGES, ...pins], standard, wire));
    const spelled = JSON.stringify(symbol);
    if (standard === 'american') american.set(type, spelled);
    else if (american.get(type) === spelled) continue;
    lines.push(`    ${JSON.stringify(type)}: ${spelled},`);
    console.log(`${standard} ${type}: パス ${symbol.paths.length} 本、${pins.map((pin) => `${pin} ${symbol.anchors[pin].join(',')}`).join('・')}`);
  }
  blocks.push(`  ${standard}: {\n${lines.join('\n')}\n  },`);
}

writeFileSync(OUT, `// 生成物。手で直さない — node packages/circuit-fence/scripts/multipoles.mjs で作り直す。
// circuitikz 1.0 (フェンスの TeX) に回さずに描かせた多端子の記号を、置いた番地を原点にして控えた物。座標は pt で **y は下向き** (SVG の向き)。

import type { SymbolPath } from './symbols.generated.ts';

export type CapturedMultipole = {
  /** 記号の形。部品と一緒に回る。 */
  readonly paths: readonly SymbolPath[];
  /** アンカーの座標 (四方の辺とピン)。 */
  readonly anchors: Readonly<Record<string, readonly [number, number]>>;
  /** 記号の外枠 (線の太さを含む)。 */
  readonly box: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
  /** 線の太さを変えると形の変わる記号 (矢じり・XOR の 2 本目の弧)。\`thick\` が無ければ線の太さ 0.8 pt の図でだけ使う。 */
  readonly widthBound?: true;
  /** 線の太さ 1.6 pt の形のうち 0.8 pt の形と違う欄 (外枠はその太さの外枠)。点が太さに比例して動く記号にだけあり、描き手が太さで按分する。 */
  readonly thick?: Partial<Omit<CapturedMultipole, 'widthBound' | 'thick'>>;
  /** 記号の中の字 (IEC のゲートの \`&\` など)。TeX の 1 字ずつの左端と基線 (y は下向き)。回さない向きでだけ使う。 */
  readonly texts?: readonly { readonly text: string; readonly x: number; readonly y: number; readonly size: number }[];
};

/**
 * 記号の流儀 (\`standard:\`) ごとの表。european と jis には、american と形の違う種類だけが載る
 * (載っていない種類は american の形で描く)。
 */
export const MULTIPOLES: Readonly<Record<'american' | 'european' | 'jis', Readonly<Record<string, CapturedMultipole>>>> = {
${blocks.join('\n')}
};
`);
console.log(`${Object.keys(TYPES).length} 種類を ${OUT.pathname} に書いた`);
