import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';
import { svgTextRows } from '../testing/svgText.ts';

/**
 * 値の記号は、書いたとおりの字で図に出る。
 *
 * 以前の TeX の数式は `.` を cmmi (数式の斜体) の 0x3A 番、`/` を 0x3D 番で組み、TeX のフォントを
 * 読まない描き手では `AMS1117-3.3` が `3:3`、`6V/12V` が `6V=12V` に見えた。
 * 自前の描き手は字をそのまま SVG の字として書くので、どの記号も書いたとおりに読める。
 */
const textsOf = (part: string): string[] => svgTextRows(compileCircuit(`parts:\n  ${part}\n`).svg ?? '');

describe('値の記号は書いたとおりの字で組む', () => {
  test('writes the dot of a part number as it is (AMS1117-3.3)', () => {
    expect(textsOf('U1: regulator 6,2 AMS1117-3.3')).toContain('AMS1117-3.3');
  });

  test('writes a slash as it is (6V/12V)', () => {
    expect(textsOf('T1: transformer 5,3 6V/12V')).toContain('6V/12V');
  });

  test('writes the decimal point of a value with a unit as it is (8.5 V, 4.7 kΩ, 1.5 µF)', () => {
    expect(textsOf('V1: sine 2,2 2,4 8.5')).toContain('8.5 V');
    expect(textsOf('R1: resistor 1,1 3,1 4.7k')).toContain('4.7 kΩ');
    expect(textsOf('C1: capacitor 1,1 3,1 1.5u')).toContain('1.5 µF');
  });

  test('writes . / - of any value as they are', () => {
    const parts: readonly (readonly [string, string])[] = [
      ['U1: regulator 6,2 LM2596S-ADJ', 'LM2596S-ADJ'],
      ['T1: transformer 5,3 100V/6.3V', '100V/6.3V'],
      ['D1: diode 1,1 3,1 1N4148', '1N4148'],
      ['F1: fuse 1,1 3,1 0.5A', '0.5A'],
      ['R1: resistor 1,1 3,1 1.2k', '1.2 kΩ'],
      ['C1: capacitor 1,1 3,1 0.1u', '0.1 µF'],
      ['X1: crystal 1,1 3,1 7.3728M', '7.3728 MHz'],
      ['V1: vsource 1,1 3,1 3.3', '3.3 V'],
      ['F1: fuse 1,1 3,1 1A/250V', '1A/250V'],
      ['D1: diode 1,1 3,1 HZ5.1-B', 'HZ5.1-B'],
    ];
    for (const [part, shown] of parts) expect(textsOf(part), part).toContain(shown);
  });

  test('writes + % ( ) _ as they are', () => {
    expect(textsOf('D1: diode 1,1 3,1 BAT54(SOD)')).toContain('BAT54(SOD)');
    expect(textsOf('F1: fuse 1,1 3,1 +5V')).toContain('+5V');
    expect(textsOf('R1: resistor 1,1 3,1 1%')).toContain('1%');
    expect(textsOf('D1: diode 1,1 3,1 BZX_5V1')).toContain('BZX_5V1');
  });
});
