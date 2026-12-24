import type { Engine } from '../core/types.ts';
import { processEngine, processVersion } from './process.ts';
import { wasmEngine } from './wasm.ts';

/**
 * 試験だけが使う。環境変数 `FENCE_SIM_TEST_NGSPICE` に版 (`44`) があれば、その版のネイティブ版で試験を回す。
 * 無ければ WebAssembly 版。**頼まれた版が無いときは飛ばさずに落とす** (飛ばすと、別の版で通ったのに気づけない)。
 */
export const wantedNgspice = process.env.FENCE_SIM_TEST_NGSPICE || null;

/** 機械にある ngspice の版 (無ければ null)。頼まれた版と違えば落とす。 */
export async function nativeVersion(): Promise<string | null> {
  const found = await processVersion();
  // 頼むのは大きい方の番号だけ (`44` は 44.2 でもよい)。
  if (wantedNgspice !== null && found?.split('.')[0] !== wantedNgspice) {
    throw new Error(`FENCE_SIM_TEST_NGSPICE は ${wantedNgspice} だが、この機械の ngspice は ${found ?? '見つからない'}`);
  }
  return found;
}

export const testWasm = (): Engine => wasmEngine({ worker: new URL('./wasmWorker.mjs', import.meta.url) });

export async function testEngine(): Promise<Engine> {
  await nativeVersion();
  return wantedNgspice === null ? testWasm() : processEngine();
}
