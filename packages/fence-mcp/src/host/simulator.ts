import { join } from 'node:path';
import { engineOf, simulate } from 'fence-sim/node';
import type { Engine, EngineChoice, EngineId } from 'fence-sim/node';
import type { Simulator } from '../core/simulate.ts';

/**
 * 回路図を回す口。**計算は同時に 1 本だけ** — 1 本が CPU を 1 つ使い切るので、重ねても速くならず、ほかの道具を遅くするだけ。
 *
 * 1 本の時間は fence-sim の上限で切れる (待っている間の時間は数えない)。待ちが長くなりすぎる前に断る。
 */
export type SimulatorOptions = {
  readonly choice: EngineChoice;
  /** WebAssembly 版を回すスレッドの入口 (束の隣の `sim-worker.mjs`)。 */
  readonly worker: string;
  /** 機械の ngspice が使えるメモリ (KB)。省けばエンジンの既定。 */
  readonly memoryKb?: number | undefined;
  /** 受ける数の上限 (計算中の 1 本を含む)。 */
  readonly maxPending?: number;
};

const MAX_PENDING = 4;

/** `close` は、回している分が終わるのを待ってから、抱えているスレッドを放す。 */
export type ClosableSimulator = Simulator & { readonly close: () => Promise<void> };

export function createSimulator({ choice, worker, memoryKb, maxPending = MAX_PENDING }: SimulatorOptions): ClosableSimulator {
  // ngspice を探すのは、初めて頼まれたとき (道具を並べるだけの相手のために、外のプログラムを起こさない)。
  let engine: Promise<Engine> | null = null;
  const wanted = { worker, ...(memoryKb === undefined ? {} : { memoryKb }) };
  let last: Promise<unknown> = Promise.resolve();
  let pending = 0;
  const run: Simulator = async (request) => {
    if (pending >= maxPending) return 'busy';
    pending += 1;
    engine ??= engineOf(choice, wanted);
    const chosen = engine;
    const turn = last.then(async () => simulate(request, await chosen));
    last = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      pending -= 1;
    }
  };
  const id = async (): Promise<EngineId | null> => {
    engine ??= engineOf(choice, wanted);
    const { name, version } = await engine;
    const known = await version();
    return known === null ? null : { name, version: known };
  };
  const close = async (): Promise<void> => {
    await last;
    await (await engine)?.dispose();
  };
  return Object.assign(run, { close, engine: id });
}

/** 入口の隣に置いた束で回す口。`off` (null) なら渡さない。 */
export const simulatorNear = (here: string, choice: EngineChoice | null, memoryKb?: number): { readonly simulator?: ClosableSimulator } =>
  (choice === null ? {} : { simulator: createSimulator({ choice, worker: join(here, 'sim-worker.mjs'), memoryKb }) });
