import { parentPort, workerData } from 'node:worker_threads';
import { writeKicadSymbol } from 'part-card/node';
import { fetchKicad, indexDirectory, openIndex, takeFromIndex } from 'part-index/node';
import type { Job, Reply } from './jobs.ts';

/** 数秒かかる仕事を 1 つして終わるスレッド。呼ぶ側は `jobs.ts`。 */
const reply = (message: Reply): void => parentPort?.postMessage(message);

async function run(job: Job): Promise<number> {
  if (job.kind === 'fetch') return (await fetchKicad({ said: (text) => reply({ kind: 'said', text }) })).symbols;
  if (job.kind === 'index') return indexDirectory(job.root).symbols;
  const index = openIndex();
  if (index === null) throw new Error('KiCad の記号の索引がありません');
  try {
    const [taken] = takeFromIndex(index, [job.ref]);
    if (taken?.ok !== true) throw new Error(taken?.error ?? `${job.ref} を取り出せません`);
    const written = writeKicadSymbol(job.to, taken, false);
    // 中身の違う写しが既にあれば、それを使う (図が黙って変わらないように上書きしない)。
    return written.filter((file) => file.state === 'new').length;
  } finally {
    index.close();
  }
}

run(workerData as Job).then(
  (count) => reply({ kind: 'done', count }),
  (error: unknown) => reply({ kind: 'failed', why: error instanceof Error ? error.message : String(error) }),
);
