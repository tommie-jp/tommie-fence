import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import MarkdownIt from 'markdown-it';
import { diagnosticLog, registered, state } from '../test/vscodeStub.ts';
import { activate } from './extension.ts';

/**
 * 畳んだ入口が**本当に 3 つぶんを登録するか**。型は通っても、命令の綴りや
 * 登録の数は型に出ない (52 の docs/19 — 3 つを 1 つに畳む)。
 */
// 描いた回路図の置き場 (52 の docs/163) は拡張の保存領域の下。試験は作業用の場所を渡す。
const context = {
  subscriptions: [] as { dispose(): void }[], extensionUri: 'file:///x',
  globalStorageUri: { fsPath: mkdtempSync(join(tmpdir(), 'tommie-fence-test-')) },
};

describe('畳んだ拡張の入口', () => {
  beforeEach(() => {
    registered.commands.length = 0;
    registered.editors.length = 0;
  });

  test('registers one custom editor for all three fences', () => {
    activate(context as never);

    expect(registered.editors).toEqual(['tommie-fence.map']);
  });

  test('keeps the old command ids working, so key bindings survive the fold', () => {
    activate(context as never);

    for (const id of [
      'tommie-fence.openMap',
      'circuit-fence.openMap', 'breadboard-fence.openMap', 'perfboard-fence.openMap',
      'circuit-fence.movePart', 'circuit-fence.movePoint',
    ]) {
      expect(registered.commands, id).toContain(id);
    }
  });

  test('renders all three fences through one markdown-it', () => {
    // **プレビューは 1 つの `extendMarkdownIt` で 3 つとも受け持つ** —
    // VS Code は拡張ごとに 1 回しか呼ばない。
    const md = activate(context as never).extendMarkdownIt(new MarkdownIt());
    const out = md.render([
      '```circuit', 'parts:', '  R1: resistor 1,1 3,1 1k', '```', '',
      '```breadboard', 'board: half', 'parts:', '  R1: resistor a5 a10 330', '```', '',
      '```perfboard', 'board: 20x10', 'parts:', '  R1: resistor b3 b6 1k', '```', '',
    ].join('\n'));

    // どれも「コードのまま」ではなく図として組まれている。
    expect(out).not.toContain('<code');
    for (const mark of ['circuit', 'breadboard', 'perfboard']) expect(out, mark).toContain(mark);
  });

  test('checks a document that was already open with the symbols kept next to it', () => {
    // 起きる前から開いている文書。部品の表の引き口が付く前の検査だけだと、描ける記号に「ありません」と言う。
    const folder = mkdtempSync(join(tmpdir(), 'tommie-fence-test-'));
    const symbols = join(folder, '.tommie-fence', 'kicad', 'My.kicad_symdir');
    mkdirSync(symbols, { recursive: true });
    writeFileSync(join(symbols, 'T1.kicad_sym'), '(kicad_symbol_lib (symbol "T1" (property "Reference" "U") (symbol "T1_1_1"'
      + ' (rectangle (start -5.08 5.08) (end 5.08 -5.08)) (pin input line (at -7.62 0 0) (length 2.54) (name "A") (number "1")))))');
    const path = join(folder, 'a.md');
    const lines = ['```circuit', 'parts:', '  U1: kicad 5,4 My/T1', '```'];
    const uri = { scheme: 'file', fsPath: path, toString: () => `file://${path}` };
    // 前の試験の登録をほどく (部品の表の引き口が付いたままだと、起きた直後にならない)。
    for (const one of context.subscriptions.splice(0)) one.dispose();
    diagnosticLog.length = 0;
    state.workspaceFolder = folder;
    state.textDocuments = [{
      uri, languageId: 'markdown', version: 1, lineCount: lines.length,
      getText: () => lines.join('\n'), lineAt: (line: number) => ({ range: line }),
    }];

    try {
      activate(context as never);
    } finally {
      state.textDocuments = [];
      state.workspaceFolder = undefined;
    }

    const messages = diagnosticLog.filter(([kind, at]) => kind === 'set' && at === String(uri))
      .map(([, , items]) => (items as { message: string }[]).map((one) => one.message).join('\n'));
    expect(messages.length).toBeGreaterThan(0);
    expect(messages.at(-1)).not.toContain('ありません');
  });
});
