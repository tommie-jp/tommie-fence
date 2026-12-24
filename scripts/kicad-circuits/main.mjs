#!/usr/bin/env node
// **ピンの役割を資料で確かめた部品**を、回路の中で使って確かめる (よく使う上位 100 個・内蔵の残り・同じ回路で試せる系列)。
// 記号の全部を回路に入れて結線だけを見るのは `every.mjs` (kicad:every)。
//
//   npm run kicad:circuits                      全部
//   npm run kicad:circuits -- Device/R Timer    名指しした物だけ (冊か 冊/記号)
//   npm run kicad:circuits -- --no-kicad        KiCad に渡さない (Docker が要らない。CI はこれ)
//   npm run kicad:circuits -- --html=out.html   回路図を並べた頁を書く
//   npm run kicad:circuits -- --update          既知の表 (known-circuits.json) を書き直す
//
// 部品ごとに型 (kinds.mjs) の回路を 1 つ組み、3 つを見る:
//   1. 描いて、正しくつながるか (judge.mjs)。ピンの役割は資料で確かめた表 (parts.mjs) と突き合わせる
//   2. ngspice で回した数が、手計算と、同じ回路を今までの記号で描いた図に合うか (compute.mjs)
//   3. 図をそのまま KiCad に渡して、同じネットリストになるか・ERC に誤りが無いか (kicad.mjs)
import { writeFileSync } from 'node:fs';
import { testWasm } from '../../packages/fence-sim/src/engines/testing.ts';
import { loadArchive } from '../../packages/part-index/src/node.ts';
import { hasDocker, pullKicad } from '../kicad-sweep/container.mjs';
import { pageOf, parseArgs } from '../kicad-sweep/report.mjs';
import { runMain, settle } from '../kicad-sweep/settle.mjs';
import { COMPUTE_CHECKS, compute } from './compute.mjs';
import { CIRCUIT_CHECKS, judge } from './judge.mjs';
import { askKicad, withKicad } from './kicad.mjs';
import { PARTS } from './parts.mjs';

const USAGE = '使い方: npm run kicad:circuits -- [ライブラリか ライブラリ/記号 …] [--no-kicad] [--html=<ファイル>] [--list=<ファイル>] [--update]';

/** 画面に名前を並べる数。残りは数だけ言う。 */
const SHOWN = 12;
const namesOf = (results) => `${results.slice(0, SHOWN).map(({ ref }) => ref).join(' ')}${results.length > SHOWN ? ` ほか ${results.length - SHOWN} 個` : ''}`;

/** KiCad に渡さないわけ。渡せるなら null。 */
const whyNot = (kicad) => (!kicad ? '--no-kicad' : hasDocker() ? null : 'Docker が動いていない');

await runMain(async () => {
  const { only, kicad, html, list, update } = parseArgs(process.argv.slice(2), 1, ['no-kicad', 'html', 'list', 'update']);
  const chosen = Object.entries(PARTS).filter(([ref]) => only.length === 0 || only.includes(ref) || only.includes(ref.split('/')[0]));
  const unknown = only.filter((name) => !chosen.some(([ref]) => ref === name || ref.split('/')[0] === name));
  if (unknown.length > 0) throw new Error(`この試験の部品 (parts.mjs) にありません: ${unknown.join(', ')}`);
  const started = performance.now();
  const skipped = whyNot(kicad);
  if (update && skipped !== null) throw new Error(`KiCad に渡さずに表は書き直せません (${skipped})`);
  const libraries = new Map((await loadArchive({ said: console.error })).libraries.map(({ library, symbols }) => [library, symbols]));

  const engine = testWasm();
  const results = [];
  try {
    for (const [ref, part] of chosen) {
      const drawn = judge(ref, part, libraries.get(ref.split('/')[0]));
      const run = await compute(drawn, part, engine);
      results.push({ ...drawn, ...run, findings: [...drawn.findings, ...run.findings] });
    }
  } finally {
    await engine.dispose();
  }
  if (skipped === null) {
    pullKicad();
    askKicad(results, (library) => libraries.get(library)).forEach((findings, index) => {
      results[index] = { ...results[index], findings: [...results[index].findings, ...findings] };
    });
  }

  const computed = results.filter(({ isComputed }) => isComputed);
  const wanting = results.filter(({ isComputed, circuit }) => !isComputed && circuit.sim.length > 0);
  const unconfirmed = results.filter(({ isConfirmed }) => !isConfirmed);
  const all = [...libraries.values()].reduce((sum, symbols) => sum + symbols.size, 0);
  console.log(`資料と突き合わせた部品 ${results.length} 個 (KiCad の公式の記号 ${all.toLocaleString('en-US')} 個の ${(results.length / all * 100).toFixed(1)}%) を、それぞれ回路に入れて調べました (${((performance.now() - started) / 1000).toFixed(1)} 秒)`);
  console.log(`  計算した部品 ${computed.length} 個 (比べた数 ${computed.reduce((sum, { numbers }) => sum + numbers, 0)} 個)。残りはモデルが無いので、断ることだけを見た`);
  if (wanting.length > 0) console.log(`  計算の回路はあるが、モデルが無い部品 ${wanting.length} 個: ${namesOf(wanting)}`);
  if (unconfirmed.length > 0) console.log(`  ピンの役割を資料で確かめていない部品 ${unconfirmed.length} 個 (つながりは見た): ${namesOf(unconfirmed)}`);
  console.log(`  KiCad との突き合わせ: ${skipped === null ? '回した' : `飛ばした (${skipped})`}\n`);
  if (html !== null) {
    const pictures = results.map(({ ref, svg, findings }) => ({ title: ref, note: findings.map(({ check, count, detail }) => `${check} ${count} 件: ${detail}`).join(' / '), svg }));
    writeFileSync(html, pageOf([{ heading: '不合格', pictures: pictures.filter(({ note }) => note !== '') }, { heading: '合格', pictures: pictures.filter(({ note }) => note === '') }]));
    console.log(`図の一覧: ${html}\n`);
  }
  settle({
    results, checks: withKicad({ ...CIRCUIT_CHECKS, ...COMPUTE_CHECKS }, skipped === null), known: new URL('./known-circuits.json', import.meta.url),
    command: 'npm run kicad:circuits', isPartial: only.length > 0 || skipped !== null, update, list,
  });
}, USAGE);
