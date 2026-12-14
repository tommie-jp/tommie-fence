import { describe, expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';
import { parseFence } from './parser/parseFence.ts';
import { spellPart } from './write/spellPart.ts';

/**
 * ボードに載った部品 (52 の docs/170。breadboard と同じ決め)。`U1: tang-nano-9k c3` は 1 番が l3、2 番が l4、3 番が l5。
 */
const fence = (...lines: string[]): string => ['board: 40x20', ...lines, ''].join('\n');
const messages = (list: readonly { readonly message: string }[]): string => list.map((one) => one.message).join('\n');

describe('onboard parts of a board on a perfboard', () => {
  test('draws the front parts by default, and only what onboard= names when it is written', () => {
    const plain = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3'));
    expect(plain.errors).toEqual([]);
    expect(plain.svg).toContain('>S1<');
    expect(plain.svg).not.toContain('TF (裏)');

    const chosen = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF'));
    expect(chosen.errors).toEqual([]);
    expect(chosen.svg).toContain('TF (裏)');
    expect(chosen.svg).not.toContain('>S1<');
  });

  test('marks the back slot in the figure language (lang: en, or the lang option)', () => {
    const yaml = renderPerfboard(['lang: en', fence('parts:', '  U1: tang-nano-9k c3 onboard=TF')].join('\n'));
    expect(yaml.errors).toEqual([]);
    expect(yaml.svg).toContain('TF (back)');
    expect(yaml.svg).not.toContain('裏');
    expect(renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF'), { lang: 'en' }).svg).toContain('TF (back)');
  });

  test('refuses an unknown name with the names it knows', () => {
    expect(messages(renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=SD')).errors)).toContain('S1 S2 LED TF none');
  });

  test('tells when a wire ends in the hole of a header pin an onboard part also uses', () => {
    const { errors, notices } = renderPerfboard(fence('parts:', '  U1: tang-nano-9k c3 onboard=none', 'wires:', '  - l5 -- a30 green'));
    expect(errors).toEqual([]);
    expect(messages(notices)).toContain('U1.IO36 はボードに載った TF にもつながっています');
    expect(messages(notices)).not.toContain('U1.IO37');
  });

  test('adds the note of the onboard part: pin 3 (IO75) of the 20K is the BOOT of the BL616', () => {
    // 20K を c3 に置くと、3 番 (IO75) の穴は k5。
    const { errors, notices } = renderPerfboard(fence('parts:', '  U1: tang-nano-20k c3 onboard=none', 'wires:', '  - k5 -- a30 green'));
    expect(errors).toEqual([]);
    expect(messages(notices)).toContain('U1.IO75 はボードに載った UPDATE にもつながっています');
    expect(messages(notices)).toContain('BL616 の起動の切り替え (BOOT)');
  });

  test('keeps onboard= when the part line is written back', () => {
    const part = parseFence(fence('parts:', '  U1: tang-nano-9k c3 onboard=TF')).doc.parts[0];
    expect(part === undefined ? null : spellPart(part)).toBe('U1: tang-nano-9k c3 onboard=TF');
  });
});
