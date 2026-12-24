// kicad-sweep の働き手。記号の束を受け取って調べ、結果を返す。
import { parentPort, workerData } from 'node:worker_threads';
import { inspect } from './checks.mjs';

parentPort.on('message', ({ library, names, symbols }) => {
  parentPort.postMessage(names.map((name) => inspect(`${library}/${name}`, symbols, { turns: workerData.turns })));
});
