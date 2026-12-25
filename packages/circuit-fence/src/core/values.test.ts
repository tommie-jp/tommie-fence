import { describe, expect, test } from 'vitest';
import { compileCircuit } from './index.ts';
import { svgTextRows } from './testing/svgText.ts';

/**
 * **数には単位を要る** (直下の CLAUDE.md の文法の方針 1)。
 * 以前は `capacitor a1 a3 47` を 47 F、`crystal … 16` を 16 Hz と黙って描いていた。
 * 素の数を受けるのは単位が 1 つに決まる所 (抵抗の Ω、電圧源の V) だけ。
 */
const compile = (part: string) => compileCircuit(`parts:\n  ${part}\n`);
/** 図に書かれた字の並び。 */
const marked = (part: string): string[] => svgTextRows(compile(part).svg ?? '');
const messages = (part: string): string => compile(part).errors.map((error) => error.message).join('\n');

describe('値の素の数', () => {
  test('refuses a bare number for a capacitor, an inductor, a crystal and a current source', () => {
    expect(messages('C1: capacitor 1,1 3,1 47')).toContain('100n / 47p / 10u');
    expect(messages('C1: ecap 1,1 3,1 100')).toContain('100n / 47p / 10u');
    expect(messages('L1: inductor 1,1 3,1 1')).toContain('100u / 10m');
    expect(messages('X1: crystal 1,1 3,1 16')).toContain('16M');
    expect(messages('I1: isource 1,1 3,1 2')).toContain('1m');
  });

  test('says which line, and draws the part without the value', () => {
    const result = compile('C1: capacitor 1,1 3,1 47');

    expect(result.errors[0]?.line).toBe(2);
    expect(svgTextRows(result.svg ?? '').join('')).not.toContain('47');
  });

  test('keeps accepting a bare number of ohms and volts', () => {
    for (const part of ['R1: resistor 1,1 3,1 330', 'V1: vsource 1,1 3,1 5', 'B1: battery 1,1 3,1 9', 'TL1: tline 1,1 3,1 50']) {
      expect(messages(part)).toBe('');
    }
  });

  test('accepts a prefix, and a prefix with the unit, and reads both the same', () => {
    expect(messages('C1: capacitor 1,1 3,1 47p')).toBe('');
    expect(messages('C1: capacitor 1,1 3,1 47pF')).toBe('');
    expect(messages('C1: capacitor 1,1 3,1 1F')).toBe('');
    expect(messages('X1: crystal 1,1 3,1 16MHz')).toBe('');
    expect(marked('C1: capacitor 1,1 3,1 47pF')).toContain('47 pF');
    expect(marked('C1: capacitor 1,1 3,1 47p')).toContain('47 pF');
    expect(marked('V1: vsource 1,1 3,1 5V')).toContain('5 V');
  });

  test('refuses a capital K, which it would draw as it is written', () => {
    expect(messages('R1: resistor 1,1 3,1 100K')).toContain('小文字の k');
    expect(messages('C1: capacitor 1,1 3,1 4.7K')).toContain('小文字の k');
  });

  test('leaves alone the values that are not numbers of the unit', () => {
    for (const part of ['D1: diode 1,1 3,1 1N4148', 'F1: fuse 1,1 3,1 3A', 'R1: resistor 1,1 3,1 GL5528']) {
      expect(messages(part)).toBe('');
    }
  });
});

/**
 * 抵抗値の書き違い (52 の docs/178)。以前は `8.2kk` を何も言わずに字のまま描いていた
 * (ブレッドボードとユニバーサル基板は同じ値を断る)。
 * **数字で始まる値だけ**を見る — 型番 (`GL5528`)・記号 (`R` `Rx` `Z0`)・`DNP` は値ではないので通す。
 */
describe('抵抗値の書き違い', () => {
  test('refuses a resistance that starts with a digit but cannot be read', () => {
    for (const value of ['8.2kk', '1meg', '10kK', '4.7.k']) {
      expect(messages(`R1: resistor 1,1 3,1 ${value}`)).toContain('抵抗値として読めません');
    }
    expect(messages('VR1: potentiometer 1,1 3,1 10kk')).toContain('抵抗値として読めません');
  });

  test('says how to write it, and draws the part without the value', () => {
    const result = compile('R1: resistor 1,1 3,1 1meg');

    expect(result.errors[0]?.message).toContain('330 / 10k / 4.7k / 1M');
    expect(svgTextRows(result.svg ?? '').join('')).not.toContain('meg');
  });

  test('refuses a capital K in the 4K7 spelling too', () => {
    expect(messages('R1: resistor 1,1 3,1 4K7')).toContain('小文字の k');
  });

  test('keeps accepting what it read before, and values that are not numbers', () => {
    for (const value of ['330', '4.7k', '1M', '1G', '10m', '4k7', '2R2', '2R', 'R', 'Rx', 'DNP', 'GL5528', '10kΩ', '5W', '1/2W', '1%']) {
      expect(messages(`R1: resistor 1,1 3,1 ${value}`)).toBe('');
    }
    expect(messages('TL1: tline 1,1 3,1 Z0')).toBe('');
  });
});

/**
 * `4k7` の書き方 (IEC 60062) は `4.7k` と同じ値に読み、同じ形で組む。
 * 以前は `4.7k` だけが 4.7 kΩ になり、`4k7` は字のまま出て、同じ図の中で表記が混ざった。
 */
describe('4k7 の書き方', () => {
  test('draws 4k7 and 8k2 the same as 4.7k and 8.2k', () => {
    expect(marked('R1: resistor 1,1 3,1 4k7')).toEqual(marked('R1: resistor 1,1 3,1 4.7k'));
    expect(marked('R1: resistor 1,1 3,1 8k2')).toEqual(marked('R1: resistor 1,1 3,1 8.2k'));
    expect(marked('R1: resistor 1,1 3,1 1M5')).toEqual(marked('R1: resistor 1,1 3,1 1.5M'));
  });

  test('reads R as the decimal point without a prefix', () => {
    expect(marked('R1: resistor 1,1 3,1 2R2')).toEqual(marked('R1: resistor 1,1 3,1 2.2'));
  });

  test('leaves 2R as it is written (the R-2R ladder writes it as a symbol)', () => {
    expect(marked('R1: resistor 1,1 3,1 2R')).toContain('2R');
  });

  test('does not read the 4k7 spelling for a part that is not a resistor', () => {
    expect(marked('C1: capacitor 1,1 3,1 4n7')).toContain('4n7');
  });
});

/** スピーカーの数だけの値はインピーダンス。単位の無い「8」では何の数か分からないので、抵抗と同じく Ω を補う。 */
describe('スピーカーの値', () => {
  test('adds the ohm sign to a bare number', () => {
    expect(marked('LS1: speaker 1,1 1,3 8')).toContain('8 Ω');
    expect(marked('LS1: speaker 1,1 1,3 1.5k')).toContain('1.5 kΩ');
  });

  test('does not double the ohm sign when it is already written', () => {
    expect(marked('LS1: speaker 1,1 1,3 8Ω')).toContain('8Ω');
    expect(marked('LS1: speaker 1,1 1,3 8Ω').join('')).not.toContain('ΩΩ');
  });

  test('leaves a rating or a model number as it is written', () => {
    expect(marked('LS1: speaker 1,1 1,3 0.5W')).toContain('0.5W');
  });
});

/** 圧電スピーカーはほぼコンデンサーなので、値は静電容量か型番。8 Ω のスピーカーと取り違えた値は断る。 */
describe('圧電スピーカーの値', () => {
  test('reads a capacitance', () => {
    expect(marked('LS1: speaker-piezo 1,1 1,3 20n')).toContain('20 nF');
  });

  test('refuses a bare number and points to the dynamic speaker', () => {
    expect(messages('LS1: speaker-piezo 1,1 1,3 8')).toContain('ダイナミックスピーカーなら speaker');
  });

  test('keeps a model number and draws without a value', () => {
    expect(marked('LS1: speaker-piezo 1,1 1,3 PKM13EPYH4000')).toContain('PKM13EPYH4000');
    expect(messages('LS1: speaker-piezo 1,1 1,3')).toBe('');
  });
});

/** イヤホンもスピーカーと同じ分け方。低インピーダンス型は Ω、クリスタルは静電容量か型番。 */
describe('イヤホンの値', () => {
  test('adds the ohm sign to the low-impedance one', () => {
    expect(marked('EAR: earphone 1,1 1,3 32')).toContain('32 Ω');
  });

  test('reads a capacitance for the crystal one', () => {
    expect(marked('EAR: earphone-crystal 1,1 1,3 20n')).toContain('20 nF');
    expect(messages('EAR: earphone-crystal 1,1 1,3 32')).toContain('32 Ω のイヤホンなら earphone');
  });

  test('draws both without a value', () => {
    for (const type of ['earphone', 'earphone-crystal']) expect(messages(`EAR: ${type} 1,1 1,3`)).toBe('');
  });
});
