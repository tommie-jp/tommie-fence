import { dirname, join } from 'node:path';
import * as vscode from 'vscode';
import { absentNotes, createDocFill, drawnNotes } from './indexFill.ts';
import { createCardStore } from './store.ts';
import { setCardLookup } from './cardHooks.ts';

/**
 * 部品カードを VS Code につなぐ (52 の docs/158 の 3-2〜3-6)。**デスクトップだけ** — Node の API で
 * ファイルを読むので、web 版の入口は読み込まない。プレビューと殻が訊く口は `cardHooks.ts`。
 *
 * - KiCad の記号の写し (`.tommie-fence/kicad/`。52 の docs/197 の期 B) も同じ道で読み、同じように見張る
 * - 文書から上へ辿って `.tommie-fence/parts/` を探す (ワークスペースのフォルダより上は見ない)
 * - カードのファイルを見張り、変わったらプレビューを描き直し、Problems を組み直す
 * - 信頼されていないワークスペースでは読まない (信頼されたら読む)
 * - 内蔵にも手元の写しにも無い KiCad の記号は、利用者の索引 (「KiCad の記号を探して挿入」などで作った物) があれば、
 *   その元のライブラリから読んで描く。読んだ記号は Problems に「情報」で出す (写さないと、ほかの所では描けない)
 */

const GLOB = '**/.tommie-fence/parts/*.part.yaml';
/** 手元へ写した KiCad の記号と、ピンの名前の上書き。 */
const KICAD_GLOB = '**/.tommie-fence/kicad/*.kicad_symdir/*.{kicad_sym,pins.yaml}';
/** 2 つの GLOB に当たるファイルか (VS Code の操作の知らせを振り分ける)。 */
const isCardFile = (uri: vscode.Uri): boolean =>
  /\/\.tommie-fence\/(?:parts\/[^/]+\.part\.yaml|kicad\/[^/]+\.kicad_symdir\/[^/]+\.(?:kicad_sym|pins\.yaml))$/.test(uri.path);
const SOURCE = 'tommie-fence (部品カード)';
const INDEX_SOURCE = 'tommie-fence (KiCad の記号)';
/** Problems に並べるために探すカードの上限。 */
const MAX_FILES = 2000;

const severityOf = (severity: 'error' | 'notice'): vscode.DiagnosticSeverity =>
  (severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);

const diagnostic = (line: number, message: string, severity: 'error' | 'notice'): vscode.Diagnostic => {
  const at = Math.max(line - 1, 0);
  const item = new vscode.Diagnostic(new vscode.Range(at, 0, at, Number.MAX_SAFE_INTEGER), message, severityOf(severity));
  item.source = SOURCE;
  return item;
};

/**
 * 起動時に呼ぶ。返すのは、置き場を今すぐ読み直す口 (拡張が自分で記号を写したとき)。`changed` はカードが変わったときに呼ぶ (プレビューの描き直しと、フェンスの Problems の組み直し)。
 */
export function registerCards(context: vscode.ExtensionContext, changed: () => void): () => void {
  const own = createCardStore({
    stopFor: (path) => vscode.workspace.getWorkspaceFolder(vscode.Uri.file(path))?.uri.fsPath ?? null,
    enabled: () => vscode.workspace.isTrusted,
  });
  const collection = vscode.languages.createDiagnosticCollection('tommie-fence-cards');
  const fromIndex = vscode.languages.createDiagnosticCollection('tommie-fence-kicad-index');
  const fills = createDocFill();
  /** 索引を読めない理由は、同じ文を 1 度だけ出す。 */
  let warned = '';

  setCardLookup((uri) => {
    const base = uri.scheme === 'file' ? own.tableFor(uri.fsPath) : undefined;
    if (!vscode.workspace.isTrusted) return base;
    const key = uri.toString();
    const document = vscode.workspace.textDocuments.find((one) => one.uri.toString() === key);
    if (document === undefined) return base;
    let isFresh = false;
    const filled = fills.of(key, document.version, base, () => {
      isFresh = true;
      return document.getText();
    });
    if (isFresh) {
      const text = document.getText();
      fromIndex.set(uri, [...drawnNotes(text, filled.drawn), ...absentNotes(text, filled.absent)].map(({ line, message }) => {
        const item = new vscode.Diagnostic(new vscode.Range(line - 1, 0, line - 1, Number.MAX_SAFE_INTEGER), message, vscode.DiagnosticSeverity.Information);
        item.source = INDEX_SOURCE;
        return item;
      }));
      if (filled.problem !== null && filled.problem !== warned) {
        warned = filled.problem;
        void vscode.window.showWarningMessage(filled.problem);
      }
    }
    return filled.cards;
  });

  /** カードのファイルそのものの言うことを Problems に出す。 */
  const publish = async (): Promise<void> => {
    collection.clear();
    if (!vscode.workspace.isTrusted) return;
    const files = await vscode.workspace.findFiles(GLOB, '**/node_modules/**', MAX_FILES);
    const kicad = await vscode.workspace.findFiles(KICAD_GLOB, '**/node_modules/**', MAX_FILES);
    // 記号だけの置き場 (`parts/` が無い) も、部品カードの置き場の名前で読む。
    const dirs = [...files.map((file) => dirname(file.fsPath)), ...kicad.map((file) => join(dirname(file.fsPath), '..', '..', 'parts'))];
    for (const dir of new Set(dirs)) {
      try {
        const read = own.readDir(dir);
        for (const file of read.files) {
          const items = file.issues.map((issue) => diagnostic(issue.line, issue.message, issue.severity));
          const notices = read.notices.filter((notice) => notice.file === file.name)
            .map((notice) => diagnostic(1, notice.message, 'notice'));
          collection.set(vscode.Uri.file(file.path), [...items, ...notices]);
        }
        for (const path of new Set(read.kicadIssues.map((issue) => issue.path))) {
          collection.set(vscode.Uri.file(path), read.kicadIssues.filter((issue) => issue.path === path)
            .map((issue) => diagnostic(issue.line, issue.message, 'notice')));
        }
      } catch (error) {
        void vscode.window.showWarningMessage(`部品カードを読めません: ${dir} (${error instanceof Error ? error.message : String(error)})`);
      }
    }
  };

  const reload = (): void => {
    own.clear();
    fills.clear();
    changed();
    void publish();
  };

  /**
   * ファイルの見張りだけに頼らない。**VS Code は新しいファイルの「作成」の知らせを時々落とす**
   * (落ちる回は 30 秒待っても来ない。後の「変更」は来る)。VS Code の中で作る・保存する・消す・
   * 名前を変える操作は、その操作の知らせでも読み直す。
   */
  const reloadIfCard = (uris: readonly vscode.Uri[]): void => {
    if (uris.some(isCardFile)) reload();
  };

  const watchers = [GLOB, KICAD_GLOB].map((glob) => vscode.workspace.createFileSystemWatcher(glob));
  context.subscriptions.push(
    collection,
    fromIndex,
    vscode.workspace.onDidCloseTextDocument((document) => {
      fills.forget(document.uri.toString());
      fromIndex.delete(document.uri);
    }),
    ...watchers.flatMap((watcher) => [watcher, watcher.onDidCreate(reload), watcher.onDidChange(reload), watcher.onDidDelete(reload)]),
    vscode.workspace.onDidCreateFiles((event) => reloadIfCard(event.files)),
    vscode.workspace.onDidDeleteFiles((event) => reloadIfCard(event.files)),
    vscode.workspace.onDidRenameFiles((event) => reloadIfCard(event.files.flatMap((one) => [one.oldUri, one.newUri]))),
    vscode.workspace.onDidSaveTextDocument((document) => reloadIfCard([document.uri])),
    vscode.workspace.onDidGrantWorkspaceTrust(reload),
    vscode.workspace.onDidChangeWorkspaceFolders(reload),
    { dispose: () => setCardLookup(null) },
  );
  void publish();
  return reload;
}
