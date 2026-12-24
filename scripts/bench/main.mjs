#!/usr/bin/env node
// ベンチマークと計測の入口。種類の一覧は、引数なしで出る (表は kinds.mjs)。
//
//   npm run bench                                              種類の一覧
//   npm run bench -- all                                       AI の利用枠を使わない物を続けて全部
//   npm run bench -- ai --ai copilot,codex --set boards        AI に描かせて採点する
//   npm run bench -- speed --public                            公開版の速さ
//
// 段は 1 つずつ順に動かす (同時に動かすと、時間の数が狂う)。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { planOf } from './kinds.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MCP = new URL('../../packages/fence-mcp/', import.meta.url);

const markOf = (status, onOne) => (status === 0 ? '○' : status === 1 && onOne !== undefined ? `△ (${onOne})` : `× (終了コード ${status})`);

/** 段を順に動かし、段ごとの終わり方と秒数を返す。 */
function runAll(steps) {
  const done = [];
  for (const { title, command, args, needed, onOne } of steps) {
    console.error(`\n▶ ${title}`);
    const began = performance.now();
    // 測るために組み立てるだけなので、fence-mcp の版は上げない。
    const { status, signal, error } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, FENCE_MCP_NO_BUMP: '1' } });
    if (error !== undefined) console.error(`${command} を動かせませんでした: ${error.message}`);
    done.push({ title, onOne, status: error === undefined ? status ?? 1 : 127, seconds: (performance.now() - began) / 1000 });
    if (signal !== null || (needed && status !== 0)) break;
  }
  return done;
}

let plan;
try {
  plan = planOf(process.argv.slice(2), {
    version: JSON.parse(readFileSync(new URL('package.json', MCP), 'utf8')).version,
    now: new Date(),
    hasTag: (tag) => existsSync(new URL(`node_modules/.cache/bench/${tag}/dist/server.cjs`, MCP)),
  });
} catch (error) {
  console.error(`${error.message}\n\n種類の一覧は npm run bench`);
  process.exit(2);
}

if (plan.text !== undefined) console.log(plan.text);
else if (plan.isDryRun) console.log(plan.steps.map(({ command, args }) => [command, ...args].join(' ')).join('\n'));
else {
  const done = runAll(plan.steps);
  if (plan.steps.length > 1) {
    console.error(['', 'まとめ', ...done.map(({ title, status, onOne, seconds }) => `  ${markOf(status, onOne)} ${seconds.toFixed(0)} 秒  ${title}`),
      ...plan.steps.slice(done.length).map(({ title }) => `  — 動かさなかった  ${title}`)].join('\n'));
  }
  if (done.some(({ status }) => status !== 0)) process.exitCode = 1;
}
