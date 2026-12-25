#!/usr/bin/env node
// MCP のサーバーが図を描く速さを測る。AI を通さず、同梱の例を fence_render に直に渡す。
//
//   npm run bench -- speed           手元版 (束ね直してから起こす)
//   npm run bench -- speed --public  公開版
//
// 測るのは、呼んでから返事を全部受け取るまで。公開版は通信の時間も入るので、往復の時間を別に出す。
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { USAGE, casesOf, median, optionsOf, shownUrl, tableOf, waitFor } from './bench-lib.mjs';

const home = fileURLToPath(new URL('..', import.meta.url));
const packages = fileURLToPath(new URL('../..', import.meta.url));

/** 公開版の上限は 1 分に 120 回。同じ所からほかの人も使うので、余らせる。 */
const CALLS_PER_MINUTE = 90;
const ROUND_TRIPS = 5;
const WARM_UP = 'parts:\n  R1: resistor 1,1 3,1 330\n';

async function bench({ url, sizes, runs, json }) {
  const cases = casesOf(packages, sizes);
  const say = (text) => process.stderr.write(`${text}\n`);
  const client = new Client({ name: 'fence-mcp-bench', version: '0' });
  const began = performance.now();
  await client.connect(url === undefined
    ? new StdioClientTransport({ command: process.execPath, args: ['dist/server.cjs'], cwd: home, stderr: 'ignore' })
    : new StreamableHTTPClientTransport(new URL(url)));
  const connect = performance.now() - began;

  const sent = [];
  const timed = async (ask) => {
    const wait = url === undefined ? 0 : waitFor(sent, Date.now(), CALLS_PER_MINUTE);
    if (wait > 0) {
      say(`  回数の上限に掛からないよう ${Math.ceil(wait / 1000)} 秒待ちます`);
      await sleep(wait);
    }
    sent.push(Date.now());
    const started = performance.now();
    const result = await ask();
    return { ms: performance.now() - started, result };
  };
  const draw = async (kind, source) => {
    const { ms, result } = await timed(() => client.callTool({ name: 'fence_render', arguments: { kind, source } }));
    const figure = result.structuredContent?.figures?.[0];
    if (result.isError || figure?.ok !== true || figure.rendered !== true) {
      throw new Error(result.content.find(({ type }) => type === 'text')?.text ?? '図が返りませんでした');
    }
    return ms;
  };

  try {
    const roundTrips = [];
    for (let index = 0; index < ROUND_TRIPS; index += 1) roundTrips.push((await timed(() => client.ping())).ms);
    // 起きてから 1 枚目は、読み込みが入って遅い。表に混ぜず、別に出す。
    const warmUp = await draw('circuit', WARM_UP);

    const rows = cases.map(({ size, kind, name, nth }) => ({ size, kind, name, nth, times: [] }));
    const failures = [];
    for (let run = 1; run <= runs; run += 1) {
      say(`${run}/${runs} 回目 (${cases.length} 枚)`);
      for (const [index, { kind, name, nth, source }] of cases.entries()) {
        try {
          rows[index].times.push(await draw(kind, source));
        } catch (error) {
          failures.push(`${kind} ${name} #${nth} (${run} 回目): ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }

    const { version } = client.getServerVersion() ?? {};
    const report = { target: url === undefined ? 'stdio' : shownUrl(url), version, node: process.version, runs, connect, roundTrip: median(roundTrips), warmUp, rows, failures };
    if (json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log([
        `fence-mcp ${version} (${url === undefined ? '手元版' : shownUrl(url)})。単位は ms、${runs} 回の中央値 (最小–最大)`, '',
        tableOf(rows, sizes), '',
        `- つなぐまで: ${Math.round(connect)} ms`,
        `- 何もしない往復: ${report.roundTrip.toFixed(1)} ms (上の数に含まれる)`,
        `- 最初に描いた 1 枚 (読み込みを含む): ${Math.round(warmUp)} ms`,
      ].join('\n'));
    }
    for (const failure of failures) say(`失敗: ${failure}`);
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

let options;
try {
  options = optionsOf(process.argv.slice(2));
} catch (error) {
  console.error(`${error.message}\n\n${USAGE}`);
  process.exit(2);
}
if (options.help) console.log(USAGE);
else await bench(options);
