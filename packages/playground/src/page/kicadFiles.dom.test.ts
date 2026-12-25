// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from '../fences.ts';

/** `.kicad_sch` を開く・落とすところ。図面は手で書いた S 式 (KiCad 由来の字を MIT のソースに写さない)。 */

const BODY = /<body>([\s\S]*)<\/body>/.exec(readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'))?.[1] ?? '';
const PINS = '(symbol "R2_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "~") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "~") (number "2")))';
const SHEET = `(kicad_sch (version 20250114) (lib_symbols (symbol "Mine:R2" (property "Reference" "R" (at 0 0 0)) ${PINS}))
  (symbol (lib_id "Mine:R2") (at 10.16 20.32 0) (unit 1) (property "Reference" "R1" (at 0 0 0)) (property "Value" "1k" (at 0 0 0))) (text "x" (at 0 0 0)))`;

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
});

async function start() {
  const [{ onChange, ws }, files, out, { kicadCards }] = await Promise.all([
    import('./workspace.ts'), import('./files.ts'), import('./kicadOut.ts'), import('./kicadSymbols.ts'),
  ]);
  onChange(() => out.syncKicadOut());
  files.listenFiles();
  out.listenKicadOut();
  return { ws, kicadCards, openText: files.openText };
}

/** jsdom の File は `text()` を持たないので、頁が使う欄だけの物を落とす。 */
function drop(name: string, text: string, size = text.length): void {
  const event = new Event('drop', { cancelable: true });
  const file = { name, size, text: async () => text };
  Object.defineProperty(event, 'dataTransfer', { value: { files: [file], items: [{ getAsFileSystemHandle: async () => ({ createWritable: () => { throw new Error('書いてはいけない'); } }) }] } });
  document.dispatchEvent(event);
}
const logText = (): string => document.getElementById('log-rows')?.textContent ?? '';

describe('.kicad_sch', () => {
  test('落とすと、フェンスに直した .md の文書になり、中の記号で描ける', async () => {
    const { ws, kicadCards } = await start();
    drop('amp.kicad_sch', SHEET);
    await vi.waitFor(() => expect(ws.doc.name).toBe('amp.md'));

    const drawn = render('circuit', ws.fences[0]?.source ?? '', undefined, kicadCards());
    expect(drawn.broken).toBe(false);
    expect(logText()).toContain('注釈の字は写しません');
  });

  test('別の文書を開くと、図面の記号は捨てる', async () => {
    const { ws, kicadCards, openText } = await start();
    drop('amp.kicad_sch', SHEET);
    await vi.waitFor(() => expect(kicadCards()).toBeDefined());
    openText('b.md', '# b\n');
    expect(ws.doc.name).toBe('b.md');
    expect(kicadCards()).toBeUndefined();
  });

  test.each([['壊れた図面', '(kicad_sch', undefined], ['大きすぎる図面', SHEET, 1e9]])('%s は、今の文書を残して断る', async (_, text, size) => {
    const { ws, openText } = await start();
    openText('b.md', '# b\n');
    drop('amp.kicad_sch', text, size);
    await vi.waitFor(() => expect(logText()).toContain('amp.kicad_sch'));
    expect(ws.doc.name).toBe('b.md');
  });

  test('書き出す釦は回路図のときだけ出て、.kicad_sch を落とす', async () => {
    const { openText } = await start();
    const button = document.getElementById('kicad-out') as HTMLButtonElement;
    openText('p.md', '```perf\nboard:\n  size: 12x6\n```\n');
    expect(button.hidden).toBe(true);
    openText('amp.md', '```circuit\nparts:\n  R1: resistor 1,1 3,1 1k\n```\n');
    expect(button.hidden).toBe(false);

    const made: { readonly name: string; readonly blob: Blob }[] = [];
    let blob = new Blob();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (given: Blob) => { blob = given; return 'blob:x'; }, revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) { made.push({ name: this.download, blob }); });
    button.click();
    expect(made.map(({ name }) => name)).toEqual(['amp.kicad_sch']);
    expect(made[0]?.blob.size).toBeGreaterThan(500);
  });
});
