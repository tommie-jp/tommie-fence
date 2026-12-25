import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCardsFor } from 'part-card/node';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { compileCircuit, extractCircuitFences } from '../core/index.ts';
import { exportSchematic, importSchematic } from './kicadFiles.ts';

const PINS = '(symbol "R2_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "~") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "~") (number "2")))';
const SHEET = `(kicad_sch (version 20250114) (generator "eeschema") (lib_symbols (symbol "Mine:R2"
  (property "Reference" "R" (at 0 0 0)) (property "Value" "R2" (at 0 0 0)) ${PINS}))
  (symbol (lib_id "Mine:R2") (at 10.16 20.32 0) (unit 1) (property "Reference" "R1" (at 0 0 0)) (property "Value" "1k" (at 0 0 0))))`;
const PLACE = join('.tommie-fence', 'kicad', 'Mine.kicad_symdir', 'R2.kicad_sym');

let root = '';
let sub = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kicad-files-'));
  sub = join(root, 'sub');
  mkdirSync(sub);
  writeFileSync(join(sub, 'amp.kicad_sch'), SHEET);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('importSchematic', () => {
  test('上のフォルダに置き場があれば、記号はそこへ写す (隣に新しい置き場を作ると、上の部品カードが見えなくなる)', () => {
    mkdirSync(join(root, '.tommie-fence', 'parts'), { recursive: true });

    const { target, problems } = importSchematic(join(sub, 'amp.kicad_sch'));

    expect(problems).toEqual([]);
    expect(existsSync(join(root, PLACE))).toBe(true);
    expect(existsSync(join(sub, '.tommie-fence'))).toBe(false);
    const [fence] = extractCircuitFences(readFileSync(target ?? '', 'utf8'));
    expect(compileCircuit(fence?.source ?? '', { cards: loadCardsFor(target ?? '')?.table }).errors).toEqual([]);
  });

  test('stop より上の置き場は使わない', () => {
    mkdirSync(join(root, '.tommie-fence', 'parts'), { recursive: true });
    importSchematic(join(sub, 'amp.kicad_sch'), { stop: sub });
    expect(existsSync(join(sub, PLACE))).toBe(true);
    expect(existsSync(join(root, PLACE))).toBe(false);
  });

  test('置き場に中身の違う同じ名前の記号があれば、別の名前で写し、図もその名前で描く', () => {
    importSchematic(join(sub, 'amp.kicad_sch'));
    const first = readFileSync(join(sub, PLACE), 'utf8');
    writeFileSync(join(sub, 'two.kicad_sch'), SHEET.replace('(number "2")', '(number "3")'));

    const { target, problems, notices } = importSchematic(join(sub, 'two.kicad_sch'));

    expect(problems).toEqual([]);
    expect(notices.map(({ message }) => message).join()).toContain('Mine/R2_2');
    expect(readFileSync(join(sub, PLACE), 'utf8')).toBe(first);
    const [fence] = extractCircuitFences(readFileSync(target ?? '', 'utf8'));
    expect(fence?.source).toContain('Mine/R2_2');
    expect(readFileSync(join(sub, PLACE.replace('R2.', 'R2_2.')), 'utf8')).toContain('(number "3")');
    expect(compileCircuit(fence?.source ?? '', { cards: loadCardsFor(target ?? '')?.table }).errors).toEqual([]);
  });

  test('置き場がフォルダの中を指すリンクなら、その先に写す。外を指すリンクには書かない', () => {
    mkdirSync(join(root, 'shared', 'parts'), { recursive: true });
    symlinkSync('shared', join(root, '.tommie-fence'));
    expect(importSchematic(join(sub, 'amp.kicad_sch')).problems).toEqual([]);
    expect(existsSync(join(root, 'shared', 'kicad', 'Mine.kicad_symdir', 'R2.kicad_sym'))).toBe(true);

    const outside = mkdtempSync(join(tmpdir(), 'kicad-outside-'));
    symlinkSync(outside, join(sub, '.tommie-fence'));
    writeFileSync(join(sub, 'two.kicad_sch'), SHEET);
    try {
      importSchematic(join(sub, 'two.kicad_sch'), { stop: sub });
    } catch { /* リンクなので書かない、と投げてよい */ }
    expect(readdirSync(outside)).toEqual([]);
    rmSync(outside, { recursive: true });
  });

  test('先に .md があれば何も書かず、そう言う', () => {
    writeFileSync(join(sub, 'amp.md'), '手で書いた物');
    const { target, problems } = importSchematic(join(sub, 'amp.kicad_sch'));
    expect(target).toBeNull();
    expect(problems).toMatchObject([{ isTaken: true }]);
    expect(existsSync(join(sub, '.tommie-fence'))).toBe(false);
  });

  test('読めない図面は理由を返す', () => {
    writeFileSync(join(sub, 'bad.kicad_sch'), '(kicad_sch');
    expect(importSchematic(join(sub, 'bad.kicad_sch'))).toMatchObject({ target: null, errors: [{ message: expect.any(String) }] });
  });
});

describe('細工した図面とファイルの名前', () => {
  test.each(['555', 'null', 'true', '1e3', '~'])('%s.kicad_sch を取り込んだ図も読める', (name) => {
    writeFileSync(join(sub, `${name}.kicad_sch`), SHEET);
    const { target } = importSchematic(join(sub, `${name}.kicad_sch`));
    const [fence] = extractCircuitFences(readFileSync(target ?? '', 'utf8'));
    expect(compileCircuit(fence?.source ?? '', { cards: loadCardsFor(target ?? '')?.table }).errors).toEqual([]);
  });

  test('通常のファイルでない物は読まない', () => {
    // Windows には `/dev/zero` が無いので、フォルダで確かめる。
    mkdirSync(join(sub, 'z.kicad_sch'));
    expect(importSchematic(join(sub, 'z.kicad_sch')).problems[0]?.message).toContain('通常のファイルではありません');
  });

  test('長すぎる記号の名前は、写さないことを言って .md は書く', () => {
    writeFileSync(join(sub, 'long.kicad_sch'), SHEET.replaceAll('R2', 'a'.repeat(300)));
    const { target, problems } = importSchematic(join(sub, 'long.kicad_sch'));
    expect(target).not.toBeNull();
    expect(problems[0]?.message).toContain('ファイルの名前にできない');
  });

  test('.md が切れたリンクなら、記号も書かない', () => {
    symlinkSync(join(root, 'none'), join(sub, 'amp.md'));
    expect(importSchematic(join(sub, 'amp.kicad_sch')).target).toBeNull();
    expect(existsSync(join(sub, '.tommie-fence'))).toBe(false);
  });
});

describe('exportSchematic', () => {
  const job = (stem: string) => ({ source: 'parts:\n  R1: resistor 1,1 3,1 1k\n', stem, directory: sub });

  test('書いた場所を返し、KiCad で保存した図面には触らない', () => {
    expect(exportSchematic(job('new')).target).toBe(join(sub, 'new.kicad_sch'));
    expect(exportSchematic(job('amp'))).toMatchObject({ target: null, problems: [{ isTaken: true }] });
    expect(readFileSync(join(sub, 'amp.kicad_sch'), 'utf8')).toBe(SHEET);
  });
});
