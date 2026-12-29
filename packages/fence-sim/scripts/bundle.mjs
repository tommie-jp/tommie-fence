import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

/**
 * WebAssembly 版の ngspice を回すスレッドの入口を、1 つの `.mjs` に束ねる (fence-sim の CLI と fence-mcp が使う)。
 *
 * `eecircuit-engine` の配布物から、使わない 2 つを落とす (約 24 MB → 10 MB)。
 * - 半導体の工場のモデル (SKY130・GF180・ASAP7・PTM など) の字。回路図からは使えず、それぞれ別のライセンスを持つ。
 *   字を空にするだけで、読み込む側のコードは残す (使われるのは、その名前を `.include` で頼まれたときだけ)
 * - 2 度入っている同じ WebAssembly の、2 つめ
 * 版は package.json で 1 つに固定してある。形が変わって落とせなくなったら、黙って太らせずに止まる。
 */
const WASM = /"(data:application\/wasm;base64,[A-Za-z0-9+/=]+)"/g;
/** モデルの字。`*` の注釈で始まる、長い字。本体の始めの設定 (`* Standard ngspice init file`) は短いので残る。 */
const MODEL_TEXT = /"(?:\\n)*\*(?:[^"\\\n]|\\.){200,}"/g;
const MODEL_COUNT = 44;

export function slimEngine(text) {
  const found = [...text.matchAll(WASM)];
  if (found.length !== 2 || found[0][1] !== found[1][1]) throw new Error('eecircuit-engine: WebAssembly の入り方が変わりました (scripts/bundle.mjs を直します)');
  const shared = text.slice(0, found[0].index) + '__WASM' + text.slice(found[0].index + found[0][0].length, found[1].index)
    + '__WASM' + text.slice(found[1].index + found[1][0].length);

  let dropped = 0;
  const kept = shared.replace(MODEL_TEXT, () => {
    dropped += 1;
    return '""';
  });
  if (dropped !== MODEL_COUNT) throw new Error(`eecircuit-engine: 落とすモデルの数が変わりました (${MODEL_COUNT} のはずが ${dropped}。scripts/bundle.mjs を直します)`);
  return `const __WASM = ${found[0][0]};\n${kept}`;
}

export async function bundleSimWorker(outfile, { minify = false } = {}) {
  await esbuild.build({
    entryPoints: [fileURLToPath(new URL('../src/engines/wasmWorker.mjs', import.meta.url))],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    minify,
    logLevel: 'warning',
    plugins: [{
      name: 'slim-engine',
      setup(build) {
        build.onLoad({ filter: /eecircuit-engine\.mjs$/ }, ({ path }) => ({ contents: slimEngine(readFileSync(path, 'utf8')), loader: 'js' }));
      },
    }],
  });
}
