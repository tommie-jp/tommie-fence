import { closeSync, existsSync, lstatSync, openSync, readFileSync, realpathSync, readSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { KICAD_LIMITS, isSafeKicadName } from 'fence-kit';
import type { CardTable, KicadSymbolText } from 'fence-kit';
import { writeOutput } from 'fence-kit/cli';
import { KICAD_LIBRARY_SUFFIX, KICAD_SYMBOL_SUFFIX, findCardDir, writeKicadSymbol } from 'part-card/node';
import { readKicadSchematic, writeKicadSchematic } from '../core/index.ts';
import type { FenceError } from '../core/index.ts';

/**
 * KiCad の回路図 (`.kicad_sch`) とフェンスの間の、ファイルの読み書き (52 の docs/215)。
 * CLI (`from-kicad` `to-kicad`) と VS Code の命令が同じ物を使う。**何も表示しない** — 言うことは返す。
 */

export const SCHEMATIC = '.kicad_sch';
const FENCE = '```';

/** 書かなかった理由。`isTaken` は、同じ名前の物が先にあるとき (出力先を分ければ書ける)。 */
export type Problem = { readonly message: string; readonly isTaken: boolean };

export type FileResult = {
  /** 書いたファイル。書かなかったら null。 */
  readonly target: string | null;
  readonly problems: readonly Problem[];
  readonly errors: readonly FenceError[];
  readonly notices: readonly FenceError[];
};

const refused = (message: string, isTaken = false): FileResult => ({ target: null, problems: [{ message, isTaken }], errors: [], notices: [] });

/** 読む前に断る理由。`/dev/zero` へのリンクのような、終わりの無い物と、大きすぎる物を、字にする前に断る。 */
function unreadable(path: string): string | null {
  const stats = statSync(path);
  if (!stats.isFile()) return '通常のファイルではありません';
  return stats.size > KICAD_LIMITS.bytes * 4 ? '大きすぎます' : null;
}

/** 記号の名前の長さ。ファイルの名前は 255 バイトまでで、拡張子の分を残す。 */
const MOST_NAME = 200;
const isFileName = (name: string): boolean => isSafeKicadName(name) && name.length <= MOST_NAME;

/** その名前の物があるか。切れたリンクも「ある」と見る。 */
const isThere = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

/** 内蔵に無い記号を、描くときに読む置き場 `place` へ写す。写せなかった理由を返す。 */
function writeSymbols(place: string, symbols: Readonly<Record<string, KicadSymbolText>>): readonly Problem[] {
  return Object.entries(symbols).flatMap(([ref, { text }]): readonly Problem[] => {
    const [library = '', name = ''] = ref.split('/');
    if (!isFileName(library) || !isFileName(name)) {
      return [{ message: `記号 ${ref.slice(0, MOST_NAME)} は、ファイルの名前にできないので写しません`, isTaken: false }];
    }
    return writeKicadSymbol(place, { library, files: [{ name, text }] }, false)
      .filter(({ state }) => state === 'kept')
      .map(({ path }) => ({ message: `${path} に、中身の違う同じ名前の記号があるので書きません`, isTaken: true }));
  });
}

/**
 * `.md` を描くときに読まれる記号の置き場。上のフォルダにあるのに隣に作ると、上の部品カードがこのフォルダの文書から見えなくなる。
 * 置き場がリンクでも、リンクのあるフォルダの中を指すなら、その先に書く (読む側と同じ)。
 */
function symbolPlace(directory: string, stop: string | null): string {
  const cards = findCardDir(directory, stop);
  if (cards === null) return join(directory, '.tommie-fence', 'kicad');
  const base = dirname(cards);
  const [real, home] = [realpathSync(base), realpathSync(dirname(base))];
  return join(real.startsWith(`${home}${sep}`) ? real : base, 'kicad');
}

/** 置き場に、同じ名前で中身の違う記号があるか。同じファイルは 1 度だけ読む。 */
function takenIn(place: string): (ref: string, text: string) => boolean {
  const known = new Map<string, string | null>();
  return (ref, text) => {
    const [library = '', name = ''] = ref.split('/');
    if (!isFileName(library) || !isFileName(name)) return false;
    if (!known.has(ref)) {
      const path = join(place, `${library}${KICAD_LIBRARY_SUFFIX}`, `${name}${KICAD_SYMBOL_SUFFIX}`);
      known.set(ref, isThere(path) && unreadable(path) === null ? readFileSync(path, 'utf8') : null);
    }
    const there = known.get(ref) ?? null;
    return there !== null && there !== text;
  };
}

/** `outDir` は書き出すフォルダ (無ければ図面の隣)。`stop` は、記号の置き場を探すときに越えないフォルダ (`findCardDir`)。 */
export type ImportOptions = { readonly outDir?: string | null; readonly stop?: string | null };

/** `.kicad_sch` を 1 枚、フェンスの入った `.md` にする。図が使う記号も置き場へ写す。 */
export function importSchematic(path: string, { outDir = null, stop = null }: ImportOptions = {}): FileResult {
  if (extname(path) !== SCHEMATIC) return refused(`${path}: from-kicad が読むのは ${SCHEMATIC} だけです`);
  const why = unreadable(path);
  if (why !== null) return refused(`${path}: ${why}`);
  const stem = basename(path, SCHEMATIC);
  const title = stem.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
  const directory = outDir ?? dirname(resolve(path));
  const place = symbolPlace(directory, stop);
  const { source, symbols, errors, notices } = readKicadSchematic(readFileSync(path, 'utf8'), { title, isTaken: takenIn(place) });
  if (source === null) return { ...refused(`${stem}: 読めませんでした`), errors, notices };
  const target = join(directory, `${stem}.md`);
  // 既にある `.md` は、読み手が書き足した物かもしれない。
  if (isThere(target)) return { ...refused(`${target} が既にあるので書きません`, true), notices };
  // 記号が先。途中で書けなくなったとき、記号の無い `.md` だけが残らないように。
  const problems = writeSymbols(place, symbols);
  writeFileSync(target, `# ${title}\n\n${FENCE}circuit\n${source}${FENCE}\n`, { flag: 'wx' });
  return { target, problems, errors: [], notices };
}

/** この道具が書いたままの図面の書き出し。KiCad で保存すると `(generator "eeschema")` に替わる。 */
const OURS = /^\(kicad_sch \(version \d+\) \(generator "tommie-fence"\)/;
const HEAD_BYTES = 200;

function headOf(path: string): string {
  const file = openSync(path, 'r');
  try {
    const head = Buffer.alloc(HEAD_BYTES);
    return head.toString('utf8', 0, readSync(file, head, 0, HEAD_BYTES, 0));
  } finally {
    closeSync(file);
  }
}

/** 上書きしない図面か (KiCad で保存したか、別の道具が書いた物)。 */
export const isForeign = (path: string): boolean => existsSync(path) && !OURS.test(headOf(path));

/** 無いときだけ書く。リンク切れのシンボリックリンクも「ある」と見る。 */
function writeNew(path: string, text: string): void {
  try {
    writeFileSync(path, text, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

export type ExportJob = { readonly source: string; readonly stem: string; readonly directory: string };

/** フェンス 1 枚を `.kicad_sch` と `.kicad_pro` にする。誤りとお知らせの行はフェンスの中の行。 */
export function exportSchematic({ source, stem, directory }: ExportJob, cards?: CardTable): FileResult {
  const target = join(directory, `${stem}${SCHEMATIC}`);
  if (isForeign(target)) return refused(`${target} は、KiCad で保存したか、別の道具が書いた図面なので上書きしません`, true);
  const { text, errors, notices } = writeKicadSchematic(source, { project: stem, ...(cards === undefined ? {} : { cards }) });
  if (text === null) return { ...refused(`${stem}: KiCad の回路図にできませんでした`), errors };
  writeOutput(target, text);
  // プロジェクトのファイルは、無いときだけ置く (KiCad の設定が入っているかもしれない)。
  writeNew(join(directory, `${stem}.kicad_pro`), `${JSON.stringify({ meta: { filename: `${stem}.kicad_pro`, version: 3 } }, null, 2)}\n`);
  return { target, problems: [], errors: [], notices };
}
