/**
 * `vscode` の代わり。**拡張の入口を node のテストで動かす**ためだけのもの。
 *
 * 畳んだ入口 (`activate`) が本当に 3 つのフェンスを登録するかは、組み上がった
 * ものを動かさないと分からない — 型は通っても、命令の綴りや登録の順は
 * 型に出ない。ここで受け止めた登録を、テストが数える。
 */
export const registered: { commands: string[]; editors: string[] } = { commands: [], editors: [] };

import { tJa } from './l10nJa.ts';

/**
 * 利用者が書いた設定 (節 → 鍵 → 値)。**書いていない鍵は載せない** —
 * 本物の `inspect` が「書いていない」と答える形を写すため。
 */
export const configuration: Record<string, Record<string, unknown>> = {};

/** 受け止めた聞き手。テストが「その出来事が起きた」ことにするために使う。 */
export const listeners: {
  selection: ((event: unknown) => void)[];
  activeEditor: ((editor: unknown) => void)[];
  document: ((event: unknown) => void)[];
  open: ((document: unknown) => void)[];
  close: ((document: unknown) => void)[];
  configuration: ((event: { affectsConfiguration(section: string): boolean }) => void)[];
} = { selection: [], activeEditor: [], document: [], open: [], close: [], configuration: [] };

/** 呼ばれた命令 (`setContext` など)。引数ごと積む。 */
export const executed: unknown[][] = [];

/** テストが差し替える窓の状態。 */
export const state: { activeTextEditor: unknown; textDocuments: unknown[]; workspaceFolder: string | undefined } = {
  activeTextEditor: undefined,
  textDocuments: [],
  workspaceFolder: undefined,
};

/** 診断の置き場への書き込み (`['set', uri, 診断]` / `['delete', uri]`)。 */
export const diagnosticLog: (readonly [string, string, unknown?])[] = [];

/** 聞き手を積み、ほどくと外す。 */
const listen = <T>(pick: () => T[], put: (next: T[]) => void) => (listener: T) => {
  put([...pick(), listener]);
  return { dispose() { put(pick().filter((one) => one !== listener)); } };
};

export const commands = {
  registerCommand(id: string, _run: unknown) {
    registered.commands.push(id);
    return { dispose() {} };
  },
  executeCommand(...args: unknown[]) {
    executed.push(args);
    return Promise.resolve();
  },
};

export class ThemeColor {
  constructor(public id: string) {}
}

export const window = {
  createTextEditorDecorationType(options: unknown) {
    return { key: 'stub', dispose() {}, options };
  },
  registerCustomEditorProvider(viewType: string, _provider: unknown, _options?: unknown) {
    registered.editors.push(viewType);
    return { dispose() {} };
  },
  createWebviewPanel() {
    throw new Error('テストではパネルを開かない');
  },
  showWarningMessage() {},
  createOutputChannel(name: string) {
    return { name, appendLine() {}, show() {}, dispose() {} };
  },
  showErrorMessage() {},
  get activeTextEditor() {
    return state.activeTextEditor;
  },
  onDidChangeActiveTextEditor: listen(() => listeners.activeEditor, (next) => { listeners.activeEditor = next; }),
  onDidChangeTextEditorSelection(listen: (event: unknown) => void) {
    // **聞き手を覚える。** カーソルを追う段取り (まとめ方) をテストが動かすため。
    listeners.selection.push(listen);
    return {
      dispose() {
        listeners.selection = listeners.selection.filter((one) => one !== listen);
      },
    };
  },
};

export const workspace = {
  onDidChangeTextDocument: listen(() => listeners.document, (next) => { listeners.document = next; }),
  onDidOpenTextDocument: listen(() => listeners.open, (next) => { listeners.open = next; }),
  onDidCloseTextDocument: listen(() => listeners.close, (next) => { listeners.close = next; }),
  onDidChangeConfiguration: listen(() => listeners.configuration, (next) => { listeners.configuration = next; }),
  get textDocuments() {
    return state.textDocuments;
  },
  getConfiguration(section: string) {
    // **書いてある値だけを返す。** 本物は `contributes` の既定値も返すが、
    // 「書いていない」を見分ける手 (`inspect`) の試験には、書いた値だけが要る。
    const written = (key: string): unknown => configuration[section]?.[key];
    return {
      get: (key: string) => written(key),
      inspect: (key: string) => {
        const value = written(key);
        return value === undefined ? { key: `${section}.${key}` } : { key: `${section}.${key}`, globalValue: value };
      },
    };
  },
  applyEdit() {
    return Promise.resolve(true);
  },
  // 部品カード (52 の docs/158)。見張りは何も知らせず、カードは 1 枚も無い。
  isTrusted: true,
  createFileSystemWatcher(_glob: string) {
    const quiet = () => ({ dispose() {} });
    return { onDidCreate: quiet, onDidChange: quiet, onDidDelete: quiet, dispose() {} };
  },
  findFiles() {
    return Promise.resolve([]);
  },
  getWorkspaceFolder() {
    return state.workspaceFolder === undefined ? undefined : { uri: Uri.file(state.workspaceFolder) };
  },
  onDidGrantWorkspaceTrust: () => ({ dispose() {} }),
  onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
  onDidCreateFiles: () => ({ dispose() {} }),
  onDidDeleteFiles: () => ({ dispose() {} }),
  onDidRenameFiles: () => ({ dispose() {} }),
  onDidSaveTextDocument: () => ({ dispose() {} }),
};

/** 日本語の画面を真似る (`test/l10nJa.ts`)。表に無い文は投げる。 */
export const l10n = { t: tJa };

/** 受け止めたクイックフィックスの口。テストが呼んで答えを見る。 */
export const codeActionProviders: unknown[] = [];

export const languages = {
  registerCodeActionsProvider(_selector: unknown, provider: unknown) {
    codeActionProviders.push(provider);
    return { dispose() {} };
  },
  createDiagnosticCollection(_name: string) {
    return {
      set(uri: unknown, diagnostics: unknown[]) { diagnosticLog.push(['set', String(uri), diagnostics]); },
      delete(uri: unknown) { diagnosticLog.push(['delete', String(uri)]); },
      clear() { diagnosticLog.push(['clear', '']); },
      dispose() {},
    };
  },
};

export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };

export class Diagnostic {
  source?: string;
  code?: string;
  constructor(public range: unknown, public message: string, public severity: number) {}
}

export const ViewColumn = { Beside: 2 };
export const Uri = {
  joinPath: (...parts: unknown[]) => ({ toString: () => parts.join('/') }),
  file: (path: string) => ({ scheme: 'file', fsPath: path, toString: () => `file://${path}` }),
};
export class EventEmitter {
  event = () => ({ dispose() {} });
  fire() {}
  dispose() {}
}
export class WorkspaceEdit {
  readonly replaced: (readonly [unknown, unknown, string])[] = [];
  replace(uri: unknown, range: unknown, text: string) { this.replaced.push([uri, range, text]); }
}
export class Range {
  constructor(public start?: unknown, public end?: unknown) {}
}
export const CodeActionKind = { QuickFix: 'quickfix' };
export class CodeAction {
  diagnostics?: unknown[];
  isPreferred?: boolean;
  edit?: WorkspaceEdit;
  constructor(public title: string, public kind: string) {}
}
export class Position {}
export class Selection {}
