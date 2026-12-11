// PNG を焼く前に、fontconfig を scripts/fonts.conf に向ける。
//
//   import '../../../scripts/png-fonts.mjs'; // sharp より先に書く
//   import sharp from 'sharp';
//
// なぜ要るか: SVG の字は `sans-serif` の系統で書いてあり、字形は焼く機械の fontconfig が
// 決める。Linux の既定では DejaVu Sans になり、コミットしてある PNG (Noto Sans CJK JP) と
// 英数字が全部変わる。fonts.conf の頭の注を参照。
//
// ESM は import を書いた順に評価するので、sharp を読む前にここで環境変数を置ける。
// FONTCONFIG_FILE が既に置かれていれば、それを尊重して触らない。

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** このリポジトリの fontconfig の設定ファイル。 */
export const FONTS_CONF = fileURLToPath(new URL('./fonts.conf', import.meta.url));

/** PNG の字に使いたいフォント。fonts.conf の prefer と同じ名前。 */
export const WANT_FAMILY = 'Noto Sans CJK JP';

/** fc-match で sans-serif が何に当たるかを返す。fc-match が無ければ null。 */
export function matchSansSerif(env = process.env) {
  try {
    return execFileSync('fc-match', ['sans-serif'], { env, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

if (!existsSync(FONTS_CONF)) throw new Error(`${FONTS_CONF} がありません`);

if (process.env.FONTCONFIG_FILE) {
  console.warn(`FONTCONFIG_FILE=${process.env.FONTCONFIG_FILE} を使います (${FONTS_CONF} ではなく)`);
} else {
  process.env.FONTCONFIG_FILE = FONTS_CONF;
}

const matched = matchSansSerif();
if (matched === null) {
  console.warn('fc-match が無いので、PNG の字が何で焼かれるか確かめられません');
} else if (!matched.includes(WANT_FAMILY)) {
  console.warn(
    `sans-serif が ${WANT_FAMILY} ではなく「${matched}」に当たります。` +
      'PNG の英数字がコミット済みの図と変わります (Debian / Ubuntu: apt install fonts-noto-cjk)',
  );
}
