import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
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
