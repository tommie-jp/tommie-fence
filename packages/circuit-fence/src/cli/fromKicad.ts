import { mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { SCHEMATIC, importSchematic } from '../node/kicadFiles.ts';
import { USAGE } from './args.ts';
import { reportErrors, reportNotices, reportProblem } from './report.ts';

/** `circuit-fence from-kicad`: KiCad の回路図 (`.kicad_sch`) を、フェンスの入った `.md` にする (52 の docs/215)。 */

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 1 枚を写す。だめだった数を返す。 */
function convertOne(path: string, outDir: string | null): number {
  const { target, problems, errors, notices } = importSchematic(path, { outDir });
  reportNotices(notices);
  for (const { message, isTaken } of problems) reportProblem(`${message}${isTaken ? ' (--out で出力先を分けてください)' : ''}`);
  reportErrors(errors);
  if (target !== null) console.log(`${basename(path, SCHEMATIC)} → ${target}`);
  return Math.max(errors.length, problems.length);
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
