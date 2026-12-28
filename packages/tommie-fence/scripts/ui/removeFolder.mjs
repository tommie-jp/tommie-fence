import { rmSync } from 'node:fs';

/**
 * 一時フォルダを消す。**Windows は、止めた直後の VS Code がファイルを少しのあいだ掴んでいる**ので、
 * 間を置いてやり直す (`rmSync` の `maxRetries` は、その EPERM ではやり直さなかった)。
 * 消せなくても試験の結果は変えず、残った場所を言う。
 */
export async function removeFolder(path) {
  for (let left = 30; ; left -= 1) {
    try {
      rmSync(path, { recursive: true, force: true });
      return;
    } catch (error) {
      if (left === 0) {
        console.error(`一時フォルダを消せませんでした: ${path} (${error.message})`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}
