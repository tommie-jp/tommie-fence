import { buildKicadLibrary } from './host/kicadLibrary.ts';

/**
 * 公開版が引く KiCad の公式の記号の置き場を作る入口。束ねると `dist/kicad-library.cjs`。
 *
 *   node dist/kicad-library.cjs <フォルダ>     公式ライブラリ (約 12 MB、版は固定) を gitlab.com から取り、開いて、索引を作る
 *
 * 作ったフォルダを `FENCE_MCP_KICAD` に書いて公開版を起こす (Dockerfile がそうする)。Node 22.13 以降が要る (`node:sqlite`)。
 */
const USAGE = '使い方: node dist/kicad-library.cjs <作るフォルダ>';

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const [out] = args;
  if (out === undefined || args.length !== 1 || out.startsWith('-')) {
    console.error(USAGE);
    return 2;
  }
  try {
    const built = await buildKicadLibrary(out, { said: (message) => console.error(message) });
    console.log(`${built.dir} に KiCad の公式の記号を置きました: ライブラリ ${built.libraries} 冊・記号 ${built.symbols} 個 (描けないので載せなかった物 ${built.skipped} 個)`);
    return 0;
  } catch (error) {
    console.error(`誤り: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

void main().then((code) => {
  process.exitCode = code;
});
