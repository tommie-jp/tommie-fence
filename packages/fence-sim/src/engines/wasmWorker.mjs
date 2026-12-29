import { parentPort } from 'node:worker_threads';
import { Simulation } from 'eecircuit-engine';

/**
 * WebAssembly 版の ngspice を回すスレッド。1 つ頼まれたら 1 つ返す。
 *
 * 計算は途中で止められないので、時間の見張りは頼んだ側 (`wasm.ts`) が持ち、スレッドごと止める。
 * 致命的なエラーのあとの `Simulation` は二度と使えない。`dead` で知らせ、頼んだ側にスレッドを捨ててもらう。
 * 結果は `{real, img}` の並びで来る。すぐ `Float64Array` に写し、写さずに渡す (移す)。
 */
if (parentPort === null) throw new Error('スレッドとして起こしてください');
const port = parentPort;
const simulation = new Simulation();
const ready = simulation.start();

// 命令の並びは `runSim()` のたびに作り直されるので、作った直後に差し込む。形が変わったら、黙って別の表を返さずに止まる。
let wantedPlot;
if (typeof simulation.updateCommandList !== 'function') throw new Error('eecircuit-engine: 命令の並べ方が変わりました (wasmWorker.mjs を直します)');
const updateCommandList = simulation.updateCommandList.bind(simulation);
simulation.updateCommandList = () => {
  updateCommandList();
  if (wantedPlot === undefined) return;
  simulation.commandList = simulation.commandList.flatMap((command) => (command.startsWith('write ') ? [`setplot ${wantedPlot}`, command] : [command]));
};

const versionOf = (text) => /ngspice-(\d+(?:\.\d+)?)/.exec(text)?.[1] ?? 'unknown';

function vectorOf({ name, values }, complex) {
  if (!complex) return { name: name.toLowerCase(), real: Float64Array.from(values), imag: null };
  return {
    name: name.toLowerCase(),
    real: Float64Array.from(values, (value) => value.real),
    imag: Float64Array.from(values, (value) => value.img),
  };
}

async function run(deck, maxValues, plot) {
  await ready;
  if (deck === null) return { ok: true, version: versionOf(simulation.getInitInfo()), vectors: [], log: '' };
  simulation.setNetList(deck);
  // 書き出されるのは最後の表だけなので、ほかの表が欲しいときは選んでから書く (`.noise` のときに本体がしているのと同じ手)。
  wantedPlot = plot;
  const result = await simulation.runSim();
  const log = simulation.getError().join('\n').slice(0, 4000);
  const count = result.data.reduce((sum, { values }) => sum + values.length, 0) * (result.dataType === 'complex' ? 2 : 1);
  // 素子の中の節点の分だけ、見積もりより多くなる。写す前に断る。
  if (count > maxValues * 1.1) return { ok: false, large: true, version: '', vectors: [], log: '' };
  const vectors = result.data.map((row) => vectorOf(row, result.dataType === 'complex'));
  return { ok: true, version: versionOf(simulation.getInitInfo()), vectors, log };
}

port.on('message', ({ id, deck, maxValues, plot }) => {
  run(deck, maxValues, plot).then(
    (result) => port.postMessage({ id, ...result }, result.vectors.flatMap(({ real, imag }) => [real.buffer, ...(imag === null ? [] : [imag.buffer])])),
    (error) => port.postMessage({ id, ok: false, dead: !simulation.isInitialized(), version: '', vectors: [], log: String(error instanceof Error ? error.message : error).slice(0, 4000) }),
  );
});
