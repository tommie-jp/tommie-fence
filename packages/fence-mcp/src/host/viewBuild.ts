import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { pageOf } from '../view/page.ts';

/**
 * 画面 (`src/view/main.ts`) をブラウザー向けに束ねて、1 つの HTML にする。**束ねるときと試験だけが呼ぶ**
 * (esbuild は開発のときの道具で、動かす側の束には入らない)。
 */
export async function buildView(options: { readonly minify: boolean } = { minify: true }): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../view/main.ts', import.meta.url))],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: options.minify,
    write: false,
    logLevel: 'warning',
  });
  const [file] = result.outputFiles;
  if (file === undefined) throw new Error('画面を束ねられませんでした');
  return pageOf(file.text);
}
