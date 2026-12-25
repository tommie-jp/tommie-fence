import { describe, expect, test } from 'vitest';
import { compileCircuit } from '../index.ts';

/** 部品 1 行の図を読んだときのエラー文。 */
const errorsOf = (part: string): string => compileCircuit(`parts:\n  ${part}\n  R1: resistor 1,1 3,1 300\n`).errors
  .map((error) => error.message).join('\n');

describe('電源レールの電圧の書き違い', () => {
  test('正しい書き方は断らない', () => {
    expect(errorsOf('VCC: vcc 1,1 5V')).toBe('');
    expect(errorsOf('VEE: vee 1,1 12V')).toBe('');
  });

  test('vcc の +5V は、符号を付けない書き方を例で言う', () => {
    expect(errorsOf('V1: vcc 1,1 +5V')).toContain('符号を付けずに書きます (`vcc 1,1 5V`。図には +5V と出ます)');
  });

  test('vee の -5V と −5V も、符号を付けない書き方を例で言う', () => {
    for (const volts of ['-5V', '−5V', '-5']) {
      expect(errorsOf(`V1: vee 1,1 ${volts}`), volts).toContain('符号を付けずに書きます (`vee 1,1 5V`。図には −5V と出ます)');
    }
  });

  test('符号が記号と逆なら、もう一方の記号を言う', () => {
    expect(errorsOf('V1: vcc 1,1 -5V')).toContain('負の電源は vee で書きます (`vee 1,1 5V`。図には −5V と出ます)');
    expect(errorsOf('V1: vee 1,1 +3.3V')).toContain('正の電源は vcc で書きます (`vcc 1,1 3.3V`。図には +3.3V と出ます)');
  });

  test('ほかの書き違いにも、電圧を書けることを言う', () => {
    expect(errorsOf('V1: vcc 1,1 5v')).toContain('「種類 番地 [電圧] [向き]」で書きます (例: `vcc 1,1 5V`)');
    expect(errorsOf('V1: vcc')).toContain('「種類 番地 [電圧] [向き]」で書きます');
  });

  test('電源レールでない部品の文は変えない', () => {
    expect(errorsOf('A1: antenna 1,1 5V')).toContain('「種類 番地」で書きます');
  });
});
