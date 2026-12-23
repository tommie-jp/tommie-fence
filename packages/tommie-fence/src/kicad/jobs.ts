import { Worker } from 'node:worker_threads';

export type Job =
  | { readonly kind: 'fetch' }
  | { readonly kind: 'index'; readonly root: string }
  | { readonly kind: 'take'; readonly ref: string; readonly to: string };

export type Reply =
  | { readonly kind: 'said'; readonly text: string }
  | { readonly kind: 'done'; readonly count: number }
  | { readonly kind: 'failed'; readonly why: string };

/** 仕事を 1 つ別のスレッドでする。返すのは記号の数 (写す仕事では新しく書いたファイルの数)。 */
export function runJob(script: string, job: Job, said: (text: string) => void = () => undefined): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(script, { workerData: job });
    worker.on('message', (reply: Reply) => {
      if (reply.kind === 'said') said(reply.text);
      else if (reply.kind === 'done') resolve(reply.count);
      else reject(new Error(reply.why));
    });
    worker.on('error', reject);
    // 答えずに終わったとき (答えたあとなら、もう決まっているので何も起きない)。
    worker.on('exit', () => reject(new Error('途中で止まりました')));
  });
}
