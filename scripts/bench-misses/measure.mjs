// 図 1 枚を壊しては `fence_check` に掛け、答えを集める。
import { fileURLToPath } from 'node:url';
import { collectLibrary } from '../../packages/fence-mcp/src/host/library.ts';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';
import { breakagesOf } from './breakages.mjs';
import { HOWS, judge, saidOf } from './judge.mjs';

const tool = toolsOf({ library: collectLibrary(fileURLToPath(new URL('../..', import.meta.url))), drawers: {} }).find(({ name }) => name === 'fence_check');
const check = async (kind, source) => (await tool.run({ kind, source })).structuredContent?.figures[0] ?? null;

/** 測れない図 (壊す所が無い・元から読めない) は null。 */
export async function measure({ ref, name, kind, source }) {
  const broken = breakagesOf(kind, source);
  const base = broken.length === 0 ? null : await check(kind, source);
  if (base === null || !base.ok) return null;
  const complaint = saidOf(base)[0]?.split('\n')[0] ?? null;
  // もう文句を言われている図は、壊しても同じ所の文句と見分けられない。黙っているかだけを数える。
  if (complaint !== null) return { ref, name, results: [], missed: [], same: 0, complaint };
  const [results, missed] = [[], []];
  let same = 0;
  for (const { how, marks, what, source: changed } of broken) {
    const figure = await check(kind, changed);
    const result = figure === null ? null : judge(base, figure, how, marks);
    if (result === null) {
      same += 1;
      continue;
    }
    results.push({ kind: result.kind, isCaught: result.isCaught, isPlaced: result.isPlaced });
    if (!result.isCaught && HOWS[result.kind].isTold) missed.push({ kind: result.kind, what });
  }
  return { ref, name, results, missed, same, complaint };
}
