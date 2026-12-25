#!/usr/bin/env node
// MCP の道具を 1 つずつ、質で採点する (100 点満点。目標は 90 点)。AI は使わない。
//
//   npm run bench -- tools                            全部の道具を、例の図で
//   npm run bench -- tools --only=compare             道具を選ぶ
//   npm run bench -- tools --show=20                  引かれた理由を並べる数 (既定 5)
//   npm run bench -- tools --part=3/3 …                文書を 3 つに分けた 3 番目だけ (見て直す組と、点だけを見る組に分ける)
//   npm run bench -- tools <ファイルかディレクトリ…>    fence_compare を、ほかの Markdown の図で (教科書など)
import { availableParallelism } from 'node:os';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runPool } from '../kicad-sweep/pool.mjs';
import { runMain } from '../kicad-sweep/settle.mjs';
import { markdownFiles } from '../profile/fences.mjs';
import { linesOfCompare } from './compare.mjs';
import { linesOfExamples, measureExamples } from './examples.mjs';
import { linesOfGuide, measureGuide } from './guide.mjs';
import { linesOfParts, measureParts } from './parts.mjs';
import { toolOf } from './tool.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const USAGE = '使い方: npm run bench -- tools [--only=compare] [--show=5] [--part=1/1] [ファイルかディレクトリ …]';
/** 同時に動かす数。ほかの作業の邪魔をしないよう、多くても 8。 */
const JOBS = Math.min(8, Math.max(1, availableParallelism() - 1));

const examples = () => readdirSync(`${ROOT}packages`).map((name) => `${ROOT}packages/${name}/examples`).filter((path) => existsSync(path));

/** `2/3` → 3 つに分けた 2 番目。 */
function partOf(text) {
  const [at, of] = text.split('/').map(Number);
  if (!Number.isInteger(at) || !Number.isInteger(of) || at < 1 || of < at) throw new Error('--part には 1/3 のように書きます');
  return { at: at - 1, of };
}

/** 部品と線が同じ組は、先に出てきた 1 つだけを数える。 */
const unique = (pairs) => pairs.filter(({ key }, at) => pairs.findIndex((one) => one.key === key) === at);

async function compareLines(places, { show, part }) {
  const files = (places.length > 0 ? places : examples()).flatMap(markdownFiles).filter((file) => !file.includes('/en/')).filter((_, at) => at % part.of === part.at);
  const pairs = unique(await runPool(new URL('./worker.mjs', import.meta.url), files.map((file) => [{ file }]), { jobs: JOBS }));
  return linesOfCompare(pairs, show);
}

/** 道具の名前 → 出す行。 */
const TOOLS = {
  compare: compareLines,
  parts: async (_, { show }) => linesOfParts(await measureParts(toolOf('parts')), show),
  guide: async (_, { show }) => linesOfGuide(await measureGuide(toolOf('guide')), show),
  examples: async (_, { show }) => linesOfExamples(await measureExamples(toolOf('examples')), show),
};

await runMain(async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, show: { type: 'string', default: '5' }, part: { type: 'string', default: '1/1' } } });
  const only = values.only?.split(',') ?? Object.keys(TOOLS);
  const unknown = only.filter((name) => !Object.hasOwn(TOOLS, name));
  if (unknown.length > 0) throw new Error(`知らない道具です: ${unknown.join(', ')} (書けるのは ${Object.keys(TOOLS).join(', ')})`);
  const show = Number(values.show);
  if (!Number.isInteger(show) || show < 0) throw new Error('--show には 0 以上の整数を書きます');
  const part = partOf(values.part);
  for (const name of only) console.log(`\nfence_${name}: ${(await TOOLS[name](positionals, { show, part })).join('\n')}`);
}, USAGE);
