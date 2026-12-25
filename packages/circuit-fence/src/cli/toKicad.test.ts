import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { parseArgs } from './args.ts';
import { toKicad } from './toKicad.ts';

const SOURCE = 'parts:\n  R1: kicad 5,5 Device/R 1k\n';
let directory = '';
let said: string[] = [];
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'to-kicad-'));
  said = [];
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation((text: unknown) => { said.push(String(text)); });
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});
const run = (source = SOURCE): number => toKicad({ source, stem: 'amp', directory, label: 'amp', line: 0 }, undefined);
const schematic = (): string => join(directory, 'amp.kicad_sch');

describe('circuit-fence to-kicad', () => {
  test('図面とプロジェクトを書き、自分の書いた図面は書き直す', () => {
    expect(run()).toBe(0);
    expect(readFileSync(schematic(), 'utf8')).toContain('(reference "R1")');
    expect(JSON.parse(readFileSync(join(directory, 'amp.kicad_pro'), 'utf8'))).toMatchObject({ meta: { filename: 'amp.kicad_pro' } });
    expect(run(SOURCE.replace('1k', '2k'))).toBe(0);
    expect(readFileSync(schematic(), 'utf8')).toContain('"2k"');
  });

  test('KiCad で保存した図面と、あるプロジェクトのファイルは上書きしない', () => {
    writeFileSync(schematic(), '(kicad_sch (version 20250114) (generator "eeschema"))');
    expect(run()).toBe(1);
    expect(readFileSync(schematic(), 'utf8')).toContain('eeschema');
    rmSync(schematic());
    writeFileSync(join(directory, 'amp.kicad_pro'), '手で書いた物');
    expect(run()).toBe(0);
    expect(readFileSync(join(directory, 'amp.kicad_pro'), 'utf8')).toBe('手で書いた物');
  });

  test('リンクの先へは書かない', () => {
    const outside = join(directory, 'outside');
    symlinkSync(outside, schematic());
    expect(() => run()).toThrow('シンボリックリンク');
    symlinkSync(outside, join(directory, 'amp.kicad_pro'));
    expect(existsSync(outside)).toBe(false);
  });

  test('書き出せない図は理由を言い、何も書かない', () => {
    expect(run('parts:\n  R1: kicad 5,5 Device/R 1k\n  C1: kicad 5,5 Device/C 1u\n')).toBeGreaterThan(0);
    expect(said.join()).toContain('KiCad ではつながります');
    expect(existsSync(schematic())).toBe(false);
  });

  test('動詞は render と同じに読み、旗を立てる', () => {
    const parsed = parseArgs(['to-kicad', 'a.md', '--out', 'x']);
    expect(parsed.ok && parsed.value.flags.has('to-kicad')).toBe(true);
  });
});
