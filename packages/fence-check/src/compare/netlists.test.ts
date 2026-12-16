import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { compareFigures } from '../core/index.ts';
import { netFiguresOf } from './netlists.ts';

const example = (path: string): string => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');

describe('netFiguresOf', () => {
  const LED = example('perfboard-fence/examples/00-led.md');

  test('回路図と基板図を書いてある順に取り出す。番号はフェンスの行', () => {
    const figures = netFiguresOf(LED);
    expect(figures.map(({ id, circuit, label }) => [id, circuit, label])).toEqual([
      [9, true, '9 行目 circuit「回路図01 LED と抵抗」'],
      [23, false, '23 行目 perfboard「図01 LED と抵抗」'],
    ]);
    expect(figures.every(({ failed, netlist }) => failed === 0 && netlist.length > 0)).toBe(true);
  });

  test('例の回路図と基板図は同じ回路', () => {
    const result = compareFigures(netFiguresOf(LED));
    expect(result.ok).toBe(true);
    expect(result.pairs[0]?.result.complete).toBe(true);
  });

  test('配線を 1 本抜くと、合わない所がちょうど 1 つ返る', () => {
    // LED のカソードから GND の列へ渡す線。抜くと D1.2 が電源のマイナスから切れる。
    expect(LED).toContain('  - c7 -- c9\n');
    const result = compareFigures(netFiguresOf(LED.replace('  - c7 -- c9\n', '')));
    expect(result.ok).toBe(false);
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0]?.result.mismatches).toHaveLength(1);
  });

  test('読めないフェンスは failed に数える (空のネットリストで食い違いを言わない)', () => {
    const broken = ['```circuit', 'parts: [', '```', '', '```perf', 'parts: [', '```'].join('\n');
    expect(netFiguresOf(broken).map(({ failed }) => failed > 0)).toEqual([true, true]);
  });

  test('copper も読む', () => {
    const figures = netFiguresOf(example('copper-fence/examples/03-parts.md'));
    expect(figures.some(({ label, netlist, failed }) => / 行目 copper/.test(label) && netlist.length > 0 && failed === 0)).toBe(true);
  });
});
