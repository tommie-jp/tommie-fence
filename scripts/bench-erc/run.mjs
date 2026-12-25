// 図の束を壊し、KiCad と `fence_check` に掛けて、図ごとの答えを返す。
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeKicadSchematic } from '../../packages/circuit-fence/src/core/index.ts';
import { EMPTY_CARD_TABLE } from '../../packages/fence-kit/src/index.ts';
import { collectLibrary } from '../../packages/fence-mcp/src/host/library.ts';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';
import { fenceNets, joined } from '../kicad-roundtrip/grade.mjs';
import { breakagesOf } from './breakages.mjs';
import { judge, needlessOf } from './judge.mjs';
import { ercOf, netsOf, runKicad } from './kicad.mjs';
import { materialOf } from './material.mjs';

const library = collectLibrary(fileURLToPath(new URL('../..', import.meta.url)));

/** `fence_check` の答え。図に写した記号は、手元のライブラリから見つけたときと同じ口で渡す。 */
async function check(source, symbols) {
  const kicad = { search: () => null, fill: (_, cards) => ({ cards: { ...(cards ?? EMPTY_CARD_TABLE), kicad: symbols }, notes: [] }) };
  const tool = toolsOf({ library, drawers: {}, ...(symbols === undefined ? {} : { kicad }) }).find(({ name }) => name === 'fence_check');
  return (await tool.run({ kind: 'circuit', source })).structuredContent?.figures[0] ?? null;
}

const idsOf = (refs) => [...refs].reduce((all, [id, { reference }]) => all.set(reference, [...(all.get(reference) ?? []), id]), new Map());

/** `jobs`: `{ ref, source, symbols? }`。測れない図は結果に入らない (`skipped` で数える)。 */
export async function runErc(jobs, { keep = null, perHow } = {}) {
  const out = keep ?? mkdtempSync(join(tmpdir(), 'bench-erc-'));
  mkdirSync(out, { recursive: true });
  // 前の回の答えが残っていると、KiCad が読めなかった図を読めたと取り違える。
  for (const file of readdirSync(out)) if (/^f\d+(-\d+)?\.(json|net)$/.test(file)) rmSync(join(out, file));
  const files = new Map();
  const made = jobs.flatMap((job, at) => {
    const cards = job.symbols === undefined ? undefined : { ...EMPTY_CARD_TABLE, kicad: job.symbols };
    const material = materialOf(job.source, cards);
    if (material === null) return [];
    const name = `f${at}`;
    files.set(name, material.text);
    const refused = [];
    const broken = breakagesOf(material, perHow).flatMap((one, index) => {
      const { text, errors } = writeKicadSchematic(one.source, { cards, project: 'base' });
      if (text === null) { refused.push(`${one.how} ${one.what}: ${errors[0]?.message ?? '?'}`); return []; }
      files.set(`${name}-${index}`, text);
      return [{ ...one, name: `${name}-${index}` }];
    });
    return [{ job, name, material, broken, refused }];
  });
  runKicad(out, files, made.map(({ name }) => name));

  const figures = [];
  for (const { job, name, material, broken, refused } of made) {
    const [erc, nets, base] = [ercOf(out, name), netsOf(out, name), await check(job.source, job.symbols)];
    // 往復でつながりが変わる図は、読み書きの誤りと検査の誤りが混ざるので使わない。
    const isSame = nets !== null && joined(nets).sort().join('\n') === fenceNets(material.netlist, material.refs).sort().join('\n');
    if (erc === null || base === null || !isSame) continue;
    const ids = idsOf(material.refs);
    const results = [];
    for (const one of broken) {
      const [after, figure] = [ercOf(out, one.name), await check(one.source, job.symbols)];
      if (after === null || figure === null) { refused.push(`${one.how} ${one.what}: ${after === null ? 'KiCad' : 'fence_check'} の答えが無い`); continue; }
      results.push({ what: one.what, name: one.name, ...judge({ how: one.how, marks: one.marks, base, broken: figure, erc: { base: erc, broken: after }, idsOf: ids }) });
    }
    figures.push({ ref: job.ref, name, results, refused, needless: needlessOf(base, erc, ids) });
  }
  if (keep === null) rmSync(out, { recursive: true, force: true });
  return { figures, skipped: jobs.length - figures.length };
}
