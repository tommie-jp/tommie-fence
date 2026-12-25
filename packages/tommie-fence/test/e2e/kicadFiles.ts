import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { Case } from './runner.ts';
import { expectThat, until } from './runner.ts';

/** 命令「KiCad の回路図を取り込む」「KiCad の回路図に書き出す」(52 の docs/215 の段 7)。窓は出さず、場所を `Uri` で渡す。 */
const PINS = '(symbol "E2E2_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "E2ETOP") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "E2ELOW") (number "2")))';
const SHEET = `(kicad_sch (version 20250114) (generator "eeschema") (lib_symbols (symbol "My:E2E2" (property "Reference" "U" (at 0 0 0)) ${PINS}))
  (symbol (lib_id "My:E2E2") (at 10.16 20.32 0) (unit 1) (property "Reference" "U1" (at 0 0 0)) (property "Value" "E2E2" (at 0 0 0))))`;

export const convertsSchematics: Case = {
  name: 'imports a KiCad schematic as a figure and exports it again',
  run: async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder === undefined) throw new Error('examples/ を開いて立てていません');
    const home = join(folder.uri.fsPath, 'e2e-kicad-files');
    const at = (name: string): string => join(home, name);
    try {
      mkdirSync(home);
      writeFileSync(at('amp.kicad_sch'), SHEET);
      await vscode.commands.executeCommand('tommie-fence.importKicadSchematic', vscode.Uri.file(at('amp.kicad_sch')));
      const document = vscode.window.activeTextEditor?.document;
      expectThat(document?.uri.fsPath === at('amp.md'), `取り込んだ .md が開いていません: ${document?.uri.fsPath ?? 'なし'}`);
      if (document === undefined) return;
      const html = await vscode.commands.executeCommand<string>('markdown.api.render', document);
      expectThat(html.includes('E2ETOP'), 'プレビューに図面の記号が出ていません');
      await until(() => vscode.languages.getDiagnostics(document.uri).every((one) => one.severity !== vscode.DiagnosticSeverity.Error), '写した記号を誤りと言わない');

      await vscode.commands.executeCommand('tommie-fence.exportKicadSchematic', vscode.Uri.file(at('amp.kicad_sch')));
      expectThat(readFileSync(at('amp.kicad_sch'), 'utf8') === SHEET, 'KiCad で保存した図面を上書きしました');
      await vscode.commands.executeCommand('tommie-fence.exportKicadSchematic', vscode.Uri.file(at('out.kicad_sch')));
      expectThat(existsSync(at('out.kicad_sch')) && readFileSync(at('out.kicad_sch'), 'utf8').includes('E2ETOP'), '書き出した図面がありません');
    } finally {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      rmSync(home, { recursive: true, force: true });
      rmSync(join(folder.uri.fsPath, '.tommie-fence'), { recursive: true, force: true });
    }
  },
};
