import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { indexDirectory, searchBlocked } from 'part-index/node';
import type { Case } from './runner.ts';
import { expectThat, until } from './runner.ts';

/**
 * 命令「KiCad の記号を探して挿入」(52 の docs/197 の段 C4)。**本物の拡張ホストで `node:sqlite` と別のスレッドが動く**
 * ことは、ここでしか見えない。網へは出ない — 索引は手で書いたライブラリから作り、記号は `ref` で名指しする。
 *
 * 対応する一番古い VS Code は Node 20 で、`node:sqlite` が無い。そこでは、図に触らずに断ることだけを見る。
 */
const LIBRARY = '(kicad_symbol_lib (symbol "E2E1" (property "Reference" "U") (property "Description" "e2e") (symbol "E2E1_1_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08)) (pin input line (at -7.62 0 0) (length 2.54) (name "E2EPIN") (number "1")))))';

export const insertsKicadSymbol: Case = {
  name: 'copies a KiCad symbol next to the document and inserts it into the figure',
  run: async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder === undefined) throw new Error('examples/ を開いて立てていません');
    const cache = mkdtempSync(join(tmpdir(), 'tommie-fence-e2e-'));
    const before = process.env['TOMMIE_FENCE_CACHE'];
    const page = vscode.Uri.joinPath(folder.uri, 'e2e-kicad.md');
    try {
      process.env['TOMMIE_FENCE_CACHE'] = cache;
      mkdirSync(join(cache, 'symbols'));
      writeFileSync(join(cache, 'symbols', 'My.kicad_sym'), LIBRARY);
      const blocked = searchBlocked();
      if (blocked === null) indexDirectory(join(cache, 'symbols'), cache);

      await vscode.workspace.fs.writeFile(page, new TextEncoder().encode('# 記号\n\n```circuit\nparts:\n  R1: resistor 1,1 3,1 1k\n```\n'));
      const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(page));
      editor.selection = new vscode.Selection(3, 0, 3, 0);
      await vscode.commands.executeCommand('tommie-fence.insertKicadSymbol', { ref: 'My/E2E1' });

      if (blocked !== null) {
        expectThat(!editor.document.getText().includes('kicad'), '探せない版なのに、図に触っています');
        return;
      }

      expectThat(editor.document.getText().includes('  R1: resistor 1,1 3,1 1k\n  U1: kicad 5,4 My/E2E1\n```'), `図に行が足されていません: ${editor.document.getText()}`);
      const html = await vscode.commands.executeCommand<string>('markdown.api.render', editor.document);
      expectThat(html.includes('E2EPIN'), 'プレビューに写した記号が出ていません');
      await until(() => vscode.languages.getDiagnostics(page).every((one) => one.severity !== vscode.DiagnosticSeverity.Error), '写した記号を誤りと言わない');
    } finally {
      if (before === undefined) delete process.env['TOMMIE_FENCE_CACHE'];
      else process.env['TOMMIE_FENCE_CACHE'] = before;
      await vscode.commands.executeCommand('workbench.action.files.revert');
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      await vscode.workspace.fs.delete(page).then(undefined, () => undefined);
      await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder.uri, '.tommie-fence'), { recursive: true }).then(undefined, () => undefined);
      rmSync(cache, { recursive: true, force: true });
    }
  },
};

/**
 * 写していない記号を、利用者の索引の元のライブラリから読んで描く (`src/cards/vscodeCards.ts`)。索引が無いうちは描けず、
 * 索引を作ると描けて、Problems に「情報」で出る。文書の隣には何も写さない。
 * 索引の置き場は `scripts/e2e.mjs` が決めた一時の場所 (拡張は起きたときに置き場を決めるので、ここでは替えられない)。
 */
export const drawsFromIndex: Case = {
  name: 'draws a KiCad symbol that was never copied, straight from the index',
  run: async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    const cache = process.env['TOMMIE_FENCE_CACHE'];
    if (folder === undefined || cache === undefined) throw new Error('scripts/e2e.mjs から立てていません');
    if (searchBlocked() !== null) return;
    const page = vscode.Uri.joinPath(folder.uri, 'e2e-kicad-index.md');
    const second = vscode.Uri.joinPath(folder.uri, 'e2e-kicad-index-2.md');
    const symbols = join(cache, 'symbols');
    const render = (document: vscode.TextDocument): Thenable<string> => vscode.commands.executeCommand<string>('markdown.api.render', document);
    const ours = (severity: vscode.DiagnosticSeverity): readonly vscode.Diagnostic[] =>
      vscode.languages.getDiagnostics(page).filter((one) => one.severity === severity);
    try {
      await vscode.workspace.fs.writeFile(page, new TextEncoder().encode('# 索引\n\n```circuit\nparts:\n  U1: kicad 5,4 My/E2E1\n```\n'));
      const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(page));
      expectThat(!(await render(editor.document)).includes('E2EPIN'), '索引が無いのに描けています');
      await until(() => ours(vscode.DiagnosticSeverity.Error).length > 0, '索引が無いうちは Error が載る');

      mkdirSync(symbols);
      writeFileSync(join(symbols, 'My.kicad_sym'), LIBRARY);
      indexDirectory(symbols, cache);
      // 表は文書の版ごとに覚えているので、1 字直して読み直させる。
      await editor.edit((edit) => edit.insert(new vscode.Position(1, 0), '\n'));

      expectThat((await render(editor.document)).includes('E2EPIN'), 'プレビューに索引の記号が出ていません');
      await until(() => ours(vscode.DiagnosticSeverity.Error).length === 0, '索引から読めた記号を誤りと言わない');
      await until(() => ours(vscode.DiagnosticSeverity.Information).some((one) => one.message.includes('My/E2E1') && one.range.start.line === 5), '読んだ記号が「情報」で載る');
      const copied = await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder.uri, '.tommie-fence')).then(() => true, () => false);
      expectThat(!copied, '描いただけなのに、記号を写しています');

      // 索引があるときに開いた文書は、1 字も直さなくても誤りと言わない (上は、直したあとの検査だけを見ている)。
      await vscode.workspace.fs.writeFile(second, new TextEncoder().encode(editor.document.getText()));
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(second));
      const onSecond = (): readonly vscode.Diagnostic[] => vscode.languages.getDiagnostics(second);
      await until(() => onSecond().some((one) => one.message.includes('My/E2E1')), '開いただけで、読んだ記号が載る');
      expectThat(onSecond().every((one) => one.severity !== vscode.DiagnosticSeverity.Error), '開いた直後に、描ける記号を誤りと言っています');
    } finally {
      await vscode.commands.executeCommand('workbench.action.files.revert');
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      await vscode.workspace.fs.delete(second).then(undefined, () => undefined);
      await vscode.workspace.fs.delete(page).then(undefined, () => undefined);
      rmSync(symbols, { recursive: true, force: true });
      rmSync(join(cache, 'kicad'), { recursive: true, force: true });
    }
  },
};
