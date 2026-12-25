import { describe, expect, test } from 'vitest';
import { advanceEm, advanceOf, labelText, plainText, supplyText, unitText, valueText } from './figureText.ts';

describe('字の幅 (字送りの表)', () => {
  test('reads the advance of a letter from the table of the font', () => {
    expect(advanceOf('V')).toBe(0.575);
    expect(advanceOf('I')).toBe(0.293);
    expect(advanceOf('Ω')).toBe(0.758);
  });

  test('counts a full-width character as one em', () => {
    expect(advanceOf('電')).toBe(1);
    expect(advanceOf('ア')).toBe(1);
    expect(advanceOf('𠮷')).toBe(1);
  });

  test('counts half-width kana as half an em', () => {
    expect(advanceOf('ｱ')).toBe(0.5);
  });

  test('adds the advances of a text', () => {
    expect(advanceEm('10 kΩ')).toBeCloseTo(0.555 + 0.555 + 0.224 + advanceOf('k') + 0.758, 6);
    expect(advanceEm('')).toBe(0);
  });

  test('gives narrow letters less room than wide ones, which a flat estimate could not', () => {
    expect(advanceEm('ill')).toBeLessThan(advanceEm('WMW') / 2);
  });
});

describe('素の字', () => {
  test('keeps the text and escapes what it writes into the SVG', () => {
    const text = plainText('<R&D>');

    expect(text.text).toBe('<R&D>');
    expect(text.markup).toBe('&lt;R&amp;D&gt;');
    expect(text.em).toBeCloseTo(advanceEm('<R&D>'), 3);
  });
});

describe('ラベルの字', () => {
  test('sets the first letter as the body and the rest as a subscript', () => {
    const text = labelText('R1', 'R1');

    expect(text.text).toBe('R1');
    expect(text.markup).toBe('R<tspan dy="0.262em" font-size="80%">1</tspan>');
    // 添字は 8 割の大きさなので、幅もその分だけ。
    expect(text.em).toBeCloseTo(advanceOf('R') + advanceOf('1') * 0.8, 3);
  });

  test('leaves a single letter without a tspan', () => {
    expect(labelText('R', 'R').markup).toBe('R');
  });

  test('writes a text that needs the loaded font as it is, with no subscript', () => {
    const text = labelText('負荷', 'R1');

    expect(text.markup).toBe('負荷');
    expect(text.em).toBe(2);
  });

  test('reads a subscript written in math', () => {
    expect(labelText('$V_{in}$', 'V1').markup).toBe('V<tspan dy="0.262em" font-size="80%">in</tspan>');
    expect(labelText('$V_{in}$', 'V1').text).toBe('Vin');
  });

  test('returns to the baseline after a subscript', () => {
    // 下げた分 (本体の 0.21 em) だけ、次の本体の字で上げ直す。
    expect(labelText('$R_1C$', 'R1').markup)
      .toBe('R<tspan dy="0.262em" font-size="80%">1</tspan><tspan dy="-0.21em">C</tspan>');
  });

  test('sets a subscript of a subscript one step smaller and lower', () => {
    expect(labelText('$V_{a_b}$', 'V1').markup)
      .toBe('V<tspan dy="0.262em" font-size="80%">a</tspan><tspan dy="0.234em" font-size="64%">b</tspan>');
  });

  test('writes the letters of \\mathrm as they are, since the figure is upright anyway', () => {
    expect(labelText('$\\mathrm{SW}$', 'S1').markup).toBe('SW');
  });

  test('puts the dot of a phasor right over its letter, and keeps the advance of the letter alone', () => {
    const text = labelText('$\\dot{V}$', 'V1');
    const half = advanceOf('V') / 2;

    // 点 (ピリオド) を字の真ん中の上へ進めて描き、本体はそこから戻して描く。
    expect(text.markup).toBe(
      `<tspan dx="${Math.round((half - 0.139) * 1000) / 1000}em" dy="-0.83em">.</tspan>`
      + `<tspan dx="${Math.round(-(half + 0.139) * 1000) / 1000}em" dy="0.83em">V</tspan>`,
    );
    expect(text.text).toBe('V');
    expect(text.em).toBe(advanceOf('V'));
  });

  test('keeps the subscript in place after a dotted letter', () => {
    expect(labelText('$\\dot{V}_1$', 'V1').markup).toMatch(/>V<\/tspan><tspan dy="0\.262em" font-size="80%">1<\/tspan>$/);
  });

  test('falls back to the id when the math cannot be read', () => {
    expect(labelText('$\\frac{1}{2}$', 'R1').text).toBe('R1');
  });

  test('never lets a tag through from what the writer wrote', () => {
    expect(labelText('<b>', 'R1').markup).toBe('&lt;b&gt;');
    expect(labelText('a<tspan>', 'R1').markup).not.toContain('<tspan>');
  });
});

describe('値の字', () => {
  test('adds the unit of the kind to a number with a prefix', () => {
    expect(valueText('10k', '\\Omega', { digits: '10', prefix: 'k', rest: '' }).text).toBe('10 kΩ');
    expect(valueText('100n', '\\mathrm{F}', { digits: '100', prefix: 'n', rest: '' }).text).toBe('100 nF');
    expect(valueText('5', '\\mathrm{V}', { digits: '5', prefix: '', rest: '' }).text).toBe('5 V');
  });

  test('writes micro as µ, not as the letter u', () => {
    expect(valueText('1u', '\\mathrm{F}', { digits: '1', prefix: 'u', rest: '' }).text).toBe('1 µF');
  });

  test('leaves a value it could not read as a number as written', () => {
    expect(valueText('1N4148', null, null).text).toBe('1N4148');
    expect(valueText('2R', '\\Omega', null).text).toBe('2R');
  });

  test('spells the units of the parts table', () => {
    expect(unitText('\\Omega')).toBe('Ω');
    expect(unitText('\\mathrm{Hz}')).toBe('Hz');
    expect(unitText('M')).toBe('M');
  });
});

describe('電源レールの電圧の字', () => {
  test('writes a minus sign, not a hyphen, for a negative rail', () => {
    expect(supplyText('-5V').text).toBe('\u22125V');
    expect(supplyText('+5V').text).toBe('+5V');
  });
});
