import * as vscode from 'vscode';
import { activateWith } from './activate.ts';
import { imageAfterFenceOptions } from './previewSettings.ts';
import { registerEditorCommands } from './editor/commands.ts';
import { fenceEditors } from './editor/fences.ts';
import { registerProblems } from './problems/diagnostics.ts';
import { registerMigrateFix } from './problems/migrateFix.ts';
import { graphProblems, logicProblems, scopeProblems, spectrumProblems, vnaProblems } from './mapless.ts';
import { NEIGHBOR_READERS, dataForUri, graphDataFrom, scopeDataFrom, spectrumDataFrom, vnaDataFrom } from './neighborData.ts';
import { cardReader, cardSourceFor } from './cards/cardHooks.ts';
import { registerCards } from './cards/vscodeCards.ts';
import { registerFindKicad } from './kicad/find.ts';
import { registerKicadFiles } from './kicad/files.ts';

/**
 * デスクトップ版の入口。web 版との違いは、文書の隣のファイル (`data:`) と部品カードを読めることだけ。
 * 回路図は TeX を使わずに描く (52 の docs/182)。
 */
export function activate(context: vscode.ExtensionContext) {
  registerEditorCommands(context);
  // 読めなかった行を Problems パネルにも出す。web 版でも動く。
  // vna・scope・spectrum・graph・logic は殻を持たないので Problems の口だけ。`data:` は文書の隣を読む (logic にはまだ無い)。
  // 部品カード (52 の docs/158) は文書ごと。殻は軽いので文書ごとに作る。
  const refreshProblems = registerProblems(context, (document) => [
    ...fenceEditors(cardSourceFor(document.uri)),
    vnaProblems(dataForUri(document.uri, vnaDataFrom)),
    scopeProblems(dataForUri(document.uri, scopeDataFrom)),
    spectrumProblems(dataForUri(document.uri, spectrumDataFrom)),
    graphProblems(dataForUri(document.uri, graphDataFrom)),
    logicProblems(),
  ]);
  // 旧い番地の綴り (`a1f5`) をまとめて x,y に書き換えるクイックフィックス (52 の docs/126)。
  registerMigrateFix(context);

  const refresh = (): void => {
    void vscode.commands.executeCommand('markdown.preview.refresh');
  };
  // カードが変わったら、プレビューを描き直し、フェンスの Problems も組み直す。
  const reloadCards = registerCards(context, () => {
    refresh();
    refreshProblems();
  });
  // 起きる前から開いていた文書は、部品の表の引き口が付く前に検査している。描ける記号に「ありません」と残るので、組み直す。
  refreshProblems();
  // KiCad の公式の記号を言葉から探して、図に足す (52 の docs/197 の期 C)。Node で索引を引くのでデスクトップだけ。
  registerFindKicad(context, reloadCards);
  // KiCad の回路図を取り込む・書き出す (52 の docs/215 の段 7)。ファイルを書くのでデスクトップだけ。
  registerKicadFiles(context, reloadCards);
  return activateWith({
    imageAfterFence: imageAfterFenceOptions(context, refresh),
    readers: NEIGHBOR_READERS,
    cards: cardReader,
  });
}

export function deactivate(): void {
  // 抱えているものは無い。
}
