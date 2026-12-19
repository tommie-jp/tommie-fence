#!/usr/bin/env node
// 自前で描いた回路図 (src/core/draw/) を、TeX (circuitikz) に描かせた図と数で突き合わせる。
//
//   npm run build --workspace=circuit-fence
//   node packages/circuit-fence/scripts/draw-diff.mjs [--out <dir> [--all]] <.md か .yaml かディレクトリ...>
//
// なぜ要るか: 回路図の描き手を TeX から自前の SVG へ替えていく (52 の docs/185)。正は TeX の図で、
// 教科書の図は 1,000 枚を越えるので、目で見比べては確かめきれない。同じフェンスを両方で描いて、
//
//   字   … 字ごとの置き場の差 (pt)。中身と寄せが同じかも見る
//   外枠 … 図の幅と高さの差 (pt)
//   絵   … 線と記号を焼いて重ねたときの、重なりの割合 (字は除く)
//
// を出す。自前で描けない図 (まだ描けない記号がある) は「TeX のまま」と数えるだけ。
// --out を付けると、合わなかった図の 2 枚 (TeX と自前) を PNG で書き出す (--all で合った図も)。
//
// 合格の線を越えた図が 1 枚でもあれば 1 で終わる。

import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, join } from 'node:path';
import '../../../scripts/png-fonts.mjs';
import { glyphText } from './svgShapes.mjs';

const require = createRequire(import.meta.url);
const core = require('../dist/core.cjs');
const sharp = require('sharp');
const tikz = require('node-tikzjax');
const tex2svg = typeof tikz.default === 'function' ? tikz.default : tikz.default.default;

/**
 * 合格の線 (pt と割合)。区切り 2a で実物を見て決めた (52 の docs/185): 合っている図は字 0.03 pt・外枠 0.02 pt・絵 100% に収まり、
 * 抵抗の山の高さを 1.7 倍に壊すと絵が 90% に落ちた。字の線は DRAW_DIFF_TEXT で動かせる (詰めるときに細かく見る)。
 */
const LIMIT = { text: Number(process.env.DRAW_DIFF_TEXT ?? 0.3), frame: 0.3, overlap: 0.99 };
/** 絵を焼く細かさ (1 pt を何 px にするか)。 */
const PX_PER_PT = 4;

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = outAt === -1 ? null : args[outAt + 1];
const inputs = args.filter((arg, index) => arg !== '--all' && (outAt === -1 || (index !== outAt && index !== outAt + 1)));

const filesOf = (path) =>
  statSync(path).isDirectory()
    ? readdirSync(path).sort().flatMap((name) => filesOf(join(path, name)))
    : ['.md', '.yaml'].includes(extname(path)) ? [path] : [];

const sourcesOf = (path) =>
  extname(path) === '.yaml'
    ? [readFileSync(path, 'utf8')]
    : core.extractCircuitFences(readFileSync(path, 'utf8')).map((fence) => fence.source);

const viewBoxOf = (svg) => (/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(svg) ?? []).slice(1).map(Number);

/** 図の字。置き場は外枠の左上からの距離にする (2 つの図は原点の取り方が違う)。 */
function textsOf(svg) {
  const [left, top] = viewBoxOf(svg);
  return [...svg.matchAll(/<text\b([^>]*)>(.*?)<\/text>/gs)].map(([, attributes, inner]) => {
    const number = (name) => Number(new RegExp(`\\s${name}="([-\\d.]+)"`).exec(attributes)?.[1] ?? 0);
    const move = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(attributes);
    // 回した字は、回したあとの置き場で比べる (2 つの図は回す軸の書き方が違う)。
    const turn = /rotate\(([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)\)/.exec(attributes);
    const angle = (Number(turn?.[1] ?? 0) * Math.PI) / 180;
    const [cx, cy] = [Number(turn?.[2] ?? 0), Number(turn?.[3] ?? 0)];
    const [dx, dy] = [number('x') - cx, number('y') - cy];
    return {
      // TeX が自分で描く字 (american の電圧の −) は、フォントの中の番号を字に直して比べる。
      text: glyphText(/font-family="([^"]+)"/.exec(attributes)?.[1] ?? '', inner.replace(/<[^>]*>/g, '')),
      x: cx + dx * Math.cos(angle) - dy * Math.sin(angle) + Number(move?.[1] ?? 0) - left,
      y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) + Number(move?.[2] ?? 0) - top,
      // 同じ向きは 1 つの数にする (180 度と −180 度は同じ)。
      angle: ((Math.round(Number(turn?.[1] ?? 0)) % 360) + 360) % 360,
      anchor: /text-anchor="(\w+)"/.exec(attributes)?.[1] ?? 'start',
      size: number('font-size'),
      rotated: /rotate\(/.test(attributes),
    };
  });
}

/** 字を除いた絵を、黒か白かの升目に焼く。 */
async function inkOf(svg, width, height) {
  const [left, top] = viewBoxOf(svg);
  const bare = svg
    .replace(/<text\b[^>]*>.*?<\/text>/gs, '')
    .replace(/currentColor/g, '#000')
    .replace(/viewBox="[^"]*"/, `viewBox="${left} ${top} ${width} ${height}"`)
    .replace(/\swidth="[^"]*"/, ` width="${width * PX_PER_PT}"`)
    .replace(/\sheight="[^"]*"/, ` height="${height * PX_PER_PT}"`);
  const { data, info } = await sharp(Buffer.from(bare)).flatten({ background: '#fff' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * 重なりの割合。**1 画素のずれは同じと数える** — 細い線は 0.01 pt のずれでも画素の境目をまたぎ、
 * 画素ごとに比べると線だけの図で割合が大きく落ちた (見た目は同じ)。
 * 片方の黒い画素のうち、もう片方の黒い画素が隣 (3 × 3) にある物の割合を、両方の向きで数える。
 */
function overlapOf(a, b) {
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const dark = (image, x, y) => x >= 0 && y >= 0 && x < width && y < height && image.data[y * image.width + x] < 128;
  const near = (image, x, y) => {
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (dark(image, x + dx, y + dy)) return true;
    return false;
  };
  let inked = 0;
  let matched = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (const [one, other] of [[a, b], [b, a]]) {
        if (!dark(one, x, y)) continue;
        inked += 1;
        if (near(other, x, y)) matched += 1;
      }
    }
  }
  return inked === 0 ? 1 : matched / inked;
}

const round = (value) => Math.round(value * 100) / 100;

const paths = inputs.flatMap(filesOf);
if (paths.length === 0) {
  console.error('使い方: node scripts/draw-diff.mjs [--out <dir>] <.md か .yaml かディレクトリ...>');
  process.exit(2);
}
if (outDir !== null) mkdirSync(outDir, { recursive: true });

let drawn = 0;
let left = 0;
const failed = [];

for (const path of paths) {
  for (const [at, source] of sourcesOf(path).entries()) {
    const compiled = core.compileCircuit(source, { draw: true });
    if (compiled.tex === null) continue;
    if (compiled.drawn === null || compiled.drawn === undefined) {
      left += 1;
      continue;
    }
    drawn += 1;
    const where = `${path} (${at + 1} 枚め)`;
    const finish = (svg, notes) => core.finishSvg(svg, { notes, theme: compiled.theme, width: null });
    const byTex = finish(await tex2svg(compiled.tex), compiled.notes);
    const own = finish(compiled.drawn, []);

    const [, , texWidth, texHeight] = viewBoxOf(byTex);
    const [, , ownWidth, ownHeight] = viewBoxOf(own);
    const frame = Math.max(Math.abs(texWidth - ownWidth), Math.abs(texHeight - ownHeight));

    const texTexts = textsOf(byTex);
    const ownTexts = textsOf(own);
    const said = [];
    let worst = 0;
    if (texTexts.length !== ownTexts.length) said.push(`字の数が違う (TeX ${texTexts.length}・自前 ${ownTexts.length})`);
    texTexts.slice(0, ownTexts.length).forEach((one, index) => {
      const other = ownTexts[index];
      if (one.text !== other.text) said.push(`字が違う: 「${one.text}」と「${other.text}」`);
      else if (one.anchor !== other.anchor) said.push(`「${one.text}」の寄せが違う (${one.anchor}・${other.anchor})`);
      else if (one.angle !== other.angle) said.push(`「${one.text}」の回し方が違う (${one.angle}°・${other.angle}°)`);
      // TeX が記号の中に刷る字 (IEC のゲートの `&`) は大きさを外の g から受け継ぎ、字に属性が無い (0 と読む)。そのときは比べない。
      else if (one.size !== 0 && Math.abs(one.size - other.size) > 0.01) said.push(`「${one.text}」の大きさが違う (${one.size}・${other.size})`);
      const off = Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));
      if (off > LIMIT.text) said.push(`「${one.text}」が ${round(other.x - one.x)}, ${round(other.y - one.y)} pt ずれている`);
      worst = Math.max(worst, off);
    });

    const width = Math.ceil(Math.max(texWidth, ownWidth));
    const height = Math.ceil(Math.max(texHeight, ownHeight));
    const overlap = overlapOf(await inkOf(byTex, width, height), await inkOf(own, width, height));

    if (frame > LIMIT.frame) said.push(`外枠が ${round(ownWidth - texWidth)}, ${round(ownHeight - texHeight)} pt 違う`);
    if (overlap < LIMIT.overlap) said.push(`絵の重なりが ${round(overlap * 100)}%`);
    console.log(`${said.length === 0 ? '合う ' : '違う '} ${where}: 字 ${round(worst)} pt・外枠 ${round(frame)} pt・絵 ${round(overlap * 100)}%`);
    for (const line of said) console.log(`    ${line}`);

    if (said.length > 0) failed.push(where);
    if (outDir !== null && (said.length > 0 || args.includes('--all'))) {
      const stem = `${basename(path, extname(path))}-${at + 1}`;
      const png = (svg) => sharp(Buffer.from(svg.replace(/currentColor/g, '#1f2328')), { density: 216 }).flatten({ background: '#fff' }).png().toBuffer();
      writeFileSync(join(outDir, `${stem}-tex.png`), await png(byTex));
      writeFileSync(join(outDir, `${stem}-own.png`), await png(own));
    }
  }
}

console.log(`自前で描いた図 ${drawn} 枚 (合う ${drawn - failed.length}・違う ${failed.length})、TeX のままの図 ${left} 枚`);
process.exit(failed.length === 0 ? 0 : 1);
