import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { KICAD_LIMITS, isSafeKicadName } from 'fence-kit';
import type { KicadSymbolText } from 'fence-kit';
import { writeKicadSymbol } from 'part-card/node';
import { readKicadSchematic } from '../core/index.ts';
import { USAGE } from './args.ts';
import { reportErrors, reportNotices, reportProblem } from './report.ts';

/** `circuit-fence from-kicad`: KiCad の回路図 (`.kicad_sch`) を、フェンスの入った `.md` にする (52 の docs/215)。 */

const SCHEMATIC = '.kicad_sch';
const FENCE = '```';

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 内蔵に無い記号を、描くときに読む置き場へ写す。書けなかった数を返す。 */
function writeSymbols(directory: string, symbols: Readonly<Record<string, KicadSymbolText>>): number {
  const place = join(directory, '.tommie-fence', 'kicad');
  return Object.entries(symbols).filter(([ref, { text }]) => {
    const [library = '', name = ''] = ref.split('/');
    if (!isSafeKicadName(library) || !isSafeKicadName(name)) {
      reportProblem(`記号 ${ref} は、ファイルの名前にできないので写しません`);
      return true;
    }
    const written = writeKicadSymbol(place, { library, files: [{ name, text }] }, false);
    const kept = written.filter(({ state }) => state === 'kept');
    for (const { path } of kept) reportProblem(`${path} に、中身の違う同じ名前の記号があるので書きません (--out で出力先を分けてください)`);
    return kept.length > 0;
  }).length;
}

/** 1 枚を写す。だめだった数を返す。 */
function convertOne(path: string, outDir: string | null): number {
  if (extname(path) !== SCHEMATIC) {
    reportProblem(`${path}: from-kicad が読むのは ${SCHEMATIC} だけです`);
    return 1;
  }
  // 大きすぎるファイルは、字にする前に断る。
  if (statSync(path).size > KICAD_LIMITS.bytes * 4) {
    reportProblem(`${path}: 大きすぎます`);
    return 1;
  }
  const stem = basename(path, SCHEMATIC);
  const title = stem.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');
  const directory = outDir ?? dirname(resolve(path));
  const { source, symbols, errors, notices } = readKicadSchematic(readFileSync(path, 'utf8'), { title });
  reportNotices(notices);
  if (source === null) {
    reportProblem(`${stem}: 読めませんでした`);
    reportErrors(errors);
    return Math.max(errors.length, 1);
  }
  const target = join(directory, `${stem}.md`);
  // 既にある `.md` は、読み手が書き足した物かもしれない。
  if (existsSync(target)) {
    reportProblem(`${target} が既にあるので書きません (--out で出力先を分けてください)`);
    return 1;
  }
  // 記号が先。途中で書けなくなったとき、記号の無い `.md` だけが残らないように。
  const failed = writeSymbols(directory, symbols);
  writeFileSync(target, `# ${title}\n\n${FENCE}circuit\n${source}${FENCE}\n`, { flag: 'wx' });
  console.log(`${stem} → ${target}`);
  return failed;
}

export function fromKicad(argv: readonly string[]): number {
  try {
    const { values, positionals } = parseArgs({ args: [...argv], allowPositionals: true, options: { out: { type: 'string' } } });
    if (positionals.length === 0) {
      reportProblem(`読む ${SCHEMATIC} を指定します\n\n${USAGE}`);
      return 2;
    }
    const outDir = values.out === undefined ? null : resolve(values.out);
    if (outDir !== null) mkdirSync(outDir, { recursive: true });
    return positionals.reduce((failed, path) => failed + convertOne(path, outDir), 0) === 0 ? 0 : 1;
  } catch (error) {
    reportProblem(`ファイルを扱えませんでした: ${reason(error)}`);
    return 2;
  }
}
