import { expect, test } from 'vitest';
import { embedKicadSymbol } from './embed.ts';

const library = (block: string): string => `(kicad_symbol_lib (version 1)\n${block}\n)\n`;
const FILES: Readonly<Record<string, string>> = {
  Base: library('(symbol "Base"\n (pin_names (offset 1))\n (symbol "Base_1_1" (pin input line (number "1"))))'),
  Child: library('(symbol "Child" (extends "Base") (property "Value" "Child"))'),
  Loop: library('(symbol "Loop" (extends "Loop"))'),
};
const source = (name: string): string | null => FILES[name] ?? null;

test('名前だけを「ライブラリ:記号」に替え、中の字はそのまま', () => {
  expect(embedKicadSymbol('My/Base', source)).toBe('(symbol "My:Base"\n (pin_names (offset 1))\n (symbol "Base_1_1" (pin input line (number "1"))))');
});

test('派生の記号は、親の字を子の名前で埋める', () => {
  expect(embedKicadSymbol('My/Child', source)).toBe('(symbol "My:Child"\n (pin_names (offset 1))\n (symbol "Child_1_1" (pin input line (number "1"))))');
});

test.each(['My/None', 'My/Loop'])('%s は null', (ref) => {
  expect(embedKicadSymbol(ref, source)).toBeNull();
});

test('KiCad 9 の読めない語を落とし、引用符の中の字は触らない', () => {
  const text = library('(symbol "New"\n (in_pos_files yes) (duplicate_pin_numbers_are_jumpers no)\n (property "A" "(show_name yes)" (show_name no) (do_not_autoplace))\n (body_styles "A (1)" "B") (jumper_pin_groups ("1" "2") ("3" "4")))');
  expect(embedKicadSymbol('My/New', () => text)).toBe('(symbol "My:New"\n (property "A" "(show_name yes)"))');
});

test('長い空白のある記号でも、時間が掛け算で増えない', () => {
  const text = library(`(symbol "New"${' '.repeat(200_000)}x)`);
  const start = performance.now();
  embedKicadSymbol('My/New', () => text);
  expect(performance.now() - start).toBeLessThan(1000);
});
