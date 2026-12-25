import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import * as vscode from 'vscode';
import { errorLine, messageLine, shiftErrors } from 'circuit-fence/src/core';
import { SCHEMATIC, exportSchematic, importSchematic, isForeign } from 'circuit-fence/src/node/kicadFiles.ts';
import type { FileResult } from 'circuit-fence/src/node/kicadFiles.ts';
import { loadCardsFor } from 'part-card/node';
import { circuitAt } from './pick.ts';

/**
 * 命令「KiCad の回路図を取り込む」「KiCad の回路図に書き出す」(52 の docs/215 の段 7)。
 * 読み書きの中身は CLI の `from-kicad` `to-kicad` と同じ。ファイルを触るのでデスクトップだけ。
 */

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const folderOf = (uri: vscode.Uri): string | null => vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath ?? null;

/** 渡された物が `Uri` か (エクスプローラーのメニューは `Uri` を渡す。キー割り当ての `args` はただの物)。 */
const asUri = (value: unknown): vscode.Uri | null => (value instanceof vscode.Uri ? value : null);

/** 帯のお知らせは `[字](command:…)` を押せるリンクにする。ファイルの名前や図面の中の字からは作らせない。 */
const unlinked = (text: string): string => text.replace(/[[\]]/g, ' ');

/** 結果を言う。お知らせが多いことがあるので、全部は出力の欄に並べ、帯には数だけ出す。 */
async function tell(output: vscode.OutputChannel, result: FileResult, line: number, said: string): Promise<void> {
  const done = unlinked(said);
  const errors = shiftErrors(result.errors, line).map(errorLine);
  const notices = shiftErrors(result.notices, line).map((one) => messageLine(one));
  const problems = result.problems.map(({ message }) => message);
  const rows = [...problems, ...errors, ...notices];
  if (rows.length > 0) output.appendLine([result.target ?? '', ...rows.map((row) => `  ${row}`)].join('\n').trimStart());
  const details = vscode.l10n.t('Show details');
  const chosen = await (result.target === null
    ? vscode.window.showErrorMessage(`tommie-fence: ${unlinked([...problems, ...errors.slice(0, 1)].join(' — '))}`, details)
    : rows.length === 0 ? vscode.window.showInformationMessage(done)
      : problems.length > 0 ? vscode.window.showWarningMessage(`${done} — ${unlinked(problems[0] ?? '')}`, details)
        : vscode.window.showInformationMessage(vscode.l10n.t('{0} ({1} notices)', done, notices.length), details));
  if (chosen === details) output.show(true);
}

async function pickSchematic(): Promise<vscode.Uri | null> {
  const [picked] = await vscode.window.showOpenDialog({
    canSelectMany: false,
    filters: { [vscode.l10n.t('KiCad schematic')]: [SCHEMATIC.slice(1)] },
    openLabel: vscode.l10n.t('Import'),
  }) ?? [];
  return picked ?? null;
}

/** `.md` を書き出すフォルダ。**ワークスペースの外の図面は、ワークスペースの根へ** (外に写した記号は、プレビューが読まない)。 */
function importPlace(from: vscode.Uri): { readonly outDir: string; readonly stop: string } | null {
  const own = folderOf(from);
  if (own !== null) return { outDir: dirname(from.fsPath), stop: own };
  const first = vscode.workspace.workspaceFolders?.find(({ uri }) => uri.scheme === 'file');
  return first === undefined ? null : { outDir: first.uri.fsPath, stop: first.uri.fsPath };
}

/** `copied` は、記号を写したあとに呼ぶ (置き場の読み直し)。 */
export function registerKicadFiles(context: vscode.ExtensionContext, copied: () => void): void {
  const output = vscode.window.createOutputChannel('tommie-fence: KiCad');

  const bringIn = async (from: vscode.Uri | null): Promise<void> => {
    const uri = from ?? await pickSchematic();
    if (uri === null) return;
    const place = uri.scheme === 'file' ? importPlace(uri) : null;
    if (place === null) {
      void vscode.window.showWarningMessage(vscode.l10n.t('Open a workspace folder first. The figure and its symbols are written there'));
      return;
    }
    const result = importSchematic(uri.fsPath, place);
    if (result.target !== null) {
      copied();
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(result.target));
    }
    void tell(output, result, 0, vscode.l10n.t('Imported {0}', basename(uri.fsPath)));
  };

  const sendOut = async (to: vscode.Uri | null): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    const path = document?.uri.fsPath ?? '';
    const picked = editor === undefined || document?.languageId !== 'markdown' ? null
      : circuitAt(document.getText(), editor.selection.active.line, basename(path, extname(path)));
    if (picked === null || document === undefined) {
      void vscode.window.showWarningMessage(vscode.l10n.t('Put the cursor in the circuit fence to export, then run this again'));
      return;
    }
    const isSaved = document.uri.scheme === 'file';
    const directory = isSaved ? dirname(path) : vscode.workspace.workspaceFolders?.find(({ uri }) => uri.scheme === 'file')?.uri.fsPath ?? homedir();
    // 取り込んだ元の図面と同じ名前になることがある。KiCad で保存した図面は上書きしないので、はじめから別の名前を出す。
    const name = isForeign(join(directory, `${picked.stem}${SCHEMATIC}`)) ? `${picked.stem}-fence` : picked.stem;
    const target = to ?? await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(join(directory, `${name}${SCHEMATIC}`)),
      filters: { [vscode.l10n.t('KiCad schematic')]: [SCHEMATIC.slice(1)] },
      saveLabel: vscode.l10n.t('Export'),
    }) ?? null;
    if (target === null) return;
    if (target.scheme !== 'file') throw new Error(vscode.l10n.t('Choose a folder on this machine'));
    const written = join(dirname(target.fsPath), `${basename(target.fsPath, SCHEMATIC)}${SCHEMATIC}`);
    // 拡張子を省いて選ぶと、窓は、実際に書くファイルの上書きを確かめていない。
    if (written !== target.fsPath && existsSync(written)) throw new Error(vscode.l10n.t('{0} already exists. Choose it with its extension to overwrite it', written));
    // プレビューと同じく、ワークスペースの外の文書では部品カードを読まない。
    const folder = folderOf(document.uri);
    const cards = isSaved && folder !== null ? loadCardsFor(path, folder)?.table : undefined;
    const result = exportSchematic({ source: picked.source, stem: basename(written, SCHEMATIC), directory: dirname(written) }, cards);
    void tell(output, result, picked.line, vscode.l10n.t('Exported {0}', basename(result.target ?? target.fsPath)));
  };

  const command = (id: string, run: (uri: vscode.Uri | null) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, async (given?: unknown) => {
      try {
        await run(asUri(given));
      } catch (error) {
        void vscode.window.showErrorMessage(`tommie-fence: ${unlinked(reasonOf(error))}`);
      }
    });
  context.subscriptions.push(
    output,
    command('tommie-fence.importKicadSchematic', bringIn),
    command('tommie-fence.exportKicadSchematic', sendOut),
  );
}
