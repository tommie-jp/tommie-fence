import * as vscode from 'vscode';
import { activateWith } from './activate.ts';
import { imageAfterFenceOptions } from './previewSettings.ts';
import { registerEditorCommands } from './editor/commands.ts';
import { fenceEditors } from './editor/fences.ts';
import { registerProblems } from './problems/diagnostics.ts';
import { registerMigrateFix } from './problems/migrateFix.ts';
import { graphProblems, logicProblems, scopeProblems, spectrumProblems, vnaProblems } from './mapless.ts';

/**
 * web 版 (vscode.dev / github.dev) の入口。
 * 図は 9 つともデスクトップ版と同じに描ける (回路図も TeX を使わない。52 の docs/182)。
 * 欠けるのは、文書の隣のファイル (`data:`) と部品カードを読むことだけ (fs が無い)。
 */
export function activate(context: vscode.ExtensionContext) {
  registerEditorCommands(context);
  // 読めなかった行を Problems パネルにも出す。
  // vna・scope・spectrum・graph の `data:` は読めない (fs が無い)。フェンスがそう言う。
  registerProblems(context, [...fenceEditors(), vnaProblems(), scopeProblems(), spectrumProblems(), graphProblems(), logicProblems()]);
  // 旧い番地の綴り (`a1f5`) をまとめて x,y に書き換えるクイックフィックス (52 の docs/126)。
  registerMigrateFix(context);

  const refresh = (): void => {
    void vscode.commands.executeCommand('markdown.preview.refresh');
  };
  return activateWith({
    imageAfterFence: imageAfterFenceOptions(context, refresh),
  });
}

export function deactivate(): void {
  // 抱えているものは無い。
}
