import { lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { KICAD_LIBRARY_LIMIT, KICAD_LIMITS, extractKicadSymbol, isSafeKicadName, kicadParentOf } from 'fence-kit';
import { KICAD_LIBRARY_SUFFIX, KICAD_SYMBOL_SUFFIX } from './kicadDir.ts';

/**
 * KiCad のライブラリから、使う記号 (と `extends` の親) だけを手元へ逐語で写す (52 の docs/197 の段 B1・B4)。
 *
 * 写し元は 2 つの形を読む: 1 記号 1 ファイルのディレクトリ (`Timer.kicad_symdir/`。KiCad 10 のリポジトリ) と、
 * 全部を 1 つに持つファイル (`Timer.kicad_sym`。KiCad 9 までと、KiCad 10 の配布版、他社・個人のライブラリ)。
 */

export type KicadFile = { readonly name: string; readonly text: string };
export type KicadTaken =
  | { readonly ok: true; readonly library: string; readonly name: string; readonly files: readonly KicadFile[]; readonly source: string }
  | { readonly ok: false; readonly error: string };

const MAX_PARENTS = 4;
const isDir = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** KiCad が使う環境変数 (版ごと)。新しい版を先に。 */
const ENV_NAMES = ['KICAD_SYMBOL_DIR', 'KICAD10_SYMBOL_DIR', 'KICAD9_SYMBOL_DIR', 'KICAD8_SYMBOL_DIR', 'KICAD7_SYMBOL_DIR', 'KICAD6_SYMBOL_DIR'];
const SHARED_DIRS = [
  '/usr/share/kicad/symbols', '/usr/local/share/kicad/symbols',
  '/Applications/KiCad/KiCad.app/Contents/SharedSupport/symbols',
];

/** 下のディレクトリの名前。読めなければ空 (権限の無いドライブで止まらない)。 */
const childrenOf = (dir: string): readonly string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

/** Windows に入れた KiCad の記号の置き場 (WSL からは `/mnt/<ドライブ>`)。新しい版を先に。 */
function windowsDirs(): readonly string[] {
  const drives = process.platform === 'win32' ? ['C:\\', 'D:\\'] : childrenOf('/mnt').filter((name) => /^[a-z]$/.test(name)).map((name) => `/mnt/${name}`);
  return drives.flatMap((drive) => {
    const root = join(drive, 'Program Files', 'KiCad');
    return childrenOf(root).filter((name) => /^\d/.test(name))
      .map((version) => ({ version: Number.parseFloat(version), dir: join(root, version, 'share', 'kicad', 'symbols') }));
  }).sort((a, b) => b.version - a.version).map((found) => found.dir);
}

/** 写し元を書かなかったときに探す、入れてある KiCad の記号の置き場。 */
export function installedKicadDirs(env: Readonly<Record<string, string | undefined>> = process.env): readonly string[] {
  const named = ENV_NAMES.flatMap((name) => (env[name] === undefined || env[name] === '' ? [] : [env[name]]));
  return [...new Set([...named, ...SHARED_DIRS, ...windowsDirs()])].filter(isDir);
}

const fail = (error: string): KicadTaken => ({ ok: false, error });

/** 1 記号 1 ファイルのディレクトリから、記号と親を取る。 */
function takeFromFolder(folder: string, library: string, name: string): KicadTaken {
  const files: KicadFile[] = [];
  let wanted: string | undefined = name;
  while (wanted !== undefined) {
    if (!isSafeKicadName(wanted)) return fail(`記号の名前 ${JSON.stringify(wanted)} は使えません (英数字と _ . + - # だけ)`);
    if (files.length > MAX_PARENTS || files.some((file) => file.name === wanted)) return fail(`${name} の extends が深すぎるか、輪になっています`);
    const path = join(folder, `${wanted}${KICAD_SYMBOL_SUFFIX}`);
    if (!isFile(path)) return fail(files.length === 0 ? `${library} に記号 ${wanted} がありません` : `${name} の親 ${wanted} がありません`);
    if (statSync(path).size > KICAD_LIMITS.bytes) return fail(`記号 ${wanted} が大きすぎます (${KICAD_LIMITS.bytes / 1_000_000} MB まで)`);
    const text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    files.push({ name: wanted, text });
    wanted = kicadParentOf(text);
  }
  return { ok: true, library, name, files, source: folder };
}

/** 全部を 1 つに持つファイルから、記号と親を取る。 */
function takeFromFile(path: string, library: string, name: string): KicadTaken {
  if (statSync(path).size > KICAD_LIBRARY_LIMIT) return fail(`${path} が大きすぎます (${KICAD_LIBRARY_LIMIT / 1_000_000} MB まで)`);
  const cut = extractKicadSymbol(readFileSync(path, 'utf8'), name);
  return cut.ok ? { ok: true, library, name, files: cut.files, source: path } : fail(`${library}: ${cut.error}`);
}

/**
 * 写し元から記号を取る。`from` は置き場のディレクトリ・ライブラリのファイル・`*.kicad_symdir` のどれか。
 * `ref` は `ライブラリ/記号`。`from` が 1 つのライブラリなら、記号の名前だけでもよい。
 */
export function takeKicadSymbol(ref: string, from: readonly string[]): KicadTaken {
  const parts = ref.split('/');
  if (parts.length > 2 || parts.some((part) => !isSafeKicadName(part))) return fail(`${ref}: 記号は「ライブラリ/記号」で書きます (Timer/NE555P。英数字と _ . + - # だけ)`);
  const name = parts.at(-1) ?? '';
  const library = parts.length === 2 ? parts[0] ?? '' : null;
  let last: string | null = null;
  for (const place of from) {
    const single = isFile(place) ? basename(place, KICAD_SYMBOL_SUFFIX) : place.endsWith(KICAD_LIBRARY_SUFFIX) ? basename(place, KICAD_LIBRARY_SUFFIX) : null;
    if (single !== null) {
      if (!isSafeKicadName(single)) return fail(`${place}: ライブラリの名前に使えない字があります (英数字と _ . + - # だけ)`);
      if (library !== null && library !== single) {
        last = `${place} はライブラリ ${single} です (${ref} ではなく ${single}/${name} と書きます)`;
        continue;
      }
      return isFile(place) ? takeFromFile(place, single, name) : takeFromFolder(place, single, name);
    }
    if (library === null) return fail(`${ref}: ライブラリの名前も書きます (Timer/NE555P)`);
    const folder = join(place, `${library}${KICAD_LIBRARY_SUFFIX}`);
    const file = join(place, `${library}${KICAD_SYMBOL_SUFFIX}`);
    if (isDir(folder)) return takeFromFolder(folder, library, name);
    if (isFile(file)) return takeFromFile(file, library, name);
    last = `ライブラリ ${library} が ${place} にありません`;
  }
  return fail(last ?? 'KiCad の記号の置き場が見つかりません。--from <symbols のディレクトリか .kicad_sym> で指します');
}

/** 置き場に添える、出どころとライセンスの注意。写しをコミットする人のため。 */
const NOTICE = `# KiCad の記号の写し

ここの \`*.kicad_sym\` は、\`part-card vendor-kicad\` が KiCad のライブラリから写した物です (改行のほかは 1 字も変えていません)。

- KiCad の公式ライブラリ (<https://gitlab.com/kicad/libraries/kicad-symbols>) の記号は CC-BY-SA 4.0 (KiCad の例外つき) です。
  この置き場ごと配る (公開リポジトリに入れるなど) ときは、同じライセンスと出どころの表示が要ります。描いた図には及びません
- 公式でないライブラリ (部品メーカー・個人) の記号は、その配布元のライセンスに従います
`;

export type KicadWritten = { readonly path: string; readonly state: 'new' | 'same' | 'changed' | 'kept' };

/** 取った記号を `dir` (`.tommie-fence/kicad`) に書く。中身の違う写しが既にあれば、`force` のときだけ上書きする。 */
export function writeKicadSymbol(dir: string, taken: Pick<Extract<KicadTaken, { ok: true }>, 'library' | 'files'>, force: boolean): readonly KicadWritten[] {
  const folder = join(dir, `${taken.library}${KICAD_LIBRARY_SUFFIX}`);
  // 置き場の途中 (`.tommie-fence`・`kicad`・ライブラリ) と書くファイルがリンクなら、外へ書き出さない。**作る前に見る。**
  // 切れたリンクは「無い」に見えて、書くとリンク先に作ってしまうので、辿らずに (`lstat`) 見る。
  const notice = join(dir, 'NOTICE.md');
  const targets = taken.files.map((file) => join(folder, `${file.name}${KICAD_SYMBOL_SUFFIX}`));
  for (const path of [dirname(dir), dir, folder, notice, ...targets]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true) throw new Error(`${path} はリンクなので書きません`);
  }
  mkdirSync(folder, { recursive: true });
  const plan = taken.files.map((file) => {
    const path = join(folder, `${file.name}${KICAD_SYMBOL_SUFFIX}`);
    if (!isFile(path)) return { path, text: file.text, state: 'new' as const };
    if (readFileSync(path, 'utf8') === file.text) return { path, text: file.text, state: 'same' as const };
    return { path, text: file.text, state: force ? 'changed' as const : 'kept' as const };
  });
  // 親と子で版が混ざらないよう、1 つでも食い違えば何も書かない。
  if (plan.every((one) => one.state !== 'kept')) {
    for (const one of plan) if (one.state !== 'same') writeFileSync(one.path, one.text, { flag: one.state === 'new' ? 'wx' : 'w' });
    if (!isFile(notice)) writeFileSync(notice, NOTICE, { flag: 'wx' });
  }
  return plan.map(({ path, state }) => ({ path, state }));
}
