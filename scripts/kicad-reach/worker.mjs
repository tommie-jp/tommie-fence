// kicad:reach の働き手。記号の名前を 1 つずつ `fence_check` に頼み、答えを調べて返す。
// **道具に渡すのは名前だけ。** 束に入っている記号の字は、答え合わせ (reach.mjs の `numbersOf`) にだけ使う。
import { setTimeout as sleep } from 'node:timers/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { reach, reachAbsent } from './reach.mjs';

const { host, dir, guide, url, pause } = workerData;

/** 道具を直に呼ぶ口。公開版の口には置き場を名指しする (toolWorker.ts と同じ)。手元版の口は、TOMMIE_FENCE_CACHE の索引を引く。 */
async function direct() {
  const { localKicad, serverKicad } = await import('../../packages/fence-mcp/src/host/kicad.ts');
  const { toolsOf } = await import('../../packages/fence-mcp/src/tools.ts');
  const { library } = await import('../bench-tools/tool.mjs');
  return toolsOf({ library, drawers: {}, kicad: host === 'public' ? serverKicad(dir) : localKicad }).find(({ name }) => name === 'fence_check').run;
}

/** 1 つの接続で頼む回数。SDK は頼むたびに中断の聞き手を足して外さないので、つなぎ直して捨てる。 */
const CALLS_PER_CLIENT = 500;

/** 動いているサーバーに HTTP で頼む口。 */
async function remote() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const connect = async () => {
    const client = new Client({ name: 'kicad-reach', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    return client;
  };
  let client = await connect();
  let calls = 0;
  return async (args) => {
    if (calls === CALLS_PER_CLIENT) {
      await client.close();
      client = await connect();
      calls = 0;
    }
    calls += 1;
    if (pause > 0) await sleep(pause);
    const result = await client.callTool({ name: 'fence_check', arguments: args });
    if (result.isError) throw new Error(result.content.map(({ text }) => text ?? '').join(' ').slice(0, 200));
    return result;
  };
}

// 口を作れない (つながらない) ときは、頼まれてから投げる (runPool が、試験の失敗として止める)。
const check = url === null ? direct() : remote();
check.catch(() => undefined);

parentPort.on('message', async ({ library: book, names, symbols, isAbsent = false }) => {
  const run = await check;
  const results = [];
  for (const name of names) results.push(isAbsent ? await reachAbsent(`${book}/${name}`, run) : await reach(`${book}/${name}`, symbols, run, { guide }));
  parentPort.postMessage(results);
});
