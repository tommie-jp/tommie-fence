#!/usr/bin/env node
// 回路図から書き出した計算が、人の書いた LTspice の `.cir` と合うかを見る。AI は使わない。
//
//   npm run bench -- cir <Markdown のあるディレクトリ…>     例: ../tommie-circuit-workbook/01-circuits
//   npm run bench -- cir <…> --show=20                    点の低い回路を並べる数 (既定 10)
//
// `NN-題.md` の隣の `sim/NN-….cir` を相手にする。**部品 (R C L D Q J M) の名前が、過不足なくそろう組だけ**をくらべる
// (名前が違う回路は、同じ回路かどうかを機械が決められない)。くらべた数と、くらべられなかった数も出す。
//
// 図の読み取りと書き出しを見るため、動作点は**同じ実験にそろえて**くらべる。
//   - 図の信号源のうち `.cir` が振っている物 (波形・.step・.dc) は、図の側にも同じ電圧を入れる。図の直流の電源は直さない
//   - 部品のモデルは `.cir` の `.model` を、図の側に `models` で渡す (`.cir` のモデルも仮定で、どちらが正しいとは言えない)
//   - オペアンプの電源は、図の `spice:` に書いていなければ `.cir` の電源を渡す (回路図の三角の記号には、電源のピンが無い)
// どれも渡さない点も、横に出す。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { compileCircuit } from '../../packages/circuit-fence/src/core/index.ts';
import { testWasm } from '../../packages/fence-sim/src/engines/testing.ts';
import { runMain } from '../kicad-sweep/settle.mjs';
import { collectJobs, loadFences, markdownFiles } from '../profile/fences.mjs';
import { bareAmps, matchNets, pairLoneInput, sameInputs, scoreOf, withSettings, withoutMeters, worstOf, wrongValues } from './judge.mjs';
import { numberOf, readCir } from './read.mjs';

const USAGE = '使い方: npm run bench -- cir <Markdown のあるディレクトリ …> [--show=10]';
const LIMITS = { timeoutMs: 3000, maxValues: 100_000 };

/** 同時に回す数。 */
const WORKERS = 6;

/** くらべる相手になる部品 (`.cir` と同じ頭文字の名前)。`M1` は計器の名前にも使うので、FET のピンで見分ける。 */
const COMPARED = 'RCLDQJM';
const idsOf = (netlist) => [...new Set(netlist.flatMap(({ refs }) => refs.filter((ref) => /^(?:[RCLDQJ]\w*\.|M\w*\.(?:gate|drain|source)$)/i.test(ref)).map((ref) => ref.split('.')[0].toUpperCase())))];

/** 図の部品の値。書き出したネットリストの素子から読む (図の字の読み方もいっしょに確かめる)。 */
function valuesOf(spice) {
  // IC のモデル (`.subckt`) の中にも R1 がある。外側の素子だけを読む。
  const rows = new Map(spice.deck.replaceAll(/^\.subckt[\s\S]*?^\.ends.*$/gim, '').split('\n').map((line) => line.trim().split(/\s+/)).map((words) => [words[0]?.toUpperCase(), words]));
  return new Map(spice.elements.map(({ part, element }) => [part.toUpperCase(), numberOf(rows.get(element.toUpperCase())?.[3])]));
}

/** `NN-….cir` ごとに、部品の名前が過不足なくそろう図を 1 枚選ぶ。`.cir` にだけ部品がある組は、別の回路かもしれないので数だけ出す。 */
function pairsIn(md, fences) {
  const folder = join(dirname(md), 'sim');
  const number = /^\d+/.exec(basename(md))?.[0];
  const files = number === undefined || !existsSync(folder) ? [] : readdirSync(folder).filter((name) => name.startsWith(`${number}-`) && name.endsWith('.cir')).sort();
  if (files.length === 0) return { files: 0, partial: 0, pairs: [] };
  const drawn = collectJobs([md], fences).map(({ line, source }) => ({ line, source, made: compileCircuit(source, { spice: true, analysis: 'op' }) }))
    .map((one) => ({ ...one, ids: idsOf(one.made.netlist) })).filter(({ ids }) => ids.length > 1);
  let partial = 0;
  const pairs = files.flatMap((name) => {
      const cir = readCir(readFileSync(join(folder, name), 'utf8'));
      const known = new Set(cir.elements.map(({ id }) => id));
      // つながりの違いが少ない図を先に (本文の図と、計器を足した図の両方があることが多い)。
      const inside = drawn.filter(({ ids }) => ids.every((id) => known.has(id)));
      const parts = cir.elements.filter(({ kind }) => COMPARED.includes(kind)).map(({ id }) => id);
      const [best] = inside.filter(({ ids }) => parts.every((id) => ids.includes(id)))
        .map((one) => ({ ...one, wrong: matchNets(withoutMeters(one.made.netlist, one.source), cir.elements).wrong.length }))
        .sort((a, b) => a.wrong - b.wrong);
      if (best === undefined && inside.length > 0) partial += 1;
      return best === undefined ? [] : [{ where: `${join(folder, name)} ↔ ${basename(md)}:${best.line}`, cir, made: best.made, source: best.source }];
    });
  return { files: files.length, partial, pairs };
}

/** `.cir` が外から決めている節点 (入口の信号) を、図の側にも同じ電圧で足す。図は入口を端子だけで描くため。 */
function withInputs(deck, nodes, nodeOf, given, netlist) {
  const ports = netlist.filter(({ name, refs }) => name !== 'GND' && refs.some((ref) => !ref.includes('.')) );
  const lines = ports.flatMap(({ name }, at) => {
    const [mine, theirs] = [nodes.get(name), nodeOf.get(name)];
    const isDriven = given.elements.some(({ kind, nodes: ends }) => 'VB'.includes(kind) && ends[0] === theirs && ends[1] === '0');
    const isFed = new RegExp(`^V\\S*\\s+${mine}\\s+0\\s`, 'im').test(deck);
    return mine !== undefined && isDriven && !isFed ? [{ at, mine, theirs }] : [];
  });
  return lines;
}

/** `.cir` の `.model` と電源の電圧を渡して書き出し直す。渡せる物が無ければ null、受け取られなければ理由。 */
function madeWithModels({ cir, made, source }) {
  const wanted = new Map(cir.elements.filter(({ kind, model }) => 'DQJM'.includes(kind) && cir.models.has(model)).map(({ id, model }) => [id, model]));
  const chosen = new Map((made.spice?.elements ?? []).flatMap(({ part }) => (wanted.has(part.toUpperCase()) ? [[part, wanted.get(part.toUpperCase())]] : [])));
  const { supply } = cir;
  const amps = supply === null ? [] : bareAmps(source);
  if (chosen.size === 0 && amps.length === 0) return null;
  const models = Object.fromEntries([...new Set(chosen.values())].map((name) => [name, cir.models.get(name)]));
  const settings = new Map([...[...chosen].map(([id, name]) => [id, `model=${name}`]), ...amps.map((id) => [id, `vp=${supply.vp} vn=${supply.vn}`])]);
  const again = compileCircuit(withSettings(source, settings), { spice: true, analysis: 'op', models });
  if (again.spice?.deck == null) return { why: again.spice?.refused?.[0]?.message ?? again.errors?.[0]?.message ?? '理由は分かりません' };
  return { made: again, hasModels: chosen.size > 0, hasSupply: amps.length > 0 };
}

/** 標準のモデルのままの点と、`.cir` のモデルを渡した点。渡せなければ、標準のモデルの点を使う。 */
async function compareBoth(pair, engine) {
  const plain = await compare(pair, engine);
  if (plain.isRefused || plain.stuck !== undefined) return plain;
  const given = madeWithModels(pair);
  if (given === null) return { ...plain, plain: plain.total };
  if (given.made === undefined) return { ...plain, plain: plain.total, said: [...plain.said, `.cir のモデルか電源を渡せない: ${given.why}`], isModelRefused: true };
  return { ...await compare({ ...pair, made: given.made }, engine), plain: plain.total, hasModels: given.hasModels, hasSupply: given.hasSupply };
}

async function compare({ where, cir, made, source }, engine) {
  const { spice, netlist } = made;
  if (spice?.deck == null) return { where, isRefused: true };
  const { nodeOf: matched, compared, wrong } = matchNets(withoutMeters(netlist, source), cir.elements);
  const values = valuesOf(spice);
  const shared = cir.elements.filter(({ id, kind, value }) => 'RCL'.includes(kind) && value !== null && (values.get(id) ?? null) !== null);
  const badValues = wrongValues(shared, (id) => values.get(id) ?? null);
  const nodes = new Map(spice.nodes.map(({ net, node }) => [net, node]));
  const nodeOf = pairLoneInput(spice.deck, { nodes, nodeOf: matched, elements: cir.elements });
  const theirs = await engine.run(cir.deck, LIMITS);
  const volt = (run, node) => (node === '0' ? 0 : run.vectors.find(({ name }) => name === `v(${node.toLowerCase()})`)?.real.at(-1) ?? null);
  let [worst, trouble] = [null, null];
  let isBroken = false;
  let changed = [];
  // 正解の側が回らなければ、くらべようがない。点に入れず、数を出す。
  if (!theirs.ok) return { where, stuck: theirs.message.split('\n')[0] };
  else {
    const same = sameInputs(spice.deck, { nodes, nodeOf, elements: cir.elements, volt: (node) => volt(theirs, node) });
    changed = same.changed;
    const inputs = withInputs(same.deck, nodes, nodeOf, cir, netlist).map(({ at, mine, theirs: node }) => `Vbench${at} ${mine} 0 ${volt(theirs, node)}`);
    const mine = await engine.run(same.deck.replace(/^\.end\s*$/m, `${inputs.join('\n')}\n.end`), LIMITS);
    if (!mine.ok) [isBroken, trouble] = [true, `図から書き出した物が回らない: ${mine.message.split('\n')[0]}`];
    // `uic` の `.cir` (発振器など) は、書いた人も動作点を使っていない。つり合いの点が答えではないので、くらべない。
    else if (!cir.skipsOp) {
      worst = worstOf([...nodeOf].map(([net, node]) => ({ net, node, drawn: volt(mine, nodes.get(net) ?? ''), cir: volt(theirs, node) }))
        .filter(({ drawn, cir: other }) => drawn !== null && other !== null));
    }
  }
  const said = [...badValues, ...(wrong.length > 0 ? [`つながりが違う: ${wrong.join(', ')}`] : []),
    ...(worst !== null && worst.gap > 0.001 ? [`動作点の差 ${(worst.gap * 100).toFixed(1)}%: ${worst.net} が ${worst.drawn.toPrecision(3)} V (.cir は ${worst.cir.toPrecision(3)} V)`] : []), ...(trouble === null ? [] : [trouble])];
  return { where, said, hasVolts: worst !== null, isDriven: changed.length > 0, isOpSkipped: cir.skipsOp, ...scoreOf({ compared: compared.length, wrong: wrong.length, valued: shared.length, badValues: badValues.length, worst, isBroken }) };
}

await runMain(async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { show: { type: 'string', default: '10' } } });
  if (positionals.length === 0) throw new Error('Markdown のあるディレクトリを書きます');
  const fences = await loadFences({ only: ['circuit'] });
  const found = positionals.flatMap(markdownFiles).map((md) => pairsIn(md, fences));
  const files = found.reduce((sum, one) => sum + one.files, 0);
  const pairs = found.flatMap((one) => one.pairs);
  const results = [];
  let next = 0;
  // 回らない回路は時間切れまで待つので、並べて回す。
  await Promise.all(Array.from({ length: Math.min(WORKERS, pairs.length) }, async () => {
    const engine = testWasm();
    try {
      while (next < pairs.length) {
        const at = next;
        next += 1;
        results[at] = await compareBoth(pairs[at], engine);
      }
    } finally {
      await engine.dispose();
    }
  }));
  const partial = found.reduce((sum, one) => sum + one.partial, 0);
  const stuck = results.filter(({ stuck: why }) => why !== undefined);
  const scored = results.filter(({ isRefused, stuck: why }) => !isRefused && why === undefined);
  const exported = scored.length + stuck.length;
  const mean = (list) => list.reduce((sum, { total }) => sum + total, 0) / list.length;
  console.log(`.cir ${files} 本のうち、部品の名前がそろう図のある ${pairs.length} 本。そのうち図から計算に書き出せたのは ${exported} 本 (${(exported / Math.max(1, pairs.length) * 100).toFixed(0)}%。残りは理由を言って断った)`);
  console.log(`点に入れない物: .cir にだけ部品がある ${partial} 本・.cir が ngspice で回らない ${stuck.length} 本 (うち時間切れ ${stuck.filter(({ stuck: why }) => /秒|時間|timeout/i.test(why)).length} 本)`);
  if (Number(values.show) > 0) for (const { where, stuck: why } of stuck.slice(0, Number(values.show))) console.log(`      ${where}  ${why}`);
  if (scored.length === 0) return;
  console.log(`**${mean(scored).toFixed(1)} 点** / 100 (点を付けた ${scored.length} 本の平均)`);
  console.log(`  90 点以上 ${scored.filter(({ total }) => total >= 90).length} 本・動作点までくらべた ${scored.filter(({ hasVolts }) => hasVolts).length} 本`);
  const count = (key) => scored.filter((one) => one[key]).length;
  console.log(`  そろえた条件: 信号源を .cir と同じ電圧に ${count('isDriven')} 本・.cir の部品のモデルを渡す ${count('hasModels')} 本・オペアンプの電源を渡す ${count('hasSupply')} 本 (渡せない ${count('isModelRefused')} 本)・uic なので動作点をくらべない ${count('isOpSkipped')} 本`);
  console.log(`  モデルも電源も渡さなければ ${mean(scored.map(({ plain }) => ({ total: plain }))).toFixed(1)} 点`);
  const low = [...scored].filter(({ said }) => said.length > 0).sort((a, b) => a.total - b.total).slice(0, Number(values.show));
  for (const { total, where, said } of low) console.log(`\n  ${total.toFixed(1)} 点  ${where}\n${said.slice(0, 5).map((one) => `      ${one}`).join('\n')}`);
}, USAGE);
