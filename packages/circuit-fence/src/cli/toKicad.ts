import { closeSync, existsSync, openSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CardTable } from 'fence-kit';
import { writeOutput } from 'fence-kit/cli';
import { shiftErrors, writeKicadSchematic } from '../core/index.ts';
import { reportErrors, reportNotices, reportProblem } from './report.ts';

/** `circuit-fence to-kicad`: フェンスを KiCad の回路図 (`.kicad_sch`) にする (52 の docs/215)。 */

/** このコマンドが書いたままの図面の書き出し。KiCad で保存すると `(generator "eeschema")` に替わる。 */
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

/** 無いときだけ書く。リンク切れのシンボリックリンクも「ある」と見る。 */
function writeNew(path: string, text: string): void {
  try {
    writeFileSync(path, text, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

export type KicadJob = { readonly source: string; readonly stem: string; readonly directory: string; readonly label: string; readonly line: number };

/** 1 枚書き出す。書き出せなかった数を返す。 */
export function toKicad(job: KicadJob, cards: CardTable | undefined): number {
  const path = join(job.directory, `${job.stem}.kicad_sch`);
  if (existsSync(path) && !OURS.test(headOf(path))) {
    reportProblem(`${path} は、KiCad で保存したか、別の道具が書いた図面なので上書きしません (--out で出力先を分けるか、名前を変えてください)`);
    return 1;
  }
  const { text, errors, notices } = writeKicadSchematic(job.source, { project: job.stem, ...(cards === undefined ? {} : { cards }) });
  if (text === null) {
    reportProblem(`${job.label}: KiCad の回路図にできませんでした`);
    reportErrors(shiftErrors(errors, job.line));
    return Math.max(errors.length, 1);
  }
  writeOutput(path, text);
  // プロジェクトのファイルは、無いときだけ置く (KiCad の設定が入っているかもしれない)。
  const project = join(job.directory, `${job.stem}.kicad_pro`);
  writeNew(project, `${JSON.stringify({ meta: { filename: `${job.stem}.kicad_pro`, version: 3 } }, null, 2)}\n`);
  console.log(`${job.label} → ${path}`);
  reportNotices(shiftErrors(notices, job.line));
  return 0;
}
