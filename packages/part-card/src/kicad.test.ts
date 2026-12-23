import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardKicad, withCardsUsed } from 'fence-kit';
import { readKicadPins } from './kicadPins.ts';
import { cardIssueLines, findCardDir, loadCardDir, loadCardsFor, takeKicadSymbol, writeKicadSymbol } from './node.ts';

/** 手元へ写した KiCad の記号 (52 の docs/197 の期 B)。記号は手で書いた物だけ (KiCad の字を MIT の側に入れない)。 */

const CHILD = '\t(symbol "CHILD"\n\t\t(extends "BASE")\n\t)';
const BASE = '\t(symbol "BASE"\n\t\t(symbol "BASE_1_1"\n\t\t\t(pin input line (at 0 0 0) (length 2.54) (name "~{EN}") (number "1"))\n\t\t)\n\t)';
const lib = (...symbols: string[]): string => `(kicad_symbol_lib\n\t(version 20251024)\n${symbols.join('\n')}\n)\n`;

let root = '';
let kicad = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kicad-dir-'));
  kicad = join(root, '.tommie-fence', 'kicad');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const put = (path: string, text: string): string => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
  return path;
};
const taken = (ref: string, from: string) => {
  const read = takeKicadSymbol(ref, [from]);
  if (!read.ok) throw new Error(read.error);
  return read;
};

describe('takeKicadSymbol', () => {
  test('単一ファイルと 1 記号 1 ファイルのどちらからも、親ごと同じ字を取る', () => {
    put(join(root, 'one', 'My.kicad_sym'), lib(CHILD, BASE));
    put(join(root, 'many', 'My.kicad_symdir', 'CHILD.kicad_sym'), lib(CHILD));
    put(join(root, 'many', 'My.kicad_symdir', 'BASE.kicad_sym'), lib(BASE));

    const single = taken('My/CHILD', join(root, 'one'));
    expect(single.files.map((file) => file.name)).toEqual(['CHILD', 'BASE']);
    expect(taken('My/CHILD', join(root, 'many')).files.map((file) => file.name)).toEqual(['CHILD', 'BASE']);
    expect(taken('CHILD', join(root, 'one', 'My.kicad_sym')).files).toEqual(single.files);
  });

  test.each([
    ['My/NONE', 'My: 記号 NONE がありません'], ['Other/X', 'ライブラリ Other が'], ['../../etc/passwd', '記号は「ライブラリ/記号」で書きます'], ['..', '記号は「ライブラリ/記号」で書きます'], ['CHILD', 'ライブラリの名前も書きます'],
  ])('%s は理由を言って断る', (ref, said) => {
    put(join(root, 'one', 'My.kicad_sym'), lib(CHILD, BASE));
    const read = takeKicadSymbol(ref, [join(root, 'one')]);
    expect(read.ok ? '' : read.error).toContain(said);
  });
});

describe('writeKicadSymbol', () => {
  test('写して注意書きを添え、違う写しは force のときだけ上書きする', () => {
    put(join(root, 'My.kicad_sym'), lib(CHILD, BASE));
    const child = join(kicad, 'My.kicad_symdir', 'CHILD.kicad_sym');
    const states = (force: boolean) => writeKicadSymbol(kicad, taken('CHILD', join(root, 'My.kicad_sym')), force).map((file) => file.state);

    expect(states(false)).toEqual(['new', 'new']);
    expect(readFileSync(join(kicad, 'NOTICE.md'), 'utf8')).toContain('CC-BY-SA 4.0');
    expect(states(false)).toEqual(['same', 'same']);
    writeFileSync(child, 'mine');
    expect(states(false)).toEqual(['kept', 'same']);
    expect(readFileSync(child, 'utf8')).toBe('mine');
    expect(states(true)).toEqual(['changed', 'same']);
  });

  test('置き場の外を指すリンクへは書かない', () => {
    put(join(root, 'My.kicad_sym'), lib(BASE));
    const outside = mkdtempSync(join(tmpdir(), 'kicad-out-'));
    mkdirSync(kicad, { recursive: true });
    symlinkSync(outside, join(kicad, 'My.kicad_symdir'));
    expect(() => writeKicadSymbol(kicad, taken('BASE', join(root, 'My.kicad_sym')), true)).toThrow('リンクなので書きません');
    expect(existsSync(join(outside, 'BASE.kicad_sym'))).toBe(false);
    rmSync(outside, { recursive: true, force: true });
  });
});

test('切れたリンクの先に、ファイルを作らない', () => {
  put(join(root, 'My.kicad_sym'), lib(BASE));
  const victim = join(root, 'victim');
  mkdirSync(join(kicad, 'My.kicad_symdir'), { recursive: true });
  symlinkSync(victim, join(kicad, 'NOTICE.md'));
  expect(() => writeKicadSymbol(kicad, taken('BASE', join(root, 'My.kicad_sym')), true)).toThrow('リンクなので書きません');
  rmSync(join(kicad, 'NOTICE.md'));
  symlinkSync(victim, join(kicad, 'My.kicad_symdir', 'BASE.kicad_sym'));
  expect(() => writeKicadSymbol(kicad, taken('BASE', join(root, 'My.kicad_sym')), true)).toThrow('リンクなので書きません');
  expect(existsSync(victim)).toBe(false);
});

describe('置き場を読む', () => {
  test('切れたリンクや輪があっても、ほかの記号と部品カードは読む', () => {
    put(join(kicad, 'My.kicad_symdir', 'BASE.kicad_sym'), lib(BASE));
    symlinkSync(join(root, 'gone'), join(kicad, 'My.kicad_symdir', 'GONE.kicad_sym'));
    symlinkSync(join(kicad, 'Loop.kicad_symdir'), join(kicad, 'Loop.kicad_symdir'));
    const read = loadCardDir(join(root, '.tommie-fence', 'parts'));
    expect(Object.keys(read.table.kicad ?? {})).toEqual(['My/BASE']);
    expect(read.kicadIssues).toHaveLength(2);
  });

  test('置き場そのものが外を指すリンクなら、部品カードだけを読む', () => {
    const outside = mkdtempSync(join(tmpdir(), 'kicad-out-'));
    put(join(outside, 'My.kicad_symdir', 'BASE.kicad_sym'), lib(BASE));
    mkdirSync(join(root, '.tommie-fence', 'parts'), { recursive: true });
    symlinkSync(outside, kicad);
    const read = loadCardDir(join(root, '.tommie-fence', 'parts'));
    expect(read.table.kicad).toBeUndefined();
    expect(cardIssueLines(read).join('\n')).toContain('外を指すリンクなので読みません');
    rmSync(outside, { recursive: true, force: true });
  });

  test('部品カードが無くても記号だけの置き場を見つけ、親を辿って読める', () => {
    put(join(kicad, 'My.kicad_symdir', 'CHILD.kicad_sym'), lib(CHILD));
    put(join(kicad, 'My.kicad_symdir', 'BASE.kicad_sym'), lib(BASE));
    const file = put(join(root, 'docs', 'a.md'), '');

    expect(findCardDir(file)).toBe(join(root, '.tommie-fence', 'parts'));
    const read = loadCardsFor(file);
    const { value, used } = withCardsUsed(read?.table, () => cardKicad('My/CHILD')?.result);
    expect(value?.ok === true && value.value.pins.map((pin) => pin.name)).toEqual(['~{EN}']);
    expect(used).toEqual(['My/CHILD']);
    expect(cardKicad('My/CHILD')).toBeUndefined();
  });

  test('単一ファイルのライブラリと外を指すリンクは、読まずに言う', () => {
    put(join(kicad, 'Big.kicad_sym'), lib(BASE));
    mkdirSync(join(kicad, 'My.kicad_symdir'));
    put(join(root, 'outside.txt'), '外のファイル');
    symlinkSync(join(root, 'outside.txt'), join(kicad, 'My.kicad_symdir', 'X.kicad_sym'));
    const read = loadCardDir(join(root, '.tommie-fence', 'parts'));
    expect(read.table.kicad).toBeUndefined();
    expect(cardIssueLines(read).join('\n')).toContain('part-card vendor-kicad <記号> --from');
    expect(cardIssueLines(read).join('\n')).toContain('X.kicad_sym:1: お知らせ: 置き場の外を指すリンクなので読みません');
  });

  test('ピンの名前の上書きを、記号の隣から読む', () => {
    put(join(kicad, 'My.kicad_symdir', 'BASE.kicad_sym'), lib(BASE));
    put(join(kicad, 'My.kicad_symdir', 'BASE.pins.yaml'), 'source: 手で書いた試験\npins:\n  1: ENABLE\n');
    const read = loadCardDir(join(root, '.tommie-fence', 'parts'));
    expect(read.table.kicad?.['My/BASE']?.pins).toEqual({ 1: 'ENABLE' });
  });
});

describe('readKicadPins', () => {
  test.each([
    ['pins:\n  1: A\n', 1, 'source: がありません'], ['source: s\npins:\n  1: A\n  2: "0"\n', 4, '2 番の名前 0 は書けません'],
    ['source: s\npin:\n  1: A\n', 2, 'pin: という欄はありません'], ['source: s\npins: [A]\n', 2, '「番号: 名前」'], ['a: [', 1, 'YAML として読めません'],
  ])('誤りは行番号つきで言い、使わない', (text, line, said) => {
    const read = readKicadPins(text);
    expect(read.pins).toBeNull();
    expect(read.problems.some((problem) => problem.line === line && problem.message.includes(said)), JSON.stringify(read.problems)).toBe(true);
  });
});
