#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { extractCircuitFences } from 'circuit-fence/src/core';
import { guardTerminal } from 'fence-kit/cli';
import { cliCards } from 'part-card/cli';
import { engineOf } from '../engines/auto.ts';
import { simulate } from '../simulate.ts';
import { USAGE, parseArgs } from './args.ts';
import { reportOf } from '../report.ts';

/** スレッドの入口は、束ねた CLI の隣にある。 */
const here = dirname(realpathSync(process.argv[1] ?? '.'));

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args === 'string') {
    console.error(args === USAGE ? USAGE : `${args}\n\n${USAGE}`);
    return 2;
  }
  const fences = extractCircuitFences(readFileSync(args.file, 'utf8'));
  const chosen = args.figure === undefined ? fences : fences.slice(args.figure - 1, args.figure);
  if (chosen.length === 0) {
    console.error(`circuit フェンスがありません (このファイルには ${fences.length} 枚)`);
    return 1;
  }
  // 図を描く CLI と同じく、ファイルから上へ辿った `.tommie-fence/` の部品カードと KiCad の記号を読む。
  const local = cliCards({ flags: new Set() }, (line) => console.error(line));
  const cards = typeof local === 'string' ? undefined : local.tableFor(args.file);
  const engine = await engineOf(args.engine, { worker: join(here, 'sim-worker.mjs') });
  let failed = 0;
  for (const { source, line } of chosen) {
    const result = await simulate({
      cards, source, offset: line, values: Object.keys(args.values).length === 0 ? undefined : args.values, sweep: args.sweep,
      ...(args.analysis === undefined ? {} : { analysis: args.analysis }),
    }, engine);
    console.log(`${reportOf(`${basename(args.file)} (${line} 行目)`, result, args.deck)}\n`);
    if (!result.ok) failed += 1;
  }
  await engine.dispose();
  return failed === 0 ? 0 : 1;
}

// ファイルの名前に入れた制御文字で、端末の表示を操らせない (出口の 1 か所で除く)。
guardTerminal();
main().then((code) => {
  process.exitCode = code;
}, (error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
