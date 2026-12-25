import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCardsFor } from 'part-card/node';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { compileCircuit, extractCircuitFences } from '../core/index.ts';
import { fromKicad } from './fromKicad.ts';

const SHEET = `(kicad_sch (version 20250114) (lib_symbols (symbol "Mine:R2"
  (property "Reference" "R" (at 0 0 0)) (property "Value" "R2" (at 0 0 0))
  (symbol "R2_1_1" (pin passive line (at 0 3.81 270) (length 1.27) (name "~") (number "1")) (pin passive line (at 0 -3.81 90) (length 1.27) (name "~") (number "2")))))
  (symbol (lib_id "Mine:R2") (at 10.16 20.32 0) (unit 1) (property "Reference" "R1" (at 0 0 0)) (property "Value" "1k" (at 0 0 0)))
  (symbol (lib_id "Mine:R2") (at 20.32 20.32 0) (unit 1) (property "Reference" "R2" (at 0 0 0)) (property "Value" "2k" (at 0 0 0)))
  (wire (pts (xy 10.16 16.51) (xy 20.32 16.51))))`;

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'from-kicad-'));
  writeFileSync(join(folder, 'amp.kicad_sch'), SHEET);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

describe('circuit-fence from-kicad', () => {
  test('書いた .md は、隣に写した記号で描ける', () => {
    expect(fromKicad([join(folder, 'amp.kicad_sch')])).toBe(0);
    const [fence] = extractCircuitFences(readFileSync(join(folder, 'amp.md'), 'utf8'));
    const { errors, netlist } = compileCircuit(fence?.source ?? '', { cards: loadCardsFor(join(folder, 'amp.md'))?.table });
    expect(errors).toEqual([]);
    expect(netlist.map(({ refs }) => refs)).toContainEqual(['R1.1', 'R2.1']);
  });

  test('既にある .md は上書きしない', () => {
    writeFileSync(join(folder, 'amp.md'), '手で書いた物');
    expect(fromKicad([join(folder, 'amp.kicad_sch')])).toBe(1);
    expect(readFileSync(join(folder, 'amp.md'), 'utf8')).toBe('手で書いた物');
  });

  test('--out で分けた先に書く', () => {
    expect(fromKicad([join(folder, 'amp.kicad_sch'), '--out', join(folder, 'out')])).toBe(0);
    expect(existsSync(join(folder, 'out', '.tommie-fence', 'kicad', 'Mine.kicad_symdir', 'R2.kicad_sym'))).toBe(true);
  });

  test.each([[[]], [['a.md']], [['none.kicad_sch']]])('読めない指定 %j は 0 以外で終わる', (args) => {
    expect(fromKicad(args)).not.toBe(0);
  });
});
