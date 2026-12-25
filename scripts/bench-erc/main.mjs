#!/usr/bin/env node
// 正しい図をわざと 1 か所壊し、KiCad の ERC が増やした指摘を正解にして、`fence_check` が気づくかを採点する。AI は使わない。
//
//   npm run bench -- erc [ファイルかディレクトリ …] [--show=10] [--summary] [--keep=置き場]     Docker が要る
//
// 場所を書かなければ例の図。`--summary` は点と個数だけ (直した物を、見ていない図で測るため)。
import { parseArgs } from 'node:util';
import { coreOf } from '../bench-misses/breakages.mjs';
import { hasDocker } from '../kicad-sweep/container.mjs';
import { runMain } from '../kicad-sweep/settle.mjs';
import { collectJobs, loadFences } from '../profile/fences.mjs';
import { reportOf } from './report.mjs';
import { runErc } from './run.mjs';

const USAGE = '使い方: npm run bench -- erc [ファイルかディレクトリ …] [--show=10] [--summary] [--keep=置き場]';

await runMain(async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { show: { type: 'string', default: '10' }, summary: { type: 'boolean', default: false }, keep: { type: 'string' } } });
  const show = Number(values.show);
  if (!Number.isInteger(show) || show < 0) throw new Error('--show には 0 以上の整数を書きます');
  if (!hasDocker()) throw new Error('Docker が動いていません');
  const seen = new Set();
  const jobs = collectJobs(positionals.length > 0 ? positionals : ['packages/circuit-fence/examples'], await loadFences({ only: ['circuit'] }))
    .filter(({ source }) => !seen.has(coreOf(source)) && seen.add(coreOf(source)))
    .map(({ file, line, source }) => ({ ref: `${file}:${line}`, source }));
  if (jobs.length === 0) throw new Error('図が 1 枚もありません');
  console.log(reportOf(await runErc(jobs, { keep: values.keep ?? null }), values.summary ? 0 : show).lines.join('\n'));
}, USAGE);
