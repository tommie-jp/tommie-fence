import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkDocument } from '../core/check.ts';
import { LIMITS } from '../core/limits.ts';
import { NO_ROOT_MESSAGE, localReader, readLocal } from './local.ts';

describe('path で読める範囲 (FENCE_MCP_ROOT)', () => {
  const home = mkdtempSync(join(tmpdir(), 'fence-mcp-local-'));
  const root = join(home, 'docs');
  mkdirSync(join(root, 'sub'), { recursive: true });
  mkdirSync(join(home, 'docs-other'));
  for (const file of ['docs/a.md', 'docs/sub/..b.md', 'docs-other/c.md', 'out.md']) writeFileSync(join(home, file), '# x');
  symlinkSync(join(home, 'out.md'), join(root, 'link.md'));
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it('書いていなければ絞らない', () => {
    expect(readLocal(join(home, 'out.md'), null).doc.name).toBe('out');
  });

  it('書いてあれば、その下だけを読む', () => {
    expect(readLocal(join(root, 'a.md'), null, root).doc.name).toBe('a');
    expect(readLocal(join(root, 'sub', '..b.md'), null, root).doc.name).toBe('..b');
    for (const path of [join(home, 'out.md'), join(root, '..', 'out.md'), join(home, 'docs-other', 'c.md')]) {
      expect(() => readLocal(path, null, root)).toThrow('の下のファイルだけです');
    }
  });

  it('シンボリックリンクで外へは出られない', () => {
    expect(() => readLocal(join(root, 'link.md'), null, root)).toThrow('の下のファイルだけです');
  });

  it('部品カードも範囲の外からは読まない', () => {
    const parts = join(home, '.tommie-fence', 'parts');
    mkdirSync(parts, { recursive: true });
    writeFileSync(join(parts, 'x.part.yaml'), 'これはカードではない');
    expect(readLocal(join(root, 'a.md'), null).context.notes?.length).toBeGreaterThan(0);
    expect(readLocal(join(root, 'a.md'), null, root).context.notes).toBeUndefined();
  });

  it('フォルダが無ければ、絞らずに読むのではなく断る', () => {
    expect(() => readLocal(join(root, 'a.md'), null, join(home, 'nai'))).toThrow('ファイルを扱えませんでした');
  });
});

describe('手元版の入口の読み口 (localReader)', () => {
  const root = mkdtempSync(join(tmpdir(), 'fence-mcp-reader-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('範囲が決まっていれば、その下を読む。決まっていなければ、読まずに FENCE_MCP_ROOT を書くように言う', () => {
    writeFileSync(join(root, 'a.md'), '# a\n');
    expect(localReader(root)(join(root, 'a.md'), null).doc.name).toBe('a');
    expect(() => localReader(null)(join(root, 'a.md'), null)).toThrow(NO_ROOT_MESSAGE);
  });
});

describe('KiCad の回路図 (.kicad_sch)', () => {
  const root = mkdtempSync(join(tmpdir(), 'fence-mcp-kicad-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, 'amp.kicad_sch');
  const pins = '(symbol "R2_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "~") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "~") (number "2")))';
  const resistor = (ref: string, x: number): string => `(symbol (lib_id "Mine:R2") (at ${x} 20.32 0) (unit 1) (property "Reference" "${ref}" (at 0 0 0)) (property "Value" "1k" (at 0 0 0)))`;
  writeFileSync(path, `(kicad_sch (version 20250114) (lib_symbols (symbol "Mine:R2" (property "Reference" "R" (at 0 0 0)) ${pins}))
    ${resistor('R1', 10.16)} ${resistor('R2', 20.32)} (wire (pts (xy 10.16 16.51) (xy 20.32 16.51))) (text "x" (at 0 0 0)))`);

  it('フェンスに直して確かめ、直した中身と写さなかった物を返す。ファイルは書かない', () => {
    const { doc, context } = readLocal(path, null, root);
    const { text, report } = checkDocument(doc, context);
    expect(report.figures[0]?.errors).toEqual([]);
    expect(report.figures[0]?.netlist.map(({ refs }) => refs)).toContainEqual(['R1.1', 'R2.1']);
    expect(report.converted).toContain('R1: kicad');
    expect(text).toContain(`\`\`\`circuit\n${report.converted?.trimEnd() ?? ''}\n\`\`\``);
    expect(report.notes.join('\n')).toMatch(/注釈の字は写しません[\s\S]*記号 1 個は、図面の中の物/);
    expect(readdirSync(root)).toEqual(['amp.kicad_sch']);
  });

  it('長すぎる中身は返さず、そう言う', () => {
    const { doc, context } = readLocal(path, null, root);
    const { text, report } = checkDocument(doc, { ...context, converted: 'x'.repeat(LIMITS.convertedChars + 1) });
    expect(report.converted).toBeUndefined();
    expect(text).toContain('長いので返しません');
  });

  it('読めない図面と、回路図でない種類は断る', () => {
    writeFileSync(join(root, 'bad.kicad_sch'), '(kicad_pcb)');
    expect(() => readLocal(join(root, 'bad.kicad_sch'), null, root)).toThrow('KiCad の回路図');
    rmSync(join(root, 'bad.kicad_sch'));
    expect(() => readLocal(path, 'perfboard', root)).toThrow('circuit');
  });
});
