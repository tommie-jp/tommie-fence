// kicad:nets の働き手。渡された記号の束を調べて返す。
import { parentPort } from 'node:worker_threads';
import { wireUp } from './wiring.mjs';

parentPort.on('message', ({ library, names, symbols }) => {
  parentPort.postMessage(names.map((name) => wireUp(`${library}/${name}`, symbols)));
});
