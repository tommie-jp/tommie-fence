import { describe, expect, test } from 'vitest';
import { renderBreadboard } from './index.ts';

/**
 * 図の一部だけを切り抜いて描く (`view:`。52 の docs/191)。並べた物を囲む矩形だけを、大きくして描く。
 * 切るのは絵だけで、ネットリストと検査は全体のまま。
 */
const fence = (...lines: string[]): string => ['board: half', ...lines, ''].join('\n');
const BOARD = ['parts:', '  U1: tang-nano-20k @ b5 led=1,2,3 rgb=blue', '  R1: resistor a28 a30 1k'];
const messages = (list: readonly { readonly message: string }[]): string => list.map((one) => one.message).join('\n');
const widthOf = (svg: string): number => Number(/^<svg [^>]*width="([\d.]+)"/.exec(svg)?.[1]);

describe('view: draws only a part of the figure', () => {
  test('crops to the listed things, enlarged, with a dashed edge and without the parts list', () => {
    const whole = renderBreadboard(fence(...BOARD));
    const part = renderBreadboard(fence('view: U1.LED U1.WS2812', ...BOARD));
    expect(part.errors).toEqual([]);
    expect(widthOf(renderBreadboard(fence('view: U1.LED', ...BOARD)).svg)).toBeLessThan(widthOf(whole.svg));
    // 切り抜いた中身は入れ子の svg (その外は描かれない)。切り口は破線。
    expect(part.svg).toMatch(/<svg x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" viewBox="/);
    expect(part.svg).toContain('class="view-edge"');
    expect(part.svg).toContain('stroke-dasharray');
    expect(whole.svg).not.toContain('view-edge');
    // 凡例は残し、部品リストは出さない。
    expect(part.svg).toContain('>RGB LED 青 (#0000ff)<');
    expect(part.svg).not.toContain('>部品<');
    expect(whole.svg).toContain('>部品<');
  });

  test('keeps the netlist and says that only a part is drawn', () => {
    const whole = renderBreadboard(fence(...BOARD));
    const part = renderBreadboard(fence('view: U1.LED', ...BOARD));
    expect(part.netlist).toEqual(whole.netlist);
    expect(messages(part.notices)).toContain('view: に書いた範囲だけを描いています');
    expect(messages(whole.notices)).not.toContain('view:');
  });

  test('takes parts, pins and holes, as a line or as a list', () => {
    for (const view of ['view: R1', 'view: U1.IO15 a28', 'view: [c12, h20]', 'view: c12']) {
      const { errors, svg } = renderBreadboard(fence(view, ...BOARD));
      expect(errors, view).toEqual([]);
      expect(svg, view).toContain('view-edge');
    }
    // 囲む物が増えれば図は広がる。
    const narrow = renderBreadboard(fence('view: c12 c14', ...BOARD)).svg;
    const wide = renderBreadboard(fence('view: c12 c24', ...BOARD)).svg;
    expect(widthOf(wide)).toBeGreaterThan(widthOf(narrow));
  });

  test('draws the parts list when parts-list: is written', () => {
    expect(renderBreadboard(fence('view: U1.LED', 'parts-list: below', ...BOARD)).svg).toContain('>部品<');
  });

  test('refuses what it cannot find and says what can be written', () => {
    const errorOf = (view: string): string => messages(renderBreadboard(fence(view, ...BOARD)).errors);
    expect(errorOf('view: U1.LEDS')).toContain('S1 S2 LED WS2812 UPDATE');
    expect(errorOf('view: U9')).toContain('U1 R1');
    expect(errorOf('view: z99')).toContain('z99');
    expect(errorOf('view:')).toContain('view: U1.LED');
    expect(errorOf('view: U1.LED\nview: R1')).toContain('view: が 2 回');
    // onboard= で外した物は描かれていないので囲めない。
    expect(messages(renderBreadboard(fence('view: U1.LED', 'parts:', '  U1: tang-nano-20k @ b5 onboard=S1')).errors)).toContain('onboard=');
  });
});
