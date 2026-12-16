import { STYLE } from './style.ts';

/**
 * 画面の HTML。**1 つのファイルで完結する** — 外の物 (スクリプト・フォント・画像) を 1 つも読まない
 * (宿主は外からの読み込みを全部止める)。スクリプトは束ねた物をそのまま埋める。
 */
export function pageOf(script: string): string {
  // 埋めたスクリプトの中の `</script` で、枠が途中で閉じないようにする。
  const safe = script.replace(/<\/(script)/gi, '<\\/$1');
  return [
    '<!doctype html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>tommie-fence</title>',
    `<style>${STYLE.trim()}</style>`,
    '</head>',
    '<body>',
    '<main id="app"></main>',
    `<script>${safe}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
