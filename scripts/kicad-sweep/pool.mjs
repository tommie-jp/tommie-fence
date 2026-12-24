// 働き手 (worker) に束を順に配る。kicad:sweep と kicad:compare が使う。
import { Worker } from 'node:worker_threads';

/** 1 人でも倒れたら全体を失敗にする (調べ残しを「見つからなかった」にしない)。結果は参照の名前の順。 */
export async function runPool(script, batches, { workerData, jobs }) {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: Math.min(jobs, batches.length) }, () => new Worker(script, { workerData }));
  try {
    await Promise.all(workers.map((worker) => new Promise((done, fail) => {
      const give = () => {
        const batch = batches[next];
        next += 1;
        if (batch === undefined) done();
        else worker.postMessage(batch);
      };
      worker.on('message', (some) => {
        results.push(...some);
        give();
      });
      worker.on('error', fail);
      worker.on('exit', (code) => fail(new Error(`働き手が途中で終わりました (${code})`)));
      give();
    })));
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
  return results.sort((a, b) => (a.ref < b.ref ? -1 : 1));
}
