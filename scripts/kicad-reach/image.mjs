#!/usr/bin/env node
// 公開版の**イメージ**を配備と同じ形で起こし、HTTP の口から KiCad の公式の記号を全部、名前だけで頼む。
//
//   npm run kicad:image                       イメージを作って (docker build)、全数を頼む
//   npm run kicad:image -- --image=<名前>     作ってあるイメージで
//   npm run kicad:image -- --names=classics   後ろの指定は kicad:reach へそのまま渡す
//
// `kicad:reach` は道具を直に呼ぶので、イメージの作り方 (Dockerfile)・読むだけの置き場・メモリの上限の誤りが見えない。
// ここでは、使うメモリの最大も 1 秒ごとに見る。**上限の 85% を越えるか、メモリ不足で止まったら不合格。**
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { runMain } from '../kicad-sweep/settle.mjs';
import { LIMIT_MB, RUN_FLAGS, argsOf, mbOf, memoryVerdict } from './image-lib.mjs';

const USAGE = '使い方: npm run kicad:image -- [--image=<作ってあるイメージ>] [kicad:reach の指定 …]';
const root = fileURLToPath(new URL('../..', import.meta.url));
const main = fileURLToPath(new URL('./main.mjs', import.meta.url));
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

/** コンテナの使うメモリを 1 秒ごとに読む。`stop()` が最大 (MB) を返す。 */
function watch(id) {
  let peak = 0;
  const stats = spawn('docker', ['stats', '--format', '{{.MemUsage}}', id], { stdio: ['ignore', 'pipe', 'ignore'] });
  stats.stdout.setEncoding('utf8').on('data', (text) => {
    for (const used of mbOf(text)) peak = Math.max(peak, used);
  });
  return { stop: () => { stats.kill(); return peak; } };
}

async function waitUntilUp(url) {
  for (let tries = 0; tries < 60; tries += 1) {
    if (await fetch(url).then((answer) => answer.ok, () => false)) return;
    await sleep(500);
  }
  throw new Error('30 秒待っても起きません');
}

await runMain(async () => {
  const { image: given, rest } = argsOf(process.argv.slice(2));
  const image = given ?? 'fence-mcp:kicad-image';
  if (given === null) {
    const began = performance.now();
    if (spawnSync('docker', ['build', '-f', 'packages/fence-mcp/Dockerfile', '-t', image, '.'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] }).status !== 0) throw new Error('イメージを作れませんでした');
    console.log(`イメージを作りました (${((performance.now() - began) / 1000).toFixed(0)} 秒)`);
  }
  const id = docker('run', '-d', '-p', '127.0.0.1::8787', ...RUN_FLAGS, image);
  try {
    const base = `http://${docker('port', id, '8787/tcp').split('\n')[0]}`;
    try {
      await waitUntilUp(`${base}/healthz`);
    } catch (error) {
      console.error(docker('logs', '--tail', '20', id));
      throw error;
    }
    const memory = watch(id);
    const reached = await new Promise((done, fail) => {
      spawn(process.execPath, [...process.execArgv, main, `--url=${base}/mcp`, ...rest], { stdio: 'inherit' }).on('error', fail).on('close', done);
    });
    const peak = memory.stop();
    const { State: { OOMKilled: isKilled, Running: isRunning } } = JSON.parse(docker('inspect', id))[0];
    const { ok, line } = memoryVerdict({ peak, isKilled, isRunning });
    (ok ? console.log : console.error)(`\n${line}`);
    if (reached !== 0 || !ok) process.exitCode = 1;
  } finally {
    docker('rm', '-f', id);
  }
}, `${USAGE} (メモリの上限は、配備と同じ ${LIMIT_MB} MB)`);
