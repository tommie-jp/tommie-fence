// bench-misses の働き手。渡された図の束を調べて返す。
import { parentPort } from 'node:worker_threads';
import { measure } from './measure.mjs';

parentPort.on('message', async (jobs) => {
  const done = [];
  for (const job of jobs) done.push(await measure(job));
  parentPort.postMessage(done.filter((one) => one !== null));
});
