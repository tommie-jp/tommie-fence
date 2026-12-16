/** 例外の種類と、起きた場所。**文面 (`message`) は相手の字を含みうるので落とす** (公開版の記録に使う)。 */
export function whereOf(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  const frames = (error.stack ?? '').split('\n').filter((line) => line.trimStart().startsWith('at ')).slice(0, 3).map((line) => line.trim());
  return [error.name, ...frames].join(' ');
}
