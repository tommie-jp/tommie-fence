import { DESKTOP_CASES } from './cases.ts';
import { drawsFromIndex, insertsKicadSymbol } from './kicad.ts';
import { convertsSchematics } from './kicadFiles.ts';
import { runCases } from './runner.ts';

/** `@vscode/test-electron` が読む入口 (`extensionTestsPath`)。 */
export const run = (): Promise<void> => runCases([...DESKTOP_CASES, insertsKicadSymbol, convertsSchematics, drawsFromIndex]);
