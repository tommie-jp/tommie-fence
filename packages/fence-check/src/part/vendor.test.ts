import { afterEach, beforeEach, expect, test } from 'vitest';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vendorMain } from './vendor.ts';

/** `part-card vendor-kicad` (52 の docs/197 の段 B1)。 */

const LIB = '(kicad_symbol_lib (symbol "X1" (symbol "X1_1_1" (pin input line (at 0 0 0) (length 2.54) (name "A") (number "1")) (pin input line (at 0 2 0) (length 2.54) (name "") (number "2")))) (symbol "LOGO" (symbol "LOGO_0_0")))';
let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vendor-'));
  writeFileSync(join(root, 'My.kicad_sym'), LIB);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const run = (...argv: string[]): { readonly code: number; readonly said: string } => {
  const lines: string[] = [];
  const code = vendorMain(argv, (line: string) => lines.push(line), (line: string) => lines.push(line), root);
  return { code, said: lines.join('\n') };
};

test('写して、図に書く行とピンの呼び名を言う', () => {
  const { code, said } = run('X1', '--from', join(root, 'My.kicad_sym'));
  expect(code).toBe(0);
  expect(existsSync(join(root, '.tommie-fence', 'kicad', 'My.kicad_symdir', 'X1.kicad_sym'))).toBe(true);
  expect(said).toContain('図に書く行: U1: kicad 5,4 My/X1');
  expect(said).toContain('ピンの呼び名: 1=A');
  expect(said).toContain('番号だけで指すピン: 2');
});

test('ピンの無い記号は写さない', () => {
  const { code, said } = run('LOGO', '--from', join(root, 'My.kicad_sym'));
  expect(code).toBe(1);
  expect(said).toContain('ピンがありません');
  expect(existsSync(join(root, '.tommie-fence'))).toBe(false);
});

test('内蔵の記号は写さなくてよいと言い、書き方の誤りは 2 を返す', () => {
  writeFileSync(join(root, 'Timer.kicad_sym'), LIB.replaceAll('X1', 'NE555P'));
  expect(run('Timer/NE555P', '--from', root)).toEqual({ code: 0, said: 'Timer/NE555P: 内蔵の記号なので、写さなくても描けます' });
  expect(run().code).toBe(2);
  expect(run('X1', '--bad').code).toBe(2);
});
