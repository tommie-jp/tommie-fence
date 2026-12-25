import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { guardTerminal, printable, writeOutput } from './output.ts';

describe('writeOutput (図の書き出し)', () => {
  let root = '';
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'write-output-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('新しいファイルを作り、前からあるファイルは書き直す', () => {
    const path = join(root, 'doc.svg');
    writeOutput(path, '<svg>1</svg>\n');
    expect(readFileSync(path, 'utf8')).toBe('<svg>1</svg>\n');
    writeOutput(path, '<svg/>\n');
    expect(readFileSync(path, 'utf8')).toBe('<svg/>\n');
  });

  test('書く先がリンクなら書かず、リンクの先のファイルを変えない', () => {
    mkdirSync(join(root, 'victim'));
    const target = join(root, 'victim', 'important.txt');
    writeFileSync(target, '大事な物');
    const link = join(root, 'doc.svg');
    symlinkSync(target, link);
    expect(() => writeOutput(link, '<svg/>')).toThrow('シンボリックリンクなので、書き出しません');
    expect(readFileSync(target, 'utf8')).toBe('大事な物');
  });

  test('先の無いリンクでも書かず、リンクの先にファイルを作らない', () => {
    const target = join(root, 'created-by-link.txt');
    const link = join(root, 'doc.svg');
    symlinkSync(target, link);
    expect(() => writeOutput(link, '<svg/>')).toThrow('シンボリックリンクなので、書き出しません');
    expect(existsSync(target)).toBe(false);
  });
});

describe('printable と guardTerminal (端末への表示)', () => {
  test('端末を操る字を ? に替え、改行・タブ・日本語は残す', () => {
    expect(printable('a\u001b]0;乗っ取り\u0007b\rc\u202ed')).toBe('a?]0;乗っ取り?b?c?d');
    expect(printable('回路図 (3 行目)\n\tR1 → 出口')).toBe('回路図 (3 行目)\n\tR1 → 出口');
  });

  test('guardTerminal を掛けた後は、どの出口の字も無害にして出す。字でない物は触らない', () => {
    const said: unknown[][] = [];
    const speaker = {
      log: (...parts: unknown[]): void => void said.push(['log', ...parts]),
      error: (...parts: unknown[]): void => void said.push(['error', ...parts]),
      warn: (...parts: unknown[]): void => void said.push(['warn', ...parts]),
    };
    guardTerminal(speaker);
    speaker.log('evil\u001b[2Kname.md (1 行目)', 3);
    speaker.error('x\u0007');
    speaker.warn('y\u009b');
    expect(said).toEqual([['log', 'evil?[2Kname.md (1 行目)', 3], ['error', 'x?'], ['warn', 'y?']]);
  });
});
