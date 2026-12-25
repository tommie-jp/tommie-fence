// フェンスを KiCad の回路図に書き (to-kicad)、KiCad 自身にネットリストを書かせて、フェンスのつながりと突き合わせる。
//
//   npm run kicad:roundtrip [-- 場所 …] [--summary] [--keep=置き場]     場所を書かなければ例の図。Docker が要る
//
// `--summary` は点と個数だけを出し、図ごとの中身を出さない (直した物を、見ていない図で測るため)。
// 終了コード: 0 = 黙って違う図が無い、1 = ある、2 = 回せなかった。
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { compileCircuit, readKicadSchematic, writeKicadSchematic } from '../../packages/circuit-fence/src/core/index.ts';
import { buildCircuit } from '../../packages/circuit-fence/src/core/model/circuit.ts';
import { parseFence } from '../../packages/circuit-fence/src/core/parser/parseFence.ts';
import { childOf, childrenOf, parseSexpr, wordAt } from '../../packages/fence-kit/src/index.ts';
import { hasDocker, kicadShell } from '../kicad-sweep/container.mjs';
import { collectJobs, loadFences } from '../profile/fences.mjs';
import { fenceNets, grade } from './grade.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { summary: { type: 'boolean', default: false }, keep: { type: 'string' } } });
const places = positionals.length > 0 ? positionals : ['packages/circuit-fence/examples'];
if (!hasDocker()) { console.error('Docker が動いていません'); process.exit(2); }
const out = values.keep ?? mkdtempSync(join(tmpdir(), 'kicad-roundtrip-'));
mkdirSync(out, { recursive: true });

const DIFFERENT = /KiCad の図面では(?:別のネット|つながっています)|読めない所があります/;

/** 書く。もとの図に読めない所があれば、測る材料にしない。 */
function write({ source, file, line }, index) {
  const { errors, netlist } = compileCircuit(source);
  if (errors.length > 0 || netlist.length === 0) return null;
  const { text, errors: refused, notices, refs } = writeKicadSchematic(source, { project: `f${index}` });
  // 値は、書いた側の控えではなく、元のフェンスの物とくらべる。
  const valueOf = new Map(buildCircuit(parseFence(source).doc).circuit.parts.map((part) => [part.id, part.kicadValue ?? (part.type === 'kicad' ? null : part.value ?? null)]));
  const parts = [...new Map([...refs].map(([id, { reference }]) => [reference, { name: reference, value: valueOf.get(id) ?? null }])).values()];
  const row = { parts, file, line, name: `f${index}`, refused: text === null ? refused[0]?.message ?? '?' : null, refs };
  if (text === null) return row;
  writeFileSync(join(out, `f${index}.kicad_sch`), text);
  writeFileSync(join(out, `f${index}.kicad_pro`), '{}');
  const back = readKicadSchematic(text);
  const told = notices.flatMap(({ message }) => [...message.matchAll(/(\S+) \([^()]+\)/g)].map(([, pin]) => pin));
  return { ...row, want: fenceNets(netlist, refs), told: told.flatMap((pin) => fenceNets([{ refs: [pin, pin] }, { refs: [pin] }], refs)), isBackSame: back.source !== null && !back.notices.some(({ message }) => DIFFERENT.test(message)) };
}

/** KiCad の書いたネットリスト。 */
function readNets(name) {
  const path = join(out, `${name}.net`);
  const parsed = existsSync(path) ? parseSexpr(readFileSync(path, 'utf8')) : null;
  if (parsed === null || !parsed.ok) return null;
  const word = (list, head) => wordAt(childOf(list, head) ?? { items: [] }, 1) ?? '';
  return {
    nets: childrenOf(childOf(parsed.value, 'nets'), 'net').map((net) => childrenOf(net, 'node').map((node) => `${word(node, 'ref')}.${word(node, 'pin')}`).filter((node) => !node.startsWith('#')).join(' ')),
    comps: new Map(childrenOf(childOf(parsed.value, 'components'), 'comp').map((one) => [word(one, 'ref'), word(one, 'value')])),
  };
}

const jobs = collectJobs(places, await loadFences({ only: ['circuit'] }));
const rows = jobs.map(write).filter((row) => row !== null);
const written = rows.filter(({ refused }) => refused === null);
kicadShell(out, 'xargs -P 8 -I{} sh -c "HOME=/tmp/{}; export HOME; mkdir -p /tmp/{}; timeout 60 kicad-cli sch export netlist --format kicadsexpr -o {}.net {}.kicad_sch >/dev/null 2>&1 || true"', written.map(({ name }) => name).join('\n'));

const graded = rows.map((row) => {
  const read = row.refused === null ? readNets(row.name) : null;
  return { ...row, ...grade({ ...row, got: read?.nets ?? null, comps: read?.comps ?? new Map(), libs: [...row.refs.values()].map(({ libId }) => libId) }) };
});
const mean = (list) => (list.length === 0 ? 0 : list.reduce((sum, { score }) => sum + score, 0) / list.length);
const silent = graded.filter(({ isSilent }) => isSilent);
console.log(`${graded.length} 枚 (フェンス ${jobs.length} 個のうち、読めない所の無い物): ${mean(graded).toFixed(1)} 点・黙って違う ${silent.length} 枚・断った ${rows.length - written.length} 枚`);
if (!values.summary) {
  const counts = new Map();
  for (const { reasons } of graded) for (const reason of reasons) { const key = reason.replace(/[\w.+#-]*\d[\w.+#-]*/g, 'N'); counts.set(key, (counts.get(key) ?? 0) + 1); }
  for (const [reason, count] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`${String(count).padStart(5)} ${reason}`);
  for (const { file, line, score, reasons, lost, extra, changed, name } of graded.filter((one) => one.score < 80).slice(0, 25)) console.log(`${score.toFixed(0).padStart(4)} ${file}:${line} (${name}) ${reasons.join('、').slice(0, 200)}${lost === undefined ? '' : ` フェンスだけ [${lost.join(' | ')}] KiCad だけ [${extra.join(' | ')}]`}${changed?.length > 0 ? ` ${changed.map(({ name: id }) => id).join(' ')}` : ''}`);
}
if (values.keep === undefined) rmSync(out, { recursive: true, force: true });
if (silent.length > 0) process.exitCode = 1;
