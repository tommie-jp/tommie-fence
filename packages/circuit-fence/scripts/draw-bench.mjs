#!/usr/bin/env node
// 回路図を描く時間を段ごとに測る。TeX で描く道と自前で描く道 (src/core/draw/) を、同じ図で比べる。
//
//   npm run build --workspace=circuit-fence
//   node packages/circuit-fence/scripts/draw-bench.mjs [--repeat <n>] [--no-tex] [--json <file>] <.md か .yaml かディレクトリ...>
//
// なぜ要るか: 描き手を TeX から自前の SVG へ替えていく (52 の docs/182・185)。描く所だけを比べると
// 1/1000 を越えるが、使う人が待つ時間は、読む・仕上げる・PNG に焼くといった TeX の外の段で決まる。
// 段ごとの時間を全部の図で出し、「描く所の比」と「1 枚を仕上げるまでの比」を分けて言えるようにする。
//
// 段 (どれも 1 枚あたり):
//   組む     … compileCircuit (読む・置く・TeX の字を書く)。TeX の道でも自前の道でも通る
//   自前     … compileCircuit に draw を付けたときに増える分 (= 自前で描く所)
//   TeX      … node-tikzjax で TeX を SVG にする所 (自前で描ける図だけ。比べるため)
//   仕上げ   … finishSvg (TeX の道は字の差し込みを含む。自前の道は字がもう入っている)
//   PNG      … sharp で PNG に焼く所 (教科書の CI とプレビューの外で開くとき)
//
// 初回 (モジュール・WASM・字送りの表を読む分を含む) は別に出す。2 回め以降は図ごとに --repeat 回
// (既定 20) 回した中央値を、その図の値とする。TeX は 1 枚 0.8 秒掛かるので 1 回だけ回す。
// 時間は図の数に比例しないものがあるので、表は図ごとの値の中央値・p90・p99・最大で出す。

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import '../../../scripts/png-fonts.mjs';

const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const valueOf = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1];
};
const REPEAT = Number(valueOf('--repeat') ?? 20);
const WITH_TEX = !args.includes('--no-tex');
const JSON_OUT = valueOf('--json');
const inputs = args.filter((arg, index) => !arg.startsWith('--') && !['--repeat', '--json'].includes(args[index - 1]));

if (inputs.length === 0 || !Number.isInteger(REPEAT) || REPEAT < 1) {
  console.error('使い方: node scripts/draw-bench.mjs [--repeat <n>] [--no-tex] [--json <file>] <.md か .yaml かディレクトリ...>');
  process.exit(2);
}

/** 読み込みも初回の時間に含める (使う人が最初の 1 枚で待つ分)。 */
const timed = (run) => {
  const start = performance.now();
  const value = run();
  return { value, ms: performance.now() - start };
};
const timedAsync = async (run) => {
  const start = performance.now();
  const value = await run();
  return { value, ms: performance.now() - start };
};

const load = timed(() => ({ core: require('../dist/core.cjs'), sharp: require('sharp') }));
const { core, sharp } = load.value;
let tex2svg = null;
let texLoadMs = 0;
if (WITH_TEX) {
  const loaded = timed(() => require('node-tikzjax'));
  texLoadMs = loaded.ms;
  tex2svg = typeof loaded.value.default === 'function' ? loaded.value.default : loaded.value.default.default;
}

const filesOf = (path) =>
  statSync(path).isDirectory()
    ? readdirSync(path).sort().flatMap((name) => filesOf(join(path, name)))
    : ['.md', '.yaml'].includes(extname(path)) ? [path] : [];

const sourcesOf = (path) =>
  extname(path) === '.yaml'
    ? [readFileSync(path, 'utf8')]
    : core.extractCircuitFences(readFileSync(path, 'utf8')).map((fence) => fence.source);

const median = (values) => quantile(values, 0.5);
function quantile(values, q) {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? sorted[0];
}

/** 同じことを repeat 回して中央値。初めの 1 回は捨てない (呼ぶ側が初回を別に測る)。 */
function medianOf(run, repeat) {
  const times = [];
  for (let i = 0; i < repeat; i += 1) times.push(timed(run).ms);
  return median(times);
}
async function medianOfAsync(run, repeat) {
  const times = [];
  for (let i = 0; i < repeat; i += 1) times.push((await timedAsync(run)).ms);
  return median(times);
}

const toPng = (svg) => sharp(Buffer.from(svg.replace(/currentColor/g, '#1f2328')), { density: 216 }).flatten({ background: '#fff' }).png().toBuffer();

const paths = inputs.flatMap(filesOf);
const rows = [];
const cold = {};
let skipped = 0;

for (const path of paths) {
  for (const [at, source] of sourcesOf(path).entries()) {
    const where = `${path} (${at + 1} 枚め)`;
    // 初回: 1 枚めの図だけ、読み込みの温まっていない時間を取る。
    const isFirst = rows.length === 0 && skipped === 0;
    const compiled = timed(() => core.compileCircuit(source));
    if (compiled.value.tex === null) {
      skipped += 1;
      continue;
    }
    const withDraw = timed(() => core.compileCircuit(source, { draw: true }));
    const drawn = withDraw.value.drawn ?? null;
    const { theme, notes } = compiled.value;
    const finishTex = (svg) => core.finishSvg(svg, { notes, theme, width: null });
    const finishOwn = (svg) => core.finishSvg(svg, { notes: [], theme, width: null });
    if (isFirst) {
      cold.compile = compiled.ms;
      cold.compileDraw = withDraw.ms;
    }

    const row = { where, drawable: drawn !== null };
    row.compile = medianOf(() => core.compileCircuit(source), REPEAT);
    if (drawn !== null) {
      row.compileDraw = medianOf(() => core.compileCircuit(source, { draw: true }), REPEAT);
      row.draw = Math.max(0, row.compileDraw - row.compile);
      const finished = timed(() => finishOwn(drawn));
      const png = await timedAsync(() => toPng(finished.value));
      if (cold.finishOwn === undefined) {
        cold.finishOwn = finished.ms;
        cold.pngOwn = png.ms;
      }
      row.finishOwn = medianOf(() => finishOwn(drawn), REPEAT);
      row.pngOwn = await medianOfAsync(() => toPng(finished.value), Math.min(REPEAT, 5));
    }
    // TeX は自前で描ける図だけ回す (比べる相手が要る図だけ。全部だと 1,000 枚で 13 分)。
    if (tex2svg !== null && drawn !== null) {
      const tex = await timedAsync(() => tex2svg(compiled.value.tex));
      if (cold.tex === undefined) cold.tex = tex.ms;
      else row.tex = tex.ms;
      const finished = timed(() => finishTex(tex.value));
      if (cold.finishTex === undefined) cold.finishTex = finished.ms;
      row.finishTex = medianOf(() => finishTex(tex.value), REPEAT);
      row.pngTex = await medianOfAsync(() => toPng(finished.value), Math.min(REPEAT, 5));
    }
    rows.push(row);
  }
}

const own = rows.filter((row) => row.drawable);
const fmt = (ms) => (Number.isNaN(ms) ? '—' : ms >= 100 ? `${Math.round(ms)} ms` : ms >= 1 ? `${ms.toFixed(1)} ms` : `${ms.toFixed(3)} ms`);
const stat = (key, list = own) => {
  const values = list.map((row) => row[key]).filter((value) => value !== undefined);
  return { n: values.length, median: median(values), p90: quantile(values, 0.9), p99: quantile(values, 0.99), max: Math.max(...values) };
};
const line = (label, key, list) => {
  const s = stat(key, list);
  return `| ${label} | ${s.n} | ${fmt(s.median)} | ${fmt(s.p90)} | ${fmt(s.p99)} | ${fmt(s.max)} |`;
};

console.log(`図 ${rows.length} 枚 (自前で描ける ${own.length}・TeX のまま ${rows.length - own.length})、組めなかったフェンス ${skipped}。2 回め以降は図ごとに ${REPEAT} 回の中央値\n`);
console.log('| 段 | 枚 | 中央値 | p90 | p99 | 最大 |');
console.log('| --- | --- | --- | --- | --- | --- |');
console.log(line('組む (全部の図)', 'compile', rows));
console.log(line('組む (自前で描ける図)', 'compile'));
console.log(line('自前で描く', 'draw'));
console.log(line('仕上げ (自前の道)', 'finishOwn'));
console.log(line('PNG (自前の道)', 'pngOwn'));
if (WITH_TEX) {
  console.log(line('TeX (2 枚め以降)', 'tex'));
  console.log(line('仕上げ (TeX の道。字の差し込みを含む)', 'finishTex'));
  console.log(line('PNG (TeX の道)', 'pngTex'));
}

console.log('\n初回 (読み込みを含む、1 枚め):');
console.log(`  core と sharp の読み込み ${fmt(load.ms)}${WITH_TEX ? `・node-tikzjax の読み込み ${fmt(texLoadMs)}` : ''}`);
for (const [key, label] of [['compile', '組む'], ['compileDraw', '組む + 自前で描く'], ['finishOwn', '仕上げ (自前)'], ['pngOwn', 'PNG (自前)'], ['tex', 'TeX'], ['finishTex', '仕上げ (TeX)']]) {
  if (cold[key] !== undefined) console.log(`  ${label} ${fmt(cold[key])}`);
}

const sumOf = (keys) => median(own.filter((row) => keys.every((key) => row[key] !== undefined)).map((row) => keys.reduce((total, key) => total + row[key], 0)));
const ownSvg = sumOf(['compile', 'draw', 'finishOwn']);
const ownPng = sumOf(['compile', 'draw', 'finishOwn', 'pngOwn']);
console.log('\n1 枚を仕上げるまで (自前で描ける図の中央値):');
console.log(`  自前の道: SVG まで ${fmt(ownSvg)}・PNG まで ${fmt(ownPng)}`);
if (WITH_TEX) {
  const texSvg = sumOf(['compile', 'tex', 'finishTex']);
  const texPng = sumOf(['compile', 'tex', 'finishTex', 'pngTex']);
  const ratio = (a, b) => `1/${Math.round(b / a).toLocaleString('ja-JP')}`;
  console.log(`  TeX の道: SVG まで ${fmt(texSvg)}・PNG まで ${fmt(texPng)}`);
  console.log(`  比: 描く所 ${ratio(stat('draw').median, stat('tex').median)}・SVG まで ${ratio(ownSvg, texSvg)}・PNG まで ${ratio(ownPng, texPng)}`);
}

if (JSON_OUT !== null) writeFileSync(JSON_OUT, `${JSON.stringify({ repeat: REPEAT, load: load.ms, texLoad: texLoadMs, cold, rows }, null, 2)}\n`);
