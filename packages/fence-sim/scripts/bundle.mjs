import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

/**
 * WebAssembly 版の ngspice を回すスレッドの入口を、1 つの `.mjs` に束ねる (fence-sim の CLI と fence-mcp が使う)。
 *
 * `eecircuit-engine` の配布物から、使わない 2 つを落とす (約 20 MB → 8 MB)。
 * - 半導体の工場のモデル (SKY130・GF180・PTM など)。回路図からは使えず、それぞれ別のライセンスを持つ
 * - 2 度入っている同じ WebAssembly の、2 つめ
 * 版は package.json で 1 つに固定してある。形が変わって落とせなくなったら、黙って太らせずに止まる。
 */
const WASM = /"(data:application\/wasm;base64,[A-Za-z0-9+/=]+)"/g;
const MODEL_FILE = /^\/(modelcard\.|sm141064\.)/;

/** `at` から始まる JavaScript の字の終わりの次。 */
function endOfString(text, at) {
  const quote = text[at];
  let end = at + 1;
  while (end < text.length && text[end] !== quote) end += text[end] === '\\' ? 2 : 1;
  return end + 1;
}

export function slimEngine(text) {
  const found = [...text.matchAll(WASM)];
  if (found.length !== 2 || found[0][1] !== found[1][1]) throw new Error('eecircuit-engine: WebAssembly の入り方が変わりました (scripts/bundle.mjs を直します)');
  const shared = text.slice(0, found[0].index) + '__WASM' + text.slice(found[0].index + found[0][0].length, found[1].index)
    + '__WASM' + text.slice(found[1].index + found[1][0].length);

  const call = ', r.FS?.writeFile("';
  let kept = '';
  let at = 0;
  let dropped = 0;
  for (;;) {
    const start = shared.indexOf(call, at);
    if (start === -1) break;
    const nameAt = start + call.length - 1;
    const nameEnd = endOfString(shared, nameAt);
    if (!MODEL_FILE.test(shared.slice(nameAt + 1, nameEnd - 1))) {
      kept += shared.slice(at, nameEnd);
      at = nameEnd;
      continue;
    }
    let end = nameEnd;
    while (shared[end] !== ')') end = shared[end] === '"' ? endOfString(shared, end) : end + 1;
    kept += shared.slice(at, start);
    at = end + 1;
    dropped += 1;
  }
  if (dropped !== 15) throw new Error(`eecircuit-engine: 落とすモデルの数が変わりました (15 のはずが ${dropped}。scripts/bundle.mjs を直します)`);
  return `const __WASM = ${found[0][0]};\n${kept}${shared.slice(at)}`;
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
