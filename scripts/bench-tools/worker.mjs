// bench-tools の働き手。渡された文書の束を測って返す。
import { parentPort } from 'node:worker_threads';
import { measureCompare } from './compare.mjs';
import { toolOf } from './tool.mjs';

const tools = { check: toolOf('check'), compare: toolOf('compare') };

parentPort.on('message', async (jobs) => {
  const done = [];
  for (const { file } of jobs) done.push(...await measureCompare(file, tools));
  parentPort.postMessage(done.map((one) => ({ ref: one.where, ...one })));
});
