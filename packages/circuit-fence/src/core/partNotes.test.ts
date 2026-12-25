import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { renderPalette } from './edit/palette.ts';
import { compileCircuit } from './index.ts';
import { notedPartTypes, partNoteOf } from './partNotes.ts';
import { partTypeNames } from './parts.ts';

const SYNTAX = readFileSync(new URL('../../docs/01-syntax.md', import.meta.url), 'utf8');

describe('似た部品の選び方', () => {
  test.each(notedPartTypes())('%s: 短く、両方の言葉があり、文法リファレンスと同じ', (type) => {
    const [ja, en] = [partNoteOf(type), partNoteOf(type, 'en')];

    expect([...(ja ?? '')].length).toBeGreaterThan(0);
    expect([...(ja ?? '')].length).toBeLessThanOrEqual(80);
    expect(en).toMatch(/^[\x20-\x7eΩ→]+$/);
    expect(SYNTAX).toContain(`| \`${type}\` | ${ja} |`);
  });

  test('says in the note only kinds that exist', () => {
    const kinds = new Set(partTypeNames());
    for (const type of notedPartTypes()) {
      for (const name of partNoteOf(type)?.match(/\b(?:speaker|earphone|buzzer)[a-z-]*/g) ?? []) expect(kinds.has(name), name).toBe(true);
    }
  });

  test('has nothing to say about a kind nobody mixes up, or an inherited word', () => {
    expect(partNoteOf('resistor')).toBeNull();
    expect(partNoteOf('constructor')).toBeNull();
  });

  test('shows in the palette, never in the figure', () => {
    const note = partNoteOf('earphone-crystal') ?? '';

    expect(renderPalette()).toContain(`title="クリスタルイヤホン (earphone-crystal)\n${note}"`);
    expect(compileCircuit('parts:\n  EAR: earphone-crystal 1,1 1,3 20n\n').svg).not.toContain('ゲルマラジオ');
  });
});
