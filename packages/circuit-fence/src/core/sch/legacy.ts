/** KiCad 5 までの回路図 (`.sch`) は S 式でない。読めない字として断る前に、どうすれば読めるかを言う。 */
export const oldSheetProblem = (text: string): string | null => (/^\s*EESchema Schematic File/i.test(text)
  ? 'KiCad 5 までの回路図 (.sch) は読めません。KiCad 6 以降で開いて保存し直すと .kicad_sch になります' : null);
