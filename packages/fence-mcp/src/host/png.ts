import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Drawers } from '../core/render.ts';
import { VERSION } from '../core/version.ts';

/**
 * SVG を PNG に焼く (sharp)。**ここだけが sharp を知っている。**
 *
 * resvg とも比べた (段階 0)。どちらも TeX の字 (Ω・µ・添字) まで正しく出たが、sharp は 1 枚 0.04〜0.15 秒、
 * resvg は毎回フォントを読み直して約 1 秒かかった。sharp はリポジトリの図を焼いている道具でもあるので、
 * 同じ見た目になる sharp にした。
 *
 * 字形は fontconfig が決める。sharp を読む**前に** `FONTCONFIG_FILE` を、ここで書き出す設定に向ける:
 *
 * - circuit の字は TeX のフォント (`cmr10` など)。node-tikzjax に同梱の TTF の置き場を足す
 * - `sans-serif` の系統は Noto Sans CJK JP に寄せる (`scripts/fonts.conf` と同じ。無ければ既定の字に落ちる)
 *
 * macOS の描画は既定では fontconfig を見ないので、見るほうへ切り替える (`PANGOCAIRO_BACKEND`)。
 * **Windows は、ここで決めても間に合わない** (起動のときの環境変数しか見ない)。デスクトップ拡張は manifest.json で渡す
 * (`mcpb/fonts.conf`)。TeX のフォントが見つからないと、回路図の記号が化ける (Ω が ¬ になる)。
 *
 * `FONTCONFIG_FILE` が既に置かれていれば、それを尊重して触らない (`scripts/png-fonts.mjs` と同じ)。
 */

export type PngBaker = Drawers['png'];

/** SVG の px と sharp の density の比。density 72 で SVG の 1px が 1px になる。 */
const BASE_DENSITY = 72;

/** node-tikzjax に同梱の TeX のフォント (BaKoMa の TTF) のフォルダ。見つからなければ null。 */
function texFontDir(): string | null {
  try {
    // 束ねた後 (CommonJS) は require がある。試験 (ESM) では import.meta.url から作る。
    const resolve = typeof require === 'function' ? require.resolve : createRequire(import.meta.url).resolve;
    return join(dirname(resolve('node-tikzjax/package.json')), 'css', 'bakoma', 'ttf');
  } catch {
    return null;
  }
}

const escapeXml = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** fontconfig の設定。システムの設定はそのまま読み、足りない置き場と字の寄せ方だけを足す。 */
export function fontsConf(fontDirs: readonly string[], cacheDir: string): string {
  const prefer = (family: string): string =>
    `  <alias binding="strong"><family>${family}</family><prefer><family>Noto Sans CJK JP</family></prefer></alias>`;
  return [
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "fonts.dtd">',
    '<fontconfig>',
    '  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>',
    ...fontDirs.map((dir) => `  <dir>${escapeXml(dir)}</dir>`),
    `  <cachedir>${escapeXml(cacheDir)}</cachedir>`,
    prefer('sans-serif'),
    prefer('system-ui'),
    prefer('ui-sans-serif'),
    '</fontconfig>',
    '',
  ].join('\n');
}

/**
 * システムのフォントの置き場。`/etc/fonts/fonts.conf` の無い OS (macOS・Windows) では、
 * 設定を差し替えると既定の置き場も消えるので、ここで並べ直す。無いフォルダは fontconfig が読み飛ばす。
 */
function systemFontDirs(): string[] {
  const home = homedir();
  if (process.platform === 'darwin') return ['/System/Library/Fonts', '/Library/Fonts', join(home, 'Library/Fonts')];
  if (process.platform === 'win32') return [join(process.env['WINDIR'] ?? 'C:\\Windows', 'Fonts')];
  return ['/usr/share/fonts', '/usr/local/share/fonts', join(home, '.fonts'), join(home, '.local/share/fonts')];
}

/** fontconfig を、TeX のフォントが見える設定に向ける。書けなければ何もしない (字が既定に落ちるだけ)。 */
export function prepareFonts(env: NodeJS.ProcessEnv = process.env): void {
  if (env['FONTCONFIG_FILE']) return;
  try {
    const home = join(tmpdir(), `tommie-fence-mcp-${VERSION}-${process.getuid?.() ?? 'user'}`);
    mkdirSync(join(home, 'cache'), { recursive: true });
    const tex = texFontDir();
    const path = join(home, 'fonts.conf');
    writeFileSync(path, fontsConf([...systemFontDirs(), ...(tex === null ? [] : [tex])], join(home, 'cache')));
    env['FONTCONFIG_FILE'] = path;
    if (process.platform === 'darwin') env['PANGOCAIRO_BACKEND'] ??= 'fontconfig';
  } catch {
    // 一時フォルダに書けない環境。PNG は焼けるので止めない。
  }
}

type Sharp = (typeof import('sharp'))['default'];
let loading: Promise<Sharp> | null = null;

function sharpOf(): Promise<Sharp> {
  loading ??= (async () => {
    prepareFonts();
    // CommonJS 実装なので、束ね方によって既定の書き出しが 1 段深くなる (node-tikzjax と同じ)。
    const namespace = (await import('sharp')) as unknown as { readonly default: Sharp | { readonly default: Sharp } };
    return typeof namespace.default === 'function' ? namespace.default : namespace.default.default;
  })().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** SVG を PNG に焼く。地は白で埋める (透けたままだと、暗い画面で黒い字が読めない)。 */
export const bakePng: PngBaker = async (svg, { scale, maxSide }) => {
  const sharp = await sharpOf();
  const input = Buffer.from(svg);
  const natural = await sharp(input, { density: BASE_DENSITY }).metadata();
  const longest = Math.max(natural.width ?? 0, natural.height ?? 0);
  // 大きく焼いてから縮めるのではなく、初めから収まる倍率で焼く (字の縁がきれいに出る)。
  const fitted = longest > 0 ? Math.min(scale, maxSide / longest) : scale;
  const { data, info } = await sharp(input, { density: BASE_DENSITY * fitted })
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};
