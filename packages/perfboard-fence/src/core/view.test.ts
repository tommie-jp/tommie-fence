import { describe, expect, test } from 'vitest';
import { renderPerfboard } from './index.ts';

/**
 * 図の一部だけを切り抜いて描く (`view:`。52 の docs/191。breadboard と同じ決め)。
 * 切るのは絵だけで、ネットリストと検査は全体のまま。
 */
const fence = (...lines: string[]): string => ['board: 40x20', 'style:', '  check: off', ...lines, ''].join('\n');
const BOARD = ['parts:', '  U1: tang-nano-20k c3 led=1,2,3 rgb=blue', '  R1: resistor c30 c34 1k'];
const messages = (list: readonly { readonly message: string }[]): string => list.map((one) => one.message).join('\n');
const widthOf = (svg: string): number => Number(/^<svg [^>]*width="([\d.]+)"/.exec(svg)?.[1]);

describe('view: draws only a part of the figure', () => {
  test('crops to the listed things, enlarged, with a dashed edge, and keeps the legend', () => {
    const whole = renderPerfboard(fence(...BOARD));
    const part = renderPerfboard(fence('view: U1.LED', ...BOARD));
    expect(part.errors).toEqual([]);
    expect(widthOf(part.svg)).toBeLessThan(widthOf(whole.svg));
    expect(part.svg).toMatch(/<svg x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" viewBox="/);
    expect(part.svg).toContain('class="view-edge"');
    expect(whole.svg).not.toContain('view-edge');
    expect(part.svg).toContain('RGB LED 青 (#0000ff)');
  });

  test('keeps the netlist and says that only a part is drawn', () => {
    const whole = renderPerfboard(fence(...BOARD));
    const part = renderPerfboard(fence('view: U1.LED U1.WS2812', ...BOARD));
    expect(part.netlist).toEqual(whole.netlist);
    expect(messages(part.notices)).toContain('view: に書いた範囲だけを描いています');
    expect(messages(whole.notices)).not.toContain('view:');
  });

  test('takes parts, pins and holes, as a line or as a list', () => {
    for (const view of ['view: R1', 'view: U1.IO15 c30', 'view: U1.3', 'view: [c12, h20]', 'view: c12']) {
      const { errors, svg } = renderPerfboard(fence(view, ...BOARD));
      expect(errors, view).toEqual([]);
      expect(svg, view).toContain('view-edge');
    }
    const narrow = renderPerfboard(fence('view: c12 c14', ...BOARD)).svg;
    const wide = renderPerfboard(fence('view: c12 c34', ...BOARD)).svg;
    expect(widthOf(wide)).toBeGreaterThan(widthOf(narrow));
  });

  test('refuses what it cannot find and says what can be written', () => {
    const errorOf = (...lines: string[]): string => messages(renderPerfboard(fence(...lines, ...BOARD)).errors);
    expect(errorOf('view: U1.LEDS')).toContain('S1 S2 LED WS2812 UPDATE');
    expect(errorOf('view: U9')).toContain('U1 R1');
    expect(errorOf('view: zz99')).toContain('zz99');
    expect(errorOf('view:')).toContain('view: U1.LED');
    expect(errorOf('view: U1.LED', 'view: R1')).toContain('view: が 2 回');
    expect(messages(renderPerfboard(fence('view: U1.LED', 'parts:', '  U1: tang-nano-20k c3 onboard=S1')).errors)).toContain('onboard=');
  });
});
