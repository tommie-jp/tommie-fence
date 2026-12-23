import { dirname, join } from 'node:path';
import * as vscode from 'vscode';
import { findCardDir, installedKicadDirs, loadCardsFor } from 'part-card/node';
import type { SearchHit } from 'part-index';
import { openIndex, searchBlocked } from 'part-index/node';
import type { KicadIndex } from 'part-index/node';
import { replaceBody } from '../editor/vscodePort.ts';
import { addSymbol } from 'circuit-fence/src/core/edit/addSymbol.ts';
import { runJob } from './jobs.ts';
import type { Job } from './jobs.ts';

/**
 * 命令「KiCad の記号を探して挿入」(52 の docs/197 の段 C4)。
 *
 * 1. 索引が無ければ、公式ライブラリを取るか、入れてある KiCad から作るかを訊く (**訊かずに網へ出ない**)
 * 2. 打つたびに索引を引いて候補を出す (数 ms)
 * 3. 選んだ記号を `.tommie-fence/kicad/` へ写し (内蔵なら写さない)、図に 1 行足す
 */

const SHOWN = 50;
type Item = vscode.QuickPickItem & { readonly hit?: SearchHit };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** いま作っている索引。**同時に 2 つ作らない** (作っている間に命令をもう一度呼べる)。 */
let making: Promise<number> | null = null;

/** 今ある索引。読めない索引 (壊れた・前の版の形) は、無いのと同じに扱って作り直しを訊く。 */
function openKnown(): KicadIndex | null {
  try {
    return openIndex();
  } catch {
    return null;
  }
}

/** 索引を開く。無ければ作るかを訊く。作らないなら null。 */
async function indexReady(work: (job: Job, title: string) => Promise<number>): Promise<KicadIndex | null> {
  await making?.catch(() => undefined);
  const known = openKnown();
  if (known !== null) return known;
  const download = vscode.l10n.t('Download (about 12 MB)');
  const [installed] = installedKicadDirs();
  const own = vscode.l10n.t('Use the installed KiCad');
  const chosen = await vscode.window.showInformationMessage(
    vscode.l10n.t('To search the official KiCad symbols, an index has to be made once'),
    { modal: true, detail: vscode.l10n.t('The official library is downloaded from gitlab.com and kept in the cache folder of this machine. It is licensed under CC-BY-SA 4.0 with the KiCad exception.') },
    download, ...(installed === undefined ? [] : [own]),
  );
  if (chosen === undefined) return null;
  making ??= work(chosen === own && installed !== undefined ? { kind: 'index', root: installed } : { kind: 'fetch' }, vscode.l10n.t('Preparing the KiCad symbols'));
  try {
    await making;
  } finally {
    making = null;
  }
  return openIndex();
}

function itemsFor(index: KicadIndex, query: string): readonly Item[] {
  if (query.trim() === '') return [];
  const found = index.search(query, { limit: SHOWN });
  if (typeof found === 'string') return [{ label: found, alwaysShow: true }];
  if (found.total === 0) return [{ label: vscode.l10n.t('No symbol matches'), alwaysShow: true }];
  return found.hits.map((hit) => ({
    label: hit.ref,
    description: hit.bundled ? vscode.l10n.t('{0} pins, bundled', hit.pins) : vscode.l10n.t('{0} pins', hit.pins),
    detail: hit.description,
    alwaysShow: true,
    hit,
  }));
}

/** 参照がそのまま当たる記号。 */
function symbolOf(index: KicadIndex, ref: string): SearchHit {
  const [library = '', name = ''] = ref.split('/');
  const found = name === '' ? '' : index.search(name, { library, limit: SHOWN });
  const hit = typeof found === 'string' ? undefined : found.hits.find((one) => one.ref === ref);
  if (hit === undefined) throw new Error(vscode.l10n.t('There is no KiCad symbol {0}', ref));
  return hit;
}

function pickSymbol(index: KicadIndex): Promise<SearchHit | null> {
  return new Promise((resolve) => {
    const pick = vscode.window.createQuickPick<Item>();
    pick.placeholder = vscode.l10n.t('Part number, words or pin names (555, temperature sensor I2C, SDA SCL) — {0} symbols', index.symbols);
    pick.onDidChangeValue((value) => {
      pick.items = itemsFor(index, value);
    });
    pick.onDidAccept(() => {
      const hit = pick.selectedItems[0]?.hit;
      if (hit === undefined) return;
      resolve(hit);
      pick.hide();
    });
    pick.onDidHide(() => {
      resolve(null);
      pick.dispose();
    });
    pick.show();
  });
}

/** 記号を写す置き場。今ある `.tommie-fence` か、無ければワークスペースのフォルダの下。 */
function kicadDirFor(document: vscode.TextDocument): string | null {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
  if (document.uri.scheme !== 'file' || folder === undefined) return null;
  const parts = findCardDir(document.uri.fsPath, folder);
  return parts === null ? join(folder, '.tommie-fence', 'kicad') : join(dirname(parts), 'kicad');
}

/** 記号を文書に足す。`line` は 0 始まり。足した部品の ID を返す。 */
async function insert(document: vscode.TextDocument, line: number, hit: SearchHit): Promise<string> {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? null;
  const cards = hit.bundled ? undefined : loadCardsFor(document.uri.fsPath, folder)?.table;
  const added = addSymbol(document.getText(), line + 1, hit, cards);
  if (added.kind === 'problem') throw new Error(added.message);
  let done = false;
  if (added.kind === 'body') done = await replaceBody(document, added.fenceLine, added.count, added.body);
  else {
    const edit = new vscode.WorkspaceEdit();
    const newline = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    edit.insert(document.uri, document.lineAt(line).range.end, `${newline}${added.lines.join(newline)}`);
    done = await vscode.workspace.applyEdit(edit);
  }
  if (!done) throw new Error(vscode.l10n.t('Could not rewrite the fence (the document may have changed in the meantime)'));
  return added.id;
}

/** `copied` は、記号を写したあとに呼ぶ (置き場の読み直し)。 */
export function registerFindKicad(context: vscode.ExtensionContext, copied: () => void): void {
  const work = (job: Job, title: string): Promise<number> => Promise.resolve(vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title },
    (progress) => runJob(join(context.extensionPath, 'dist', 'kicad-worker.cjs'), job, (message) => progress.report({ message })),
  ));

  /** `ref` を渡せば、探す画面を出さずにその記号を足す (キー割り当ての `args`)。 */
  const run = async (ref: string | null): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (editor?.document.languageId !== 'markdown') {
      void vscode.window.showWarningMessage(vscode.l10n.t('Open a Markdown file and put the cursor where the symbol goes, then run this again'));
      return;
    }
    const { document } = editor;
    // 古い VS Code では探せない。取ってよいかを訊く前に言う。
    const blocked = searchBlocked();
    if (blocked !== null) throw new Error(blocked);
    const index = await indexReady(work);
    if (index === null) return;
    let hit: SearchHit | null = null;
    try {
      hit = ref === null ? await pickSymbol(index) : symbolOf(index, ref);
    } finally {
      index.close();
    }
    if (hit === null) return;
    if (!hit.bundled) {
      const to = kicadDirFor(document);
      if (to === null || !vscode.workspace.isTrusted) {
        void vscode.window.showWarningMessage(vscode.l10n.t('This symbol is copied next to your documents. Save the file in a trusted workspace folder, then run this again'));
        return;
      }
      await work({ kind: 'take', ref: hit.ref, to }, vscode.l10n.t('Copying {0}', hit.ref));
      // ファイルの見張りは、外で作られたファイルの知らせを時々落とす。
      copied();
    }
    const id = await insert(document, editor.selection.active.line, hit);
    void vscode.window.showInformationMessage(hit.bundled
      ? vscode.l10n.t('Added {0} ({1})', id, hit.ref)
      : vscode.l10n.t('Added {0} ({1}). Its pin names come from KiCad: check them against the datasheet', id, hit.ref));
  };

  context.subscriptions.push(vscode.commands.registerCommand('tommie-fence.insertKicadSymbol', async (args?: { readonly ref?: unknown }) => {
    try {
      await run(typeof args?.ref === 'string' ? args.ref : null);
    } catch (error) {
      void vscode.window.showErrorMessage(`tommie-fence: ${reasonOf(error)}`);
    }
  }));
}
