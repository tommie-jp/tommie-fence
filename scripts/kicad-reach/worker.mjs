// kicad:reach の働き手。記号の名前を 1 つずつ `fence_check` に頼み、答えを調べて返す。
// **道具に渡すのは名前だけ。** 束に入っている記号の字は、答え合わせ (reach.mjs の `numbersOf`) にだけ使う。
import { parentPort, workerData } from 'node:worker_threads';
import { localKicad, serverKicad } from '../../packages/fence-mcp/src/host/kicad.ts';
import { toolsOf } from '../../packages/fence-mcp/src/tools.ts';
import { library } from '../bench-tools/tool.mjs';
import { reach } from './reach.mjs';

const { host, dir, guide } = workerData;
// 公開版の口には置き場を名指しする (toolWorker.ts と同じ)。手元版の口は、TOMMIE_FENCE_CACHE の索引を引く。
const kicad = host === 'public' ? serverKicad(dir) : localKicad;
const check = toolsOf({ library, drawers: {}, kicad }).find(({ name }) => name === 'fence_check').run;

parentPort.on('message', async ({ library: book, names, symbols }) => {
  const results = [];
  for (const name of names) results.push(await reach(`${book}/${name}`, symbols, check, { guide }));
  parentPort.postMessage(results);
});
