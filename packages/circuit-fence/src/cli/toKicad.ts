import type { CardTable } from 'fence-kit';
import { shiftErrors } from '../core/index.ts';
import { exportSchematic } from '../node/kicadFiles.ts';
import type { ExportJob } from '../node/kicadFiles.ts';
import { reportErrors, reportNotices, reportProblem } from './report.ts';

/** `circuit-fence to-kicad`: フェンスを KiCad の回路図 (`.kicad_sch`) にする (52 の docs/215)。 */

export type KicadJob = ExportJob & { readonly label: string; readonly line: number };

/** 1 枚書き出す。書き出せなかった数を返す。 */
export function toKicad(job: KicadJob, cards: CardTable | undefined): number {
  const { target, problems, errors, notices } = exportSchematic(job, cards);
  if (target === null) {
    for (const { message, isTaken } of problems) reportProblem(isTaken ? `${message} (--out で出力先を分けるか、名前を変えてください)` : `${job.label}: KiCad の回路図にできませんでした`);
    reportErrors(shiftErrors(errors, job.line));
    return Math.max(errors.length, 1);
  }
  console.log(`${job.label} → ${target}`);
  reportNotices(shiftErrors(notices, job.line));
  return 0;
}
