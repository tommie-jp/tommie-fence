#!/usr/bin/env node
// 公開版 (HTTP) の MCP サーバーに負荷を掛け、同時に何人まで使えるかを測る。AI は通さない。
//
//   npm run bench -- load --url http://127.0.0.1:8788/mcp
//
// 1 人 = 1 つの MCP の会話。人は 手引き → 例 → 確かめ → 描く を、考える時間を挟んで繰り返す。
// 同時の人数を段ごとに増やし、段ごとに待ち時間と失敗を数える。限界を越えた段で止める。
// 公開版は 1 つの住所からの回数に上限があるので、測る相手は上限を外した試験用のコンテナにする
// (FENCE_MCP_RATE_PER_MINUTE を大きく)。本番には掛けない。
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SIZES, casesOf, shownUrl } from './bench-lib.mjs';
import { USAGE, errorKindOf, optionsOf, sessionOf, stepTableOf, summaryOf, thinkMs, verdictOf } from './load-lib.mjs';

const packages = fileURLToPath(new URL('../..', import.meta.url));
/** 呼び出し 1 回を待つ上限。回路図 1 枚の上限 (60 秒) と順番待ちを足した長さ。 */
const CALL_TIMEOUT_MS = 120_000;
/** 失敗したあとに置く時間。断られた呼び出しをすぐ打ち直し続けて、相手を叩きすぎないように。 */
const ERROR_PAUSE_MS = 1_000;

const say = (text) => process.stderr.write(`${text}\n`);

/** 道具の返事が失敗を表していたら、種類付きの Error にする。 */
function checkResult(name, result) {
  const text = result.content?.find(({ type }) => type === 'text')?.text ?? '';
  if (result.isError) throw Object.assign(new Error(text), { kind: /混んで|busy/i.test(text) ? 'busy' : 'tool' });
  if (name !== 'fence_render') return;
  const figure = result.structuredContent?.figures?.[0];
  if (figure?.ok !== true || figure.rendered !== true) throw Object.assign(new Error(text || '図が返りませんでした'), { kind: /混んで|busy/i.test(text) ? 'busy' : 'render' });
}

/** 1 人分。`deadline` を過ぎたら、始めた呼び出しを待ってから抜ける。記録は `records` に足す。 */
async function user({ url, headers, thinkMs: think, cases, deadline, records }) {
  const client = new Client({ name: 'fence-mcp-load', version: '0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  } catch (error) {
    records.push({ name: 'connect', ms: 0, error: errorKindOf(error), message: String(error?.message ?? error) });
    return;
  }
  try {
    // 全員が同じ瞬間に始めないよう、考える時間の分だけずらす。
    await sleep(thinkMs(Math.random, think));
    while (Date.now() < deadline) {
      for (const call of sessionOf(Math.random, cases)) {
        if (Date.now() >= deadline) return;
        const started = performance.now();
        try {
          checkResult(call.name, await client.callTool(call, undefined, { timeout: CALL_TIMEOUT_MS }));
          records.push({ name: call.name, ms: performance.now() - started, error: null });
        } catch (error) {
          records.push({ name: call.name, ms: performance.now() - started, error: errorKindOf(error), message: String(error?.message ?? error) });
          await sleep(ERROR_PAUSE_MS);
        }
        await sleep(thinkMs(Math.random, think));
      }
    }
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function step(options, cases, users) {
  const records = [];
  const began = Date.now();
  const deadline = began + options.durationMs;
  await Promise.all(Array.from({ length: users }, () => user({ ...options, cases, deadline, records })));
  // 最後の呼び出しの返事を待つ分だけ段が延びる。1 秒あたりの数は、実際にかかった時間で割る。
  const summary = summaryOf(records, Math.max(Date.now() - began, 1));
  return { users, summary, verdict: verdictOf(summary, options.limits) };
}

/** 失敗の種類ごとに、最初に見た文面 (段をまたいで 1 つずつ)。 */
function samplesOf(steps) {
  const seen = new Map();
  for (const { summary } of steps) for (const [kind, text] of Object.entries(summary.samples)) if (!seen.has(kind)) seen.set(kind, text);
  return [...seen].map(([kind, text]) => `- 失敗 ${kind} の例: ${text.replace(/\s+/g, ' ')}`);
}

async function load(options) {
  const cases = casesOf(packages, SIZES);
  const { min, max } = options.thinkMs;
  say(`${shownUrl(options.url)} に、${options.users.join(' → ')} 人を ${options.durationMs / 1_000} 秒ずつ (考える時間 ${min / 1_000}〜${max / 1_000} 秒)`);
  const steps = [];
  for (const users of options.users) {
    say(`  ${users} 人 …`);
    const result = await step(options, cases, users);
    steps.push(result);
    const { summary, verdict } = result;
    say(`  ${users} 人: ${summary.calls} 回、p95 ${summary.p95 ?? '—'} ms、失敗 ${(summary.errorRate * 100).toFixed(1)}%${verdict.ok ? '' : ` — ${verdict.reasons.join('、')}`}`);
    if (!verdict.ok && !options.keepGoing) break;
  }
  const passed = steps.filter(({ verdict }) => verdict.ok).map(({ users }) => users);
  const capacity = passed.length === 0 ? null : Math.max(...passed);
  if (options.json) {
    console.log(JSON.stringify({ target: shownUrl(options.url), node: process.version, durationMs: options.durationMs, thinkMs: options.thinkMs, limits: options.limits, capacity, steps }, null, 2));
    return;
  }
  console.log([
    `fence-mcp の負荷 (${shownUrl(options.url)})。1 段 ${options.durationMs / 1_000} 秒、考える時間 ${min / 1_000}〜${max / 1_000} 秒`,
    `限界: p95 ${options.limits.p95Ms} ms・失敗 ${(options.limits.errorRate * 100).toFixed(1)}%`, '',
    stepTableOf(steps), '',
    capacity === null ? '- どの段も限界を越えました' : `- 限界の内に収まった最大の人数: ${capacity} 人`,
    ...samplesOf(steps),
  ].join('\n'));
  if (capacity === null) process.exitCode = 1;
}

let options;
try {
  options = optionsOf(process.argv.slice(2), process.env);
} catch (error) {
  console.error(`${error.message}\n\n${USAGE}`);
  process.exit(2);
}
if (options.help) console.log(USAGE);
else await load(options);
